-- CRM «Таблиця»: колонки, які адмін приховав для цього класу (спільно для всіх адмінів).
-- Ключі: time, deposit, extra, name, photo:<slot id>, slot:<slot id>, q:<ключ питання>.
alter table public.classes add column if not exists crm_hidden_columns text[] not null default '{}';
