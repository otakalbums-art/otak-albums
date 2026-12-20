import { normalizePhone } from "@otak/supabase/cabinet";

/**
 * «Безпека» (0033, classes.phone_check_enabled): вхід до кабінету лише після номера
 * телефону з CRM. Після PHONE_MAX_FAILS помилок поспіль — пауза PHONE_LOCK_MIN хвилин,
 * щоб номер не можна було підібрати перебором.
 */
export const PHONE_MAX_FAILS = 5;
export const PHONE_LOCK_MIN = 15;

type GateStudent = { id: string; phone: string | null; phone_fail_count: number | null; phone_fail_at: string | null };

/** Чи потрібна перевірка: увімкнено в класі і в дитини є номер (без номера — пускаємо як раніше). */
export function phoneCheckRequired(klass: { phone_check_enabled?: boolean | null } | null, student: { phone?: string | null }) {
  return !!klass?.phone_check_enabled && !!student.phone;
}

export async function checkPhone(
  supabase: any,
  student: GateStudent,
  input: unknown,
  now = Date.now()
): Promise<{ ok: true } | { ok: false; status: number; error: string }> {
  const lastFail = student.phone_fail_at ? new Date(student.phone_fail_at).getTime() : 0;
  const windowOpen = now - lastFail < PHONE_LOCK_MIN * 60_000;
  const fails = windowOpen ? student.phone_fail_count ?? 0 : 0;

  if (fails >= PHONE_MAX_FAILS) {
    const left = Math.max(1, Math.ceil((lastFail + PHONE_LOCK_MIN * 60_000 - now) / 60_000));
    return { ok: false, status: 429, error: `Забагато спроб. Спробуйте ще раз через ${left} хв.` };
  }

  const phone = normalizePhone(input);
  if (!phone) return { ok: false, status: 400, error: "Введіть номер повністю, наприклад 067 123 45 67." };

  if (phone === student.phone) {
    if (student.phone_fail_count) {
      await supabase.from("students").update({ phone_fail_count: 0, phone_fail_at: null }).eq("id", student.id);
    }
    return { ok: true };
  }

  const nextFails = fails + 1;
  await supabase
    .from("students")
    .update({ phone_fail_count: nextFails, phone_fail_at: new Date(now).toISOString() })
    .eq("id", student.id);
  const left = PHONE_MAX_FAILS - nextFails;
  return {
    ok: false,
    status: 401,
    error:
      left > 0
        ? `Номер не збігається з тим, що вказано у фотографа. Залишилось спроб: ${left}.`
        : `Забагато спроб. Спробуйте ще раз через ${PHONE_LOCK_MIN} хв.`,
  };
}
