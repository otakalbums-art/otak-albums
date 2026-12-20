import { randomBytes } from "crypto";
import type { NextResponse } from "next/server";
import { classTitle } from "@otak/supabase/cabinet";
import { notifyAdmins } from "@otak/push";

export const LINK_SESSION_DAYS = 365;

/**
 * Сесія за персональним посиланням (/k/[token] і перевірка телефону).
 * Наявну сесію не перезаписуємо — інакше вхід з другого телефона розлогінив би перший.
 */
export async function issueLinkSession(
  supabase: any,
  student: { id: string; first_name: string; last_name: string; session_token: string | null; first_login_at: string | null },
  klass: { id: string; name: string; schools?: { name: string } | null }
) {
  const sessionToken = student.session_token ?? randomBytes(24).toString("hex");
  const expiresAt = new Date(Date.now() + LINK_SESSION_DAYS * 24 * 60 * 60 * 1000);
  const isFirstLogin = !student.first_login_at;

  const update: Record<string, unknown> = { session_token: sessionToken, session_expires_at: expiresAt.toISOString() };
  if (isFirstLogin) update.first_login_at = new Date().toISOString();
  await supabase.from("students").update(update as never).eq("id", student.id);

  if (isFirstLogin) {
    notifyAdmins(supabase, {
      tab: "crm",
      title: "Батьки відкрили кабінет",
      body: `${student.last_name} ${student.first_name} (${classTitle(klass.schools?.name, klass.name)}) — вперше за персональним посиланням`,
      url: `/classes/${klass.id}/crm`,
    }).catch((err) => console.error("[push] first-login notify:", err));
  }
  return { sessionToken, expiresAt };
}

export function setSessionCookie(res: NextResponse, sessionToken: string, expiresAt: Date) {
  res.cookies.set("otak_session", sessionToken, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    expires: expiresAt,
    path: "/",
  });
  return res;
}
