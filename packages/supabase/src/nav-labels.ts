/**
 * Назви кнопок на сайті батьків, які адмін задає сам: адмінка → «Кнопки
 * навігації» (global_settings.nav_labels, 0028). Окремо для старших класів
 * (9–11, isSeniorClass) і для решти — садочків та молодших класів.
 * Нова кнопка — новий рядок у NAV_BUTTONS.
 */
export const NAV_BUTTONS = [
  {
    key: "findChild",
    title: "Пошук фото за обличчям",
    where: "Під фото, відкритим на весь екран: у галереї та під час вибору фото для альбому.",
    defaults: { junior: "Знайти мою дитину", senior: "Знайти мої фото" },
  },
] as const;

export type NavButtonKey = (typeof NAV_BUTTONS)[number]["key"];
export type NavAudience = "junior" | "senior";
export type NavLabels = Record<NavButtonKey, Record<NavAudience, string>>;

export const NAV_LABEL_MAX = 30;

export function cleanNavLabel(value: unknown) {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, NAV_LABEL_MAX).trim() : "";
}

/** Збережене адміном: лише відомі кнопки; "" — діє стандартна назва. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function parseNavLabels(raw: any): NavLabels {
  return Object.fromEntries(
    NAV_BUTTONS.map((b) => [
      b.key,
      { junior: cleanNavLabel(raw?.[b.key]?.junior), senior: cleanNavLabel(raw?.[b.key]?.senior) },
    ])
  ) as NavLabels;
}

/** Назва кнопки для класу. Якщо налаштування не прочитались — стандартна. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function loadNavLabel(supabase: any, key: NavButtonKey, senior: boolean): Promise<string> {
  const audience: NavAudience = senior ? "senior" : "junior";
  const { data } = await supabase.from("global_settings").select("nav_labels").maybeSingle();
  return parseNavLabels(data?.nav_labels)[key][audience] || NAV_BUTTONS.find((b) => b.key === key)!.defaults[audience];
}
