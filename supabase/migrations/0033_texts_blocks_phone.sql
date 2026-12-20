-- 1) «Кнопки та тексти»: вступ повідомлення з персональними посиланнями — для кожного типу альбому.
--    Порожньо — стандартний текст. Підстановки: {клас}, {дата}.
alter table public.album_types add column if not exists links_intro text;

-- 2) Приховані блоки адмінки (Фінанси на дашборді тощо) — для кожного адміна окремо.
alter table public.admin_users add column if not exists hidden_blocks text[] not null default '{}';

-- 3) «Безпека»: вхід за персональним посиланням лише з номером телефону.
alter table public.students add column if not exists phone text;               -- 380XXXXXXXXX
alter table public.students add column if not exists phone_fail_count int not null default 0;
alter table public.students add column if not exists phone_fail_at timestamptz;
alter table public.classes add column if not exists phone_check_enabled boolean not null default false;
