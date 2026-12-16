-- Cierra funciones internas tras crear el administrador (aplicado el 16/12/2026).
drop function if exists public.reclamar_admin(text);

revoke execute on function public.dispositivo_ok() from public, anon, authenticated;
revoke execute on function public.requiere_codigo(uuid) from public, anon, authenticated;
revoke execute on function public.es_admin() from public, anon, authenticated;

revoke execute on function public.es_miembro() from public, anon;
revoke execute on function public.es_miembro_archivos() from public, anon;
revoke execute on function public.estado_acceso() from public, anon;
grant execute on function public.es_miembro() to authenticated;
grant execute on function public.es_miembro_archivos() to authenticated;
grant execute on function public.estado_acceso() to authenticated;

grant execute on function public.perfiles_login() to anon, authenticated;

comment on table public.access_codes is 'Códigos de acceso. Solo service_role (función admin-usuarios). Sin políticas a propósito.';
comment on table public.access_attempts is 'Intentos de código. Solo service_role (función acceso). Sin políticas a propósito.';
