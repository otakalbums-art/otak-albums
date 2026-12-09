-- Варіант альбому можна вимкнути, не видаляючи: батьки його більше не бачать
-- (ні у виборі, ні у спливному вікні), а в дітей, які вже обрали, він лишається.
alter table public.album_variants add column if not exists enabled boolean not null default true;
