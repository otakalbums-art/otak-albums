-- Дашборд: перемикач «Завершили відбір = оплачено». Увімкнено — учні з
-- підтвердженим відбором рахуються у фінансах як оплачені (статус у CRM не змінюється).
alter table public.global_settings add column if not exists finance_confirmed_as_paid boolean not null default false;
