-- Коментарі батьків до фото (до 100 символів): побажання до ретуші тощо,
-- напр. «Прибрати почервоніння на обличчі». Один коментар від дитини на фото.
-- Пишуть батьки в галереї (apps/client), бачить адмін у CRM.
create table if not exists public.photo_comments (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students(id) on delete cascade,
  photo_id uuid not null references public.photos(id) on delete cascade,
  comment text not null check (char_length(comment) between 1 and 100),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (student_id, photo_id)
);
create index if not exists photo_comments_photo_idx on public.photo_comments (photo_id);

alter table public.photo_comments enable row level security;
drop policy if exists "admins manage photo comments" on public.photo_comments;
create policy "admins manage photo comments" on public.photo_comments
  for all using (is_admin()) with check (is_admin());
