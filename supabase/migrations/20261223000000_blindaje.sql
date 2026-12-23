-- =====================================================================
-- Blindaje (23/12/2026). Principio: denegar por defecto. Idempotente.
--
--  1. Nadie entra solo con la contraseña: todos (también el administrador) necesitan un
--     móvil autorizado y una sesión que siga viva en el servidor.
--  2. Permisos mínimos: la API no puede borrar filas, vaciar tablas ni tocar perfiles o móviles.
--  3. El servidor decide qué se puede escribir: colecciones conocidas, tamaño, fecha, dueño y rol.
--  4. Historial: cualquier cambio o borrado se puede recuperar.
--  5. Límite de intentos sin carreras (peticiones en paralelo incluidas).
-- =====================================================================

alter table public.trip_items add column if not exists owner uuid default auth.uid();

create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated, service_role;

-- ---------- 1. Quién puede entrar ----------

-- Sesiones ya abiertas cuando se activó el código obligatorio: valen unos días, para que
-- el administrador autorice su móvil sin quedarse fuera. No se añaden más.
create table if not exists private.sesiones_confianza (
  session_id uuid primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  caduca timestamptz not null
);
alter table private.sesiones_confianza enable row level security;

insert into private.sesiones_confianza (session_id, user_id, caduca)
select s.id, s.user_id, now() + interval '30 days'
from auth.sessions s
join public.profiles p on p.user_id = s.user_id
where not exists (select 1 from public.access_codes c where c.user_id = s.user_id)
  and coalesce(s.refreshed_at, s.created_at at time zone 'utc') > (now() at time zone 'utc') - interval '3 days'
on conflict do nothing;

-- Todo perfil tiene código (8 caracteres al azar, sin letras confusas).
create or replace function private.codigo_nuevo()
returns text language sql volatile set search_path = '' as $$
  select left(c, 4) || '-' || right(c, 4)
  from (
    select string_agg(substr('ABCDEFGHJKMNPQRSTUVWXYZ23456789', 1 + (get_byte(b, i) % 31), 1), '') c
    from (select extensions.gen_random_bytes(8) b) r, generate_series(0, 7) i
  ) t;
$$;
revoke all on function private.codigo_nuevo() from public, anon, authenticated;

insert into public.access_codes (user_id, code)
select p.user_id, private.codigo_nuevo() from public.profiles p
where not exists (select 1 from public.access_codes c where c.user_id = p.user_id);

-- La sesión existe todavía en el servidor: al cerrarla se corta el acceso en el acto,
-- sin esperar a que caduque el token.
create or replace function private.sesion_viva()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from auth.sessions s
    where s.id = nullif(auth.jwt() ->> 'session_id', '')::uuid
      and s.user_id = auth.uid()
      and (s.not_after is null or s.not_after > now())
  );
$$;

create or replace function private.dispositivo_ok()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.devices d
    where d.user_id = auth.uid()
      and d.token_hash = encode(
        extensions.digest(nullif(nullif(current_setting('request.headers', true), '')::json ->> 'x-device-token', ''), 'sha256'),
        'hex')
  );
$$;

create or replace function private.sesion_confianza()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from private.sesiones_confianza c
    where c.session_id = nullif(auth.jwt() ->> 'session_id', '')::uuid
      and c.user_id = auth.uid() and c.caduca > now()
  );
$$;

-- La única puerta: perfil + sesión viva + móvil autorizado.
create or replace function private.acceso_ok()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where user_id = auth.uid())
     and private.sesion_viva()
     and (private.dispositivo_ok() or private.sesion_confianza());
$$;

create or replace function private.es_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where user_id = auth.uid() and rol = 'admin');
$$;

create or replace function private.mi_nombre()
returns text language sql stable security definer set search_path = '' as $$
  select nombre from public.profiles where user_id = auth.uid();
$$;

revoke all on function private.sesion_viva(), private.dispositivo_ok(), private.sesion_confianza(),
  private.acceso_ok(), private.es_admin(), private.mi_nombre() from public, anon, authenticated;
grant execute on function private.acceso_ok(), private.es_admin(), private.mi_nombre() to authenticated;

create or replace function public.estado_acceso()
returns json language sql stable security definer set search_path = '' as $$
  select json_build_object(
    'tiene_perfil', exists (select 1 from public.profiles where user_id = auth.uid()),
    'hay_admin', true,
    'requiere_codigo', true,
    'dispositivo_ok', private.acceso_ok(),
    'registrar', private.sesion_confianza() and not private.dispositivo_ok(),
    'es_admin', private.es_admin() and private.acceso_ok()
  );
$$;
revoke all on function public.estado_acceso() from public, anon;
grant execute on function public.estado_acceso() to authenticated;

-- ---------- 2. Políticas y permisos mínimos ----------

drop policy if exists trip_items_select on public.trip_items;
drop policy if exists trip_items_insert on public.trip_items;
drop policy if exists trip_items_update on public.trip_items;
drop policy if exists trip_items_delete on public.trip_items;

-- Notas: solo su dueño. Presupuestos: su dueño, la persona a la que pertenecen y el administrador.
create policy trip_items_select on public.trip_items for select to authenticated using (
  (select private.acceso_ok()) and case collection
    when 'notas' then owner = (select auth.uid())
    when 'presupuestos' then owner = (select auth.uid()) or data ->> 'persona' = (select private.mi_nombre()) or (select private.es_admin())
    else true end);
create policy trip_items_insert on public.trip_items for insert to authenticated with check (
  (select private.acceso_ok()) and (collection not in ('notas', 'presupuestos') or owner = (select auth.uid())));
create policy trip_items_update on public.trip_items for update to authenticated using (
  (select private.acceso_ok()) and case collection
    when 'notas' then owner = (select auth.uid())
    when 'presupuestos' then owner = (select auth.uid()) or data ->> 'persona' = (select private.mi_nombre()) or (select private.es_admin())
    else true end)
  with check ((select private.acceso_ok()));
-- Sin política de DELETE a propósito: la app marca «deleted», nunca borra filas.

drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists devices_select_own on public.devices;

revoke all on all tables in schema public from public, anon, authenticated;
revoke all on all sequences in schema public from public, anon, authenticated;
grant select (id, collection, data, deleted, created_at, updated_at),
      insert (id, collection, data, deleted, created_at, updated_at),
      update (id, collection, data, deleted, created_at, updated_at) on public.trip_items to authenticated;
grant select on public.profiles to authenticated;

-- Lo que se cree en el futuro nace cerrado (antes: abierto a todo internet salvo que se añadiera RLS).
alter default privileges for role postgres in schema public revoke all on tables from anon, authenticated;
alter default privileges for role postgres in schema public revoke all on sequences from anon, authenticated;
alter default privileges for role postgres in schema public revoke all on functions from anon, authenticated;
alter default privileges for role postgres revoke execute on functions from public;

-- ---------- 3. Qué se puede escribir ----------

alter table public.trip_items drop constraint if exists trip_items_coleccion;
alter table public.trip_items add constraint trip_items_coleccion check (collection in
  ('itinerario', 'lugares', 'gastos', 'hospedajes', 'documentos', 'notas', 'enlaces', 'presupuestos', 'recordatorios', 'seguro', 'checklist'));
alter table public.trip_items drop constraint if exists trip_items_datos;
alter table public.trip_items add constraint trip_items_datos check (jsonb_typeof(data) = 'object' and octet_length(data::text) <= 65536);

create index if not exists trip_items_owner_idx on public.trip_items (owner);

create or replace function private.validar_item()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  adm boolean;
begin
  if auth.uid() is null then return new; end if; -- servidor o panel de Supabase
  adm := private.es_admin();
  -- Una fecha del futuro bloquearía los cambios de los demás.
  new.updated_at := least(new.updated_at, now() + interval '5 minutes');

  if tg_op = 'INSERT' then
    -- En un «guardar» sobre una fila que ya existe, Postgres pasa primero por aquí y luego por UPDATE.
    if exists (select 1 from public.trip_items t where t.id = new.id) then return new; end if;
    new.owner := auth.uid();
    if not adm and new.collection in ('documentos', 'hospedajes') then return null; end if;
    if (select count(*) from public.trip_items t where t.owner = auth.uid()) >= 5000 then
      raise exception 'Demasiados registros' using errcode = '54000';
    end if;
    return new;
  end if;

  if new.updated_at < old.updated_at then return null; end if; -- un móvil atrasado no pisa lo nuevo
  new.id := old.id;
  new.collection := old.collection; -- cambiarla permitía saltarse las reglas de abajo
  new.owner := old.owner;
  new.created_at := old.created_at;
  if not adm and old.collection in ('documentos', 'hospedajes') then
    -- Reservas y hoteles son del administrador; un miembro solo marca su check-in.
    if old.collection = 'documentos' and jsonb_typeof(new.data -> 'checkin_hecho') = 'boolean' then
      new.data := old.data || jsonb_build_object('checkin_hecho', new.data -> 'checkin_hecho');
    else
      new.data := old.data;
    end if;
    new.deleted := old.deleted;
    if new.data is not distinct from old.data then return null; end if;
  end if;
  return new;
end $$;
revoke all on function private.validar_item() from public, anon, authenticated;

drop trigger if exists a_ignorar_version_vieja_trg on public.trip_items;
drop trigger if exists proteger_estructura_trg on public.trip_items;
drop trigger if exists a_validar_item_trg on public.trip_items;
create trigger a_validar_item_trg before insert or update on public.trip_items
  for each row execute function private.validar_item();

-- ---------- 4. Historial (papelera del servidor) ----------

create table if not exists private.historial (
  id bigint generated always as identity primary key,
  item_id uuid not null,
  operacion text not null,
  fila jsonb not null,          -- cómo estaba ANTES del cambio
  hecho_por uuid,
  hecho_en timestamptz not null default now()
);
create index if not exists historial_item_idx on private.historial (item_id, hecho_en desc);
create index if not exists historial_fecha_idx on private.historial (hecho_en);
alter table private.historial enable row level security;
revoke all on all tables in schema private from public, anon, authenticated;

create or replace function private.guardar_historial()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' or old.data is distinct from new.data or old.deleted is distinct from new.deleted then
    insert into private.historial (item_id, operacion, fila, hecho_por) values (old.id, tg_op, to_jsonb(old), auth.uid());
    delete from private.historial where hecho_en < now() - interval '180 days';
  end if;
  return null;
end $$;
revoke all on function private.guardar_historial() from public, anon, authenticated;
drop trigger if exists z_historial_trg on public.trip_items;
create trigger z_historial_trg after update or delete on public.trip_items
  for each row execute function private.guardar_historial();

-- ---------- 5. Límite de intentos ----------

create table if not exists private.intentos (
  id bigint generated always as identity primary key,
  clave text not null,
  momento timestamptz not null default now()
);
create index if not exists intentos_clave_idx on private.intentos (clave, momento);
alter table private.intentos enable row level security;
revoke all on private.intentos from public, anon, authenticated;

-- Apunta el intento ANTES de comprobar nada, con un candado por clave: mil peticiones a la vez
-- cuentan como mil. Devuelve los intentos que quedan, o -1 si ya no hay.
create or replace function public.reservar_intento(p_clave text, p_max int, p_minutos int)
returns int language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_clave, 0));
  delete from private.intentos where momento < now() - interval '2 days';
  select count(*) into n from private.intentos where clave = p_clave and momento > now() - make_interval(mins => p_minutos);
  if n >= p_max then return -1; end if;
  insert into private.intentos (clave) values (p_clave);
  return p_max - n - 1;
end $$;

create or replace function public.liberar_intentos(p_claves text[])
returns void language sql security definer set search_path = '' as $$
  delete from private.intentos where clave = any (p_claves);
$$;

-- Cierra las sesiones de una persona (todas, o todas menos una).
create or replace function public.cerrar_sesiones(p_user uuid, p_salvo uuid default null)
returns void language sql security definer set search_path = '' as $$
  delete from auth.sessions where user_id = p_user and (p_salvo is null or id <> p_salvo);
$$;

revoke all on function public.reservar_intento(text, int, int), public.liberar_intentos(text[]), public.cerrar_sesiones(uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.reservar_intento(text, int, int), public.liberar_intentos(text[]), public.cerrar_sesiones(uuid, uuid)
  to service_role;

-- Convierte una sesión de confianza en un móvil autorizado (una sola vez).
create or replace function public.registrar_confianza(p_user uuid, p_session uuid, p_hash text, p_nombre text)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  delete from private.sesiones_confianza where session_id = p_session and user_id = p_user and caduca > now();
  if not found then return false; end if;
  insert into public.devices (user_id, token_hash, nombre, last_seen) values (p_user, p_hash, p_nombre, now())
  on conflict (token_hash) do update set user_id = excluded.user_id, nombre = excluded.nombre, last_seen = now();
  return true;
end $$;
revoke all on function public.registrar_confianza(uuid, uuid, text, text) from public, anon, authenticated;
grant execute on function public.registrar_confianza(uuid, uuid, text, text) to service_role;

-- ---------- 6. Archivos ----------

update storage.buckets set public = false, file_size_limit = 26214400, allowed_mime_types = array[
  'application/pdf', 'application/vnd.apple.pkpass', 'application/octet-stream',
  'image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/heic', 'image/heif', 'image/avif']
where id = 'entradas';

drop policy if exists entradas_select on storage.objects;
drop policy if exists entradas_insert on storage.objects;
drop policy if exists entradas_update on storage.objects;
drop policy if exists entradas_delete on storage.objects;
create policy entradas_select on storage.objects for select to authenticated
  using (bucket_id = 'entradas' and (select private.acceso_ok()));
create policy entradas_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'entradas' and (select private.acceso_ok()) and name ~ '^[A-Za-z0-9][A-Za-z0-9._/-]{0,250}$' and name !~ '\.\.');
-- Cambiar o borrar un archivo: solo quien lo subió o el administrador.
create policy entradas_update on storage.objects for update to authenticated
  using (bucket_id = 'entradas' and (select private.acceso_ok()) and (owner_id = (select auth.uid())::text or (select private.es_admin())))
  with check (bucket_id = 'entradas' and name ~ '^[A-Za-z0-9][A-Za-z0-9._/-]{0,250}$' and name !~ '\.\.');
create policy entradas_delete on storage.objects for delete to authenticated
  using (bucket_id = 'entradas' and (select private.acceso_ok()) and (owner_id = (select auth.uid())::text or (select private.es_admin())));

-- ---------- 7. Fuera lo que ya no se usa ----------

drop function if exists public.reclamar_admin(text);
drop function if exists private.es_miembro();
drop function if exists private.es_miembro_archivos();
drop function if exists private.ignorar_version_vieja();
drop function if exists public.proteger_estructura();
drop function if exists public.es_miembro();
drop function if exists public.es_miembro_archivos();
drop function if exists public.es_admin();
drop function if exists public.dispositivo_ok();
drop function if exists public.requiere_codigo(uuid);

notify pgrst, 'reload schema';
