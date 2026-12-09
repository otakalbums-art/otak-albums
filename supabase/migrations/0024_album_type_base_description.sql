-- Короткий опис базового альбому для батьків (картка «Базовий» поряд із варіантами).
alter table public.album_types add column if not exists base_description text;
