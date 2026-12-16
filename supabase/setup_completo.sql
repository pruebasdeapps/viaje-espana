-- =====================================================================
-- CONFIGURACIÓN COMPLETA (un solo paso): pega TODO este archivo en
-- Supabase → SQL Editor → New query → Run.
-- Generado a partir de schema.sql + migrations/.
-- =====================================================================

-- Esquema Supabase para "Viaje a España"
-- Ejecuta esto en: Supabase Dashboard > SQL Editor > New query > Run

create table if not exists public.trip_items (
  id uuid primary key,
  collection text not null,
  data jsonb not null default '{}'::jsonb,
  deleted boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists trip_items_collection_idx on public.trip_items (collection);

alter table public.trip_items enable row level security;

-- Todos los usuarios autenticados comparten el mismo viaje.
drop policy if exists "trip_items_select" on public.trip_items;
create policy "trip_items_select" on public.trip_items
  for select to authenticated using (true);

drop policy if exists "trip_items_insert" on public.trip_items;
create policy "trip_items_insert" on public.trip_items
  for insert to authenticated with check (true);

drop policy if exists "trip_items_update" on public.trip_items;
create policy "trip_items_update" on public.trip_items
  for update to authenticated using (true) with check (true);

drop policy if exists "trip_items_delete" on public.trip_items;
create policy "trip_items_delete" on public.trip_items
  for delete to authenticated using (true);

-- Nota: NO se usa trigger de updated_at a propósito.
-- La app controla "updated_at" para resolver conflictos (gana el último cambio).

-- ============================================================
-- Almacenamiento de entradas (PDF, .pkpass, imágenes)
-- ============================================================
insert into storage.buckets (id, name, public)
values ('entradas', 'entradas', false)
on conflict (id) do nothing;

drop policy if exists "entradas_select" on storage.objects;
create policy "entradas_select" on storage.objects
  for select to authenticated using (bucket_id = 'entradas');

drop policy if exists "entradas_insert" on storage.objects;
create policy "entradas_insert" on storage.objects
  for insert to authenticated with check (bucket_id = 'entradas');

drop policy if exists "entradas_update" on storage.objects;
create policy "entradas_update" on storage.objects
  for update to authenticated using (bucket_id = 'entradas');

drop policy if exists "entradas_delete" on storage.objects;
create policy "entradas_delete" on storage.objects
  for delete to authenticated using (bucket_id = 'entradas');

-- =====================================================================
-- Perfiles de la familia (admin + miembros) y acceso solo para miembros
-- Ejecutar en Supabase → SQL Editor (o `supabase db push`). Es idempotente.
-- =====================================================================

-- 1) Perfiles: una fila por cuenta con acceso al viaje
create table if not exists public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  nombre text not null unique,
  rol text not null default 'miembro' check (rol in ('admin', 'miembro')),
  email text not null,
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

-- 2) Funciones de ayuda (security definer: no dependen de las políticas)
create or replace function public.es_miembro()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.profiles where user_id = auth.uid());
$$;

create or replace function public.es_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.profiles where user_id = auth.uid() and rol = 'admin');
$$;

-- Lista para la pantalla de entrada (elegir nombre + contraseña).
-- Devuelve el correo de acceso porque Supabase inicia sesión por correo.
create or replace function public.perfiles_login()
returns table (nombre text, email text, rol text)
language sql
stable
security definer
set search_path = public
as $$
  select p.nombre, p.email, p.rol
  from public.profiles p
  order by (p.rol = 'admin') desc, p.nombre;
$$;

-- El primer usuario que lo pida se convierte en administrador,
-- solo mientras todavía no exista ninguno.
create or replace function public.reclamar_admin(p_nombre text)
returns public.profiles
language plpgsql
security definer
set search_path = public
as $$
declare
  r public.profiles;
begin
  if auth.uid() is null then
    raise exception 'Necesitas iniciar sesión';
  end if;
  if exists (select 1 from public.profiles where rol = 'admin') then
    raise exception 'Ya existe un administrador';
  end if;
  insert into public.profiles (user_id, nombre, rol, email)
  values (auth.uid(), trim(p_nombre), 'admin', (select email from auth.users where id = auth.uid()))
  on conflict (user_id) do update set rol = 'admin', nombre = excluded.nombre
  returning * into r;
  return r;
end;
$$;

revoke all on function public.perfiles_login() from public;
revoke all on function public.reclamar_admin(text) from public;
grant execute on function public.perfiles_login() to anon, authenticated;
grant execute on function public.reclamar_admin(text) to authenticated;
grant execute on function public.es_miembro() to authenticated;
grant execute on function public.es_admin() to authenticated;

-- 3) Políticas de perfiles: los miembros ven la lista; solo el servidor escribe
drop policy if exists "profiles_select" on public.profiles;
create policy "profiles_select" on public.profiles
  for select to authenticated using (public.es_miembro());

-- 4) Datos del viaje: solo miembros (antes: cualquier usuario autenticado)
drop policy if exists "trip_items_select" on public.trip_items;
create policy "trip_items_select" on public.trip_items
  for select to authenticated using (public.es_miembro());

drop policy if exists "trip_items_insert" on public.trip_items;
create policy "trip_items_insert" on public.trip_items
  for insert to authenticated with check (public.es_miembro());

drop policy if exists "trip_items_update" on public.trip_items;
create policy "trip_items_update" on public.trip_items
  for update to authenticated using (public.es_miembro()) with check (public.es_miembro());

drop policy if exists "trip_items_delete" on public.trip_items;
create policy "trip_items_delete" on public.trip_items
  for delete to authenticated using (public.es_miembro());

-- 5) Archivos (entradas, boarding pass…): solo miembros
drop policy if exists "entradas_select" on storage.objects;
create policy "entradas_select" on storage.objects
  for select to authenticated using (bucket_id = 'entradas' and public.es_miembro());

drop policy if exists "entradas_insert" on storage.objects;
create policy "entradas_insert" on storage.objects
  for insert to authenticated with check (bucket_id = 'entradas' and public.es_miembro());

drop policy if exists "entradas_update" on storage.objects;
create policy "entradas_update" on storage.objects
  for update to authenticated using (bucket_id = 'entradas' and public.es_miembro());

drop policy if exists "entradas_delete" on storage.objects;
create policy "entradas_delete" on storage.objects
  for delete to authenticated using (bucket_id = 'entradas' and public.es_miembro());

-- Permisos de la API (el proyecto no concede acceso automático a tablas nuevas)
grant select on table public.profiles to authenticated;
grant select, insert, update, delete on table public.profiles to service_role;
-- =====================================================================
-- Código de acceso personal + dispositivos autorizados
-- Requiere 20261216000000_perfiles_familia.sql. Idempotente.
--
-- Cómo funciona:
--  · El admin genera un código por persona (solo lo ve el admin).
--  · En cada móvil nuevo, tras la contraseña, la persona escribe su código.
--    La función «acceso» lo comprueba y autoriza ese dispositivo.
--  · La app envía en cada petición la cabecera x-device-token (secreto aleatorio
--    del dispositivo). La base de datos solo devuelve datos si ese dispositivo
--    está autorizado para el usuario de la sesión.
--  · Con contraseña robada pero sin código: no se ve nada.
-- =====================================================================

create extension if not exists pgcrypto with schema extensions;

-- Códigos (sin políticas: solo accesibles con la clave de servicio, es decir, por la función del admin)
create table if not exists public.access_codes (
  user_id uuid primary key references auth.users (id) on delete cascade,
  code text not null,
  updated_at timestamptz not null default now()
);
alter table public.access_codes enable row level security;

-- Dispositivos autorizados (se guarda solo el hash del secreto del dispositivo)
create table if not exists public.devices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  token_hash text not null unique,
  nombre text,
  created_at timestamptz not null default now(),
  last_seen timestamptz
);
alter table public.devices enable row level security;
drop policy if exists "devices_select_own" on public.devices;
create policy "devices_select_own" on public.devices
  for select to authenticated using (user_id = auth.uid());

-- Intentos fallidos (para bloquear fuerza bruta)
create table if not exists public.access_attempts (
  id bigserial primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  ok boolean not null,
  created_at timestamptz not null default now()
);
alter table public.access_attempts enable row level security;
create index if not exists access_attempts_user_idx on public.access_attempts (user_id, created_at desc);

-- ¿El dispositivo de esta petición está autorizado?
create or replace function public.dispositivo_ok()
returns boolean
language sql
stable
security definer
set search_path = public, extensions
as $$
  select exists (
    select 1 from public.devices d
    where d.user_id = auth.uid()
      and d.token_hash = encode(
        extensions.digest(coalesce(nullif(current_setting('request.headers', true), '')::json ->> 'x-device-token', ''), 'sha256'),
        'hex')
  );
$$;

-- ¿Esta persona tiene que usar código? (sí, en cuanto el admin le genera uno)
create or replace function public.requiere_codigo(uid uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.access_codes c where c.user_id = uid);
$$;

-- Miembro con perfil y, si tiene código, desde un dispositivo autorizado.
create or replace function public.es_miembro()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.profiles where user_id = auth.uid())
     and (not public.requiere_codigo(auth.uid()) or public.dispositivo_ok());
$$;

-- Archivos: Storage puede no reenviar cabeceras personalizadas; si no llegan, basta con el perfil.
create or replace function public.es_miembro_archivos()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.profiles where user_id = auth.uid())
     and (
       not public.requiere_codigo(auth.uid())
       or public.dispositivo_ok()
       or coalesce(current_setting('request.headers', true), '') = ''
     );
$$;

-- Estado de acceso para la app (no revela datos del viaje)
create or replace function public.estado_acceso()
returns json
language sql
stable
security definer
set search_path = public
as $$
  select json_build_object(
    'tiene_perfil', exists (select 1 from public.profiles where user_id = auth.uid()),
    'hay_admin', exists (select 1 from public.profiles where rol = 'admin'),
    'requiere_codigo', public.requiere_codigo(auth.uid()),
    'dispositivo_ok', public.dispositivo_ok()
  );
$$;

revoke all on function public.estado_acceso() from public;
grant execute on function public.estado_acceso() to authenticated;
grant execute on function public.dispositivo_ok() to authenticated;
grant execute on function public.es_miembro_archivos() to authenticated;

-- El perfil propio siempre se puede leer (para saber quién soy), el resto solo como miembro.
drop policy if exists "profiles_select" on public.profiles;
create policy "profiles_select" on public.profiles
  for select to authenticated using (user_id = auth.uid() or public.es_miembro());

-- Archivos con la nueva comprobación
drop policy if exists "entradas_select" on storage.objects;
create policy "entradas_select" on storage.objects
  for select to authenticated using (bucket_id = 'entradas' and public.es_miembro_archivos());
drop policy if exists "entradas_insert" on storage.objects;
create policy "entradas_insert" on storage.objects
  for insert to authenticated with check (bucket_id = 'entradas' and public.es_miembro_archivos());
drop policy if exists "entradas_update" on storage.objects;
create policy "entradas_update" on storage.objects
  for update to authenticated using (bucket_id = 'entradas' and public.es_miembro_archivos());
drop policy if exists "entradas_delete" on storage.objects;
create policy "entradas_delete" on storage.objects
  for delete to authenticated using (bucket_id = 'entradas' and public.es_miembro_archivos());

-- trip_items ya usa es_miembro() (ahora incluye el dispositivo).

grant select on table public.devices to authenticated;
grant select, insert, update, delete on table public.devices, public.access_codes, public.access_attempts to service_role;
grant usage, select on sequence public.access_attempts_id_seq to service_role;
revoke all on table public.access_codes, public.access_attempts from anon, authenticated;

-- Nota: tras crear el administrador (en la app o con un INSERT en profiles), ejecuta también:
--   supabase/migrations/20261216020000_endurecer_funciones.sql
