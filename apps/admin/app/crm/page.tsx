import { redirect } from "next/navigation";

/**
 * Окремої вкладки CRM більше немає: список класів — «Класи та групи», а CRM
 * класу відкривається кнопкою «CRM» у його рядку (/classes/[classId]/crm).
 * Старі закладки /crm ведуть туди.
 */
export const dynamic = "force-dynamic";

export default function CrmIndexPage() {
  redirect("/classes");
}
