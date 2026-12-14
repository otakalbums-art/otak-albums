-- Назви кнопок на сайті батьків, які задає адмін («Кнопки навігації»):
-- { "findChild": { "junior": "…", "senior": "…" } }. Порожньо — стандартна назва.
alter table public.global_settings add column if not exists nav_labels jsonb not null default '{}'::jsonb;
