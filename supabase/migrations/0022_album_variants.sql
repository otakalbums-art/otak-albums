-- Варіанти альбому (розширення) для типу альбому: напр. для садочка
-- «+4 портрети на сторінці» і «Додатковий розворот». Кожен варіант має
-- доплату (додається до суми замовлення) і власну кількість фото в кожному
-- фото-місці; редагується в адмінці (Типи альбомів → Слоти CRM).
-- Варіант обирають батьки (кабінет) або адмін (CRM).

-- Базова кількість фото може бути 0: місце з'являється лише у варіантах (напр. «Портрет 2»).
alter table public.album_type_slots drop constraint if exists album_type_slots_max_photos_check;
alter table public.album_type_slots add constraint album_type_slots_max_photos_check check (max_photos >= 0);
-- Підписи позицій усередині місця: «Сторінка 1 (з текстом)», «Сторінка 2»…
alter table public.album_type_slots add column if not exists position_labels text[] not null default '{}';

create table if not exists public.album_variants (
  id uuid primary key default gen_random_uuid(),
  album_type_id uuid not null references public.album_types(id) on delete cascade,
  name text not null,
  description text,
  price integer not null default 0 check (price >= 0), -- доплата до вартості альбому, грн
  promote boolean not null default false,              -- показувати батькам у спливному вікні й панелі
  image_path text,                                     -- приклад розвороту (бакет photos, _promo/…)
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists album_variants_type_idx on public.album_variants (album_type_id);

-- Скільки фото в кожному місці для варіанту (немає рядка — як у базовому альбомі).
create table if not exists public.album_variant_slots (
  variant_id uuid not null references public.album_variants(id) on delete cascade,
  slot_id uuid not null references public.album_type_slots(id) on delete cascade,
  photo_count integer not null check (photo_count >= 0),
  primary key (variant_id, slot_id)
);

alter table public.students
  add column if not exists album_variant_id uuid references public.album_variants(id) on delete set null;

alter table public.album_variants enable row level security;
alter table public.album_variant_slots enable row level security;
drop policy if exists "admins manage album variants" on public.album_variants;
create policy "admins manage album variants" on public.album_variants
  for all using (is_admin()) with check (is_admin());
drop policy if exists "admins manage album variant slots" on public.album_variant_slots;
create policy "admins manage album variant slots" on public.album_variant_slots
  for all using (is_admin()) with check (is_admin());
