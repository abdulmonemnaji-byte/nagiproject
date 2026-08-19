// ============================================================================
// الهيكل العام: شريط جانبي + شريط علوي + منطقة محتوى
// ----------------------------------------------------------------------------
// مكوّن خادم: يقرأ الجلسة ويبني قائمة التنقّل من الصلاحيات، فلا يرى المستخدم
// شاشة لا يستطيع فتحها. الأجزاء التفاعلية الصغيرة فقط هي مكوّنات عميل
// (التنقّل النشط، البحث، مبدّل الدور، مبدّل الوضع الليلي).
// ============================================================================

import { spec } from "@/app.spec";
import { ROLES, can, roleDefinition } from "@/lib/rbac";
import { getSession } from "@/lib/session";
import { storageMode } from "@/lib/store";
import { aiMode } from "@/lib/ai";
import { teams, technicians } from "@/lib/reference";
import NavLinks, { type NavItem } from "@/components/NavLinks";
import GlobalSearch from "@/components/GlobalSearch";
import RoleSwitcher from "@/components/RoleSwitcher";
import ThemeToggle from "@/components/ThemeToggle";
import NotificationBell from "@/components/NotificationBell";

export default async function AppShell({ children }: { children: React.ReactNode }) {
  const session = await getSession();
  const definition = roleDefinition(session.role);

  const items: NavItem[] = [
    { href: "/", label: "اللوحة التشغيلية", hint: "المؤشرات والتوزيعات" },
    { href: "/records", label: "أوامر العمل", hint: "القائمة الكاملة والفلاتر" },
  ];

  if (can(session.role, "dispatch_order")) {
    items.push({ href: "/dispatch", label: "مركز التوزيع", hint: "سحب وإفلات واقتراح آلي" });
  }
  items.push({ href: "/live", label: "المراقبة اللحظية", hint: "تنبيهات وخريطة" });
  items.push({ href: "/teams", label: "الفرق والفنيون", hint: "الأحمال والأداء" });
  items.push({ href: "/stations", label: "المحطات", hint: "الحالة والأعطال المتكررة" });

  if (can(session.role, "view_reports")) {
    items.push({ href: "/reports", label: "التقارير", hint: "مؤشرات الأداء والتصدير" });
  }
  if (can(session.role, "view_audit")) {
    items.push({ href: "/audit", label: "سجل التدقيق", hint: "من فعل ماذا ومتى" });
  }

  const roleOptions = ROLES.map((r) => ({
    role: r.role,
    label: r.label,
    hint: r.hint,
    scope: r.scope,
  }));

  const teamOptions = teams().map((t) => ({ code: t.code, label: `${t.code} · ${t.name}` }));
  const technicianOptions = technicians().map((t) => ({
    code: t.code,
    label: `${t.code} · ${t.name}`,
    team_code: t.team_code,
  }));

  return (
    <div className="flex min-h-screen flex-col lg:flex-row">
      <aside className="border-b border-border bg-surface lg:w-64 lg:shrink-0 lg:border-b-0 lg:border-s">
        <div className="flex items-center gap-2 px-4 py-4">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-md bg-brand font-mono text-[11px] font-semibold text-white">
            {spec.app.org}
          </span>
          <span className="text-sm font-semibold leading-tight tracking-tight text-text">
            {spec.app.name}
          </span>
        </div>

        <NavLinks items={items} />

        <div className="hidden border-t border-border px-4 py-3 text-[11px] leading-relaxed text-muted lg:block">
          <p>
            التخزين: <span className="font-medium text-body">{storageMode()}</span>
          </p>
          <p>
            الذكاء الاصطناعي:{" "}
            <span className="font-medium text-body">
              {aiMode() === "mock" ? "قواعد محلية" : "بوابة النموذج"}
            </span>
          </p>
          <p className="mt-2">
            النطاق:{" "}
            <span className="font-medium text-body">
              {definition.scope === "all"
                ? "كل الأوامر"
                : definition.scope === "team"
                  ? `أوامر الفريق ${session.team_code ?? "—"}`
                  : `أوامر الفني ${session.technician_code ?? "—"}`}
            </span>
          </p>
        </div>
      </aside>

      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-20 flex flex-wrap items-center justify-between gap-2 border-b border-border bg-surface/95 px-4 py-2 backdrop-blur no-print sm:px-6">
          <GlobalSearch />
          <div className="flex flex-wrap items-center gap-2">
            <NotificationBell />
            <ThemeToggle />
            <RoleSwitcher
              roles={roleOptions}
              current={session.role}
              teams={teamOptions}
              technicians={technicianOptions}
              currentTeam={session.team_code}
              currentTechnician={session.technician_code}
            />
          </div>
        </header>

        <main className="mx-auto max-w-[1400px] px-4 py-6 sm:px-6">{children}</main>

        <footer className="px-4 pb-6 text-center text-xs text-muted sm:px-6">
          بيانات اصطناعية بالكامل — تطبيق داخلي لأغراض التدريب والتقييم، غير معتمد
          للاستخدام على بيانات تشغيل حقيقية. مبدّل الأدوار ليس مصادقة.
        </footer>
      </div>
    </div>
  );
}
