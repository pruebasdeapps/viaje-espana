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
