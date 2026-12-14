-- Вкладка «Фото моєї дитини» у вікні вибору фото для альбому (пошук за
-- обличчям). Вмикається/вимикається для кожного класу: адмінка → «Класи та групи».
alter table public.classes add column if not exists parent_child_photos_enabled boolean not null default true;
