-- З яких категорій фото батьки обирають для місця в альбомі (Портрет 1 — лише
-- «Портрети», Фото в кубі — лише «Фото в кубі»). Порожньо — з усіх фото.
-- Налаштовується в адмінці: «Типи альбомів» → тип → «Слоти CRM».
alter table public.album_type_slots add column if not exists photo_categories text[] not null default '{}';

update public.album_type_slots set photo_categories = '{portrait}'
where kind = 'photo' and label ilike 'Портрет%' and photo_categories = '{}';

update public.album_type_slots set photo_categories = '{foto-v-kubi}'
where kind = 'photo' and label ilike 'Фото в кубі%' and photo_categories = '{}';
