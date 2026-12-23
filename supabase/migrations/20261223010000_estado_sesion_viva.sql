-- La app distingue «sesión cerrada» (volver a entrar) de «móvil sin autorizar» (escribir el código).
create or replace function public.estado_acceso()
returns json language sql stable security definer set search_path = '' as $$
  select json_build_object(
    'tiene_perfil', exists (select 1 from public.profiles where user_id = auth.uid()),
    'hay_admin', true,
    'requiere_codigo', true,
    'sesion_viva', private.sesion_viva(),
    'dispositivo_ok', private.acceso_ok(),
    'registrar', private.sesion_confianza() and not private.dispositivo_ok(),
    'es_admin', private.es_admin() and private.acceso_ok()
  );
$$;
revoke all on function public.estado_acceso() from public, anon;
grant execute on function public.estado_acceso() to authenticated;
