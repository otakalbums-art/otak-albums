-- Лічильник змін фото класу: галерея батьків опитує «чи є щось нове» кожні
-- кілька секунд, і замість читання всіх фото класу (~2500 рядків) тепер
-- читає один рядок звідси. Збільшують його самі зміни в photos (тригери).
-- Без foreign key навмисно: каскадне видалення класу видаляє й фото, і тригер
-- не має через це падати.
create table if not exists public.gallery_revisions (
  class_id uuid primary key,
  rev bigint not null default 1
);
alter table public.gallery_revisions enable row level security;
drop policy if exists "admins read gallery revisions" on public.gallery_revisions;
create policy "admins read gallery revisions" on public.gallery_revisions
  for select using (is_admin());

-- Один запис на операцію (не на кожне фото), класи — в одному порядку, щоб не було взаємних блокувань.
create or replace function public.bump_gallery_revision_insert() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.gallery_revisions as g (class_id)
  select distinct n.class_id from new_rows n where n.class_id is not null order by 1
  on conflict (class_id) do update set rev = g.rev + 1;
  return null;
end $$;

create or replace function public.bump_gallery_revision_delete() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.gallery_revisions as g (class_id)
  select distinct o.class_id from old_rows o where o.class_id is not null order by 1
  on conflict (class_id) do update set rev = g.rev + 1;
  return null;
end $$;

-- Службові зміни (аналіз облич, перенесення у хмару) галерея не бачить — їх пропускаємо.
create or replace function public.bump_gallery_revision_update() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.gallery_revisions as g (class_id)
  select distinct c.class_id
  from new_rows n
  join old_rows o on o.id = n.id
  cross join lateral (values (o.class_id), (n.class_id)) as c(class_id)
  where c.class_id is not null
    and (n.class_id, n.filename, n.storage_path, n.category, n.file_type)
        is distinct from (o.class_id, o.filename, o.storage_path, o.category, o.file_type)
  order by 1
  on conflict (class_id) do update set rev = g.rev + 1;
  return null;
end $$;

drop trigger if exists photos_gallery_rev_insert on public.photos;
create trigger photos_gallery_rev_insert after insert on public.photos
  referencing new table as new_rows
  for each statement execute function public.bump_gallery_revision_insert();

drop trigger if exists photos_gallery_rev_update on public.photos;
create trigger photos_gallery_rev_update after update on public.photos
  referencing old table as old_rows new table as new_rows
  for each statement execute function public.bump_gallery_revision_update();

drop trigger if exists photos_gallery_rev_delete on public.photos;
create trigger photos_gallery_rev_delete after delete on public.photos
  referencing old table as old_rows
  for each statement execute function public.bump_gallery_revision_delete();
