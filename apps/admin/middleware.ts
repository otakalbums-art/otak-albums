import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { ADMIN_TABS, pathToTab } from "@/lib/admin-tabs";

/**
 * Захист усіх адмінських сторінок:
 *  1. Без Supabase Auth-сесії — редірект на /login.
 *  2. Є сесія, але немає рядка в admin_users (чужий Supabase Auth-акаунт
 *     цього ж проєкту) — так само на /login. Раніше middleware перевіряв
 *     лише факт сесії, не членство в admin_users — сторінки (порожні
 *     через RLS, але видимі) пропускались.
 *  3. Є admin_users, але роль не власник і поточний шлях відповідає
 *     вкладці поза admin_roles.tab_keys (або це /users — сторінка
 *     "Користувачі та ролі", завжди лише для власників) — редірект на
 *     першу дозволену вкладку, або на /no-access, якщо дозволених немає.
 * Логін-сторінку й статичні файли пропускаємо без перевірки.
 */
export async function middleware(req: NextRequest) {
  // Офіційний патерн @supabase/ssr для middleware: res треба перестворювати
  // всередині setAll (не просто мутувати один раз створений об'єкт), інакше
  // оновлений (refreshed) access-токен не долетить до відповіді. redirect()
  // нижче — це ЗАВЖДИ новий Response, тож куки з res туди копіюються вручну
  // через copyCookies(), інакше тихий refresh сесії губився б на кожному
  // редіректі цієї функції (а тут майже кожен шлях — редірект).
  let res = NextResponse.next({ request: req });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return req.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => req.cookies.set(name, value));
          res = NextResponse.next({ request: req });
          cookiesToSet.forEach(({ name, value, options }) => res.cookies.set(name, value, options));
        },
      },
    }
  );

  function copyCookies(target: NextResponse) {
    res.cookies.getAll().forEach((c) => target.cookies.set(c));
    return target;
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const isLoginPage = req.nextUrl.pathname.startsWith("/login");

  if (!user && !isLoginPage) {
    const url = req.nextUrl.clone();
    url.pathname = "/login";
    return copyCookies(NextResponse.redirect(url));
  }

  if (!user) return res; // на /login без сесії — нема що перевіряти далі

  const { data: admin } = await supabase
    .from("admin_users")
    .select("admin_roles(is_owner, tab_keys)")
    .eq("id", user.id)
    .maybeSingle();

  if (!admin) {
    // Сесія валідна, але це не підтверджений адмін цього застосунку.
    if (isLoginPage) return res;
    const url = req.nextUrl.clone();
    url.pathname = "/login";
    return copyCookies(NextResponse.redirect(url));
  }

  if (isLoginPage) {
    const url = req.nextUrl.clone();
    url.pathname = "/";
    return copyCookies(NextResponse.redirect(url));
  }

  const role = (admin as any).admin_roles as { is_owner: boolean; tab_keys: string[] } | null;
  const isOwner = !!role?.is_owner;
  const granted = role?.tab_keys ?? [];

  if (!isOwner) {
    const tab = pathToTab(req.nextUrl.pathname);
    // Сам список класів (/classes) — і для ролі з правом CRM: звідти відкривають CRM класу.
    const crmList = req.nextUrl.pathname === "/classes" && granted.includes("crm");
    const denied = tab === "users" || (tab !== null && !granted.includes(tab) && !crmList);
    if (denied) {
      const firstAllowedHref = ADMIN_TABS.find((t) => granted.includes(t.key))?.href;
      const url = req.nextUrl.clone();
      url.pathname = firstAllowedHref ?? "/no-access";
      if (url.pathname !== req.nextUrl.pathname) return copyCookies(NextResponse.redirect(url));
    }
  }

  return res;
}

export const config = {
  // Крім _next/static — виключаємо ще й статичні файли (public/logo.png,
  // App Router-івську favicon-конвенцію app/icon.png тощо) за розширенням:
  // без цього middleware редіректив їх на /login разом з рештою сторінок,
  // тож лого й фавікон були б биті саме на самій /login (де сесії ще нема).
  // api/cron — виклики Vercel Cron без сесії (роут сам перевіряє CRON_SECRET);
  // api/push/internal — сповіщення від сервера камер (роут сам перевіряє FTP_CONTROL_SECRET).
  // manifest.webmanifest і sw.js — щоб браузер розпізнав PWA «OA Admin» для встановлення.
  matcher: ["/((?!_next/static|_next/image|favicon.ico|api/cron/|api/push/internal|manifest\\.webmanifest|sw\\.js|.*\\.(?:png|jpg|jpeg|gif|svg|webp|ico|mjs)$).*)"],
};
