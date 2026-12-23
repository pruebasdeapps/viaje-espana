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

-- Sin políticas aquí a propósito: con RLS activo y sin políticas nadie lee ni escribe.
-- Las crea migrations/20261223000000_blindaje.sql.

-- Nota: NO se usa trigger de updated_at a propósito.
-- La app controla "updated_at" para resolver conflictos (gana el último cambio).

-- ============================================================
-- Almacenamiento de entradas (PDF, .pkpass, imágenes)
-- ============================================================
insert into storage.buckets (id, name, public)
values ('entradas', 'entradas', false)
on conflict (id) do nothing;

