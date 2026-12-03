-- Оригінали фото переїжджають у Backblaze B2 щоночі (apps/admin/scripts/move-to-b2.mjs).
--   photos.storage_backend — де зараз лежить ОРИГІНАЛ: 'supabase' (вдень, щойно
--   прийшов) або 'b2' (після нічного перенесення). Ключ у B2 = той самий storage_path.
--   Мініатюри/preview/tiny завжди лишаються в Supabase.

alter table public.photos
  add column if not exists storage_backend text not null default 'supabase'
  check (storage_backend in ('supabase', 'b2'));
alter table public.photos add column if not exists moved_to_b2_at timestamptz;
create index if not exists photos_pending_b2_idx
  on public.photos (uploaded_at) where storage_backend = 'supabase';

-- Копії в B2, які треба прибрати (фото видалено або камера/адмін замінили файл).
-- Нічна задача видаляє їх із B2 і чистить цю чергу.
create table if not exists public.b2_pending_deletes (
  path text primary key,
  created_at timestamptz not null default now()
);
alter table public.b2_pending_deletes enable row level security;

create or replace function public.photos_b2_track() returns trigger
language plpgsql as $$
begin
  if tg_op = 'UPDATE' then
    -- Новий файл завжди спершу потрапляє в Supabase.
    if new.storage_path is distinct from old.storage_path then
      if old.storage_backend = 'b2' then
        insert into public.b2_pending_deletes (path) values (old.storage_path) on conflict do nothing;
      end if;
      new.storage_backend := 'supabase';
      new.moved_to_b2_at := null;
    end if;
    return new;
  end if;
  -- DELETE (і каскадне видалення класу)
  if old.storage_backend = 'b2' then
    insert into public.b2_pending_deletes (path) values (old.storage_path) on conflict do nothing;
  end if;
  return old;
end $$;

drop trigger if exists photos_b2_track_upd on public.photos;
create trigger photos_b2_track_upd before update on public.photos
  for each row execute function public.photos_b2_track();
drop trigger if exists photos_b2_track_del on public.photos;
create trigger photos_b2_track_del after delete on public.photos
  for each row execute function public.photos_b2_track();

-- Секрети серверного коду (ключ B2 для підписаних посилань на Vercel).
-- RLS увімкнено і політик немає: читати може лише service_role.
create table if not exists public.app_secrets (
  key text primary key,
  value text not null,
  updated_at timestamptz not null default now()
);
alter table public.app_secrets enable row level security;
