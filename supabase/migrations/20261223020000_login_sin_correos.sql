-- La pantalla de entrada solo necesita los nombres: ni correos ni quién es el administrador.
drop function if exists public.perfiles_login();
create function public.perfiles_login()
returns table (nombre text) language sql stable security definer set search_path = '' as $$
  select p.nombre from public.profiles p order by p.nombre;
$$;
revoke all on function public.perfiles_login() from public;
grant execute on function public.perfiles_login() to anon, authenticated;
notify pgrst, 'reload schema';
