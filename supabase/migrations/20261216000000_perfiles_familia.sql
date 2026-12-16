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
