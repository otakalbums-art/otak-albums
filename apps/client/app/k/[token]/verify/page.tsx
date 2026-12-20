import { redirect } from "next/navigation";
import { createSupabaseServiceRoleClient } from "@otak/supabase";
import { classTitle } from "@otak/supabase/cabinet";
import { phoneCheckRequired } from "@/lib/phone-gate";
import { PhoneForm } from "./phone-form";

export const dynamic = "force-dynamic";

/** «Безпека» (0033): перед входом за персональним посиланням — номер телефону з CRM. */
export default async function VerifyPhonePage({ params }: { params: { token: string } }) {
  const { data: student } = await createSupabaseServiceRoleClient()
    .from("students")
    .select("phone, classes(name, schools(name), status, phone_check_enabled)")
    .eq("access_token", params.token)
    .maybeSingle();
  const klass = (student as any)?.classes;
  if (!student || !klass || klass.status === "archived") redirect("/link-invalid");
  // Перевірку вимкнули або номера немає — звичайний вхід.
  if (!phoneCheckRequired(klass, student)) redirect(`/k/${encodeURIComponent(params.token)}`);

  return <PhoneForm token={params.token} title={classTitle(klass.schools?.name, klass.name)} />;
}
