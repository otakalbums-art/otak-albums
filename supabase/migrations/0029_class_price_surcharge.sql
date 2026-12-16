-- Надбавка до ціни альбому для конкретного класу чи групи: базова ціна типу
-- альбому 2000 ₴ + надбавка 400 ₴ = 2400 ₴ для цієї групи, а вже зверху —
-- доплати за варіанти (розвороти) й додаткові послуги. Задається в CRM класу.
alter table public.classes add column if not exists price_surcharge integer not null default 0;
alter table public.classes drop constraint if exists classes_price_surcharge_check;
alter table public.classes add constraint classes_price_surcharge_check check (price_surcharge >= 0);
