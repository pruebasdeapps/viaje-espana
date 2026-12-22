-- Un móvil atrasado no puede sobrescribir una versión más nueva: esa fila se ignora.
-- (El prefijo «a_» hace que se ejecute antes que proteger_estructura_trg.)
create or replace function private.ignorar_version_vieja()
returns trigger language plpgsql set search_path to '' as $$
begin
  if auth.uid() is not null and new.updated_at < old.updated_at then
    return null;
  end if;
  return new;
end $$;
drop trigger if exists a_ignorar_version_vieja_trg on public.trip_items;
create trigger a_ignorar_version_vieja_trg before update on public.trip_items
  for each row execute function private.ignorar_version_vieja();
