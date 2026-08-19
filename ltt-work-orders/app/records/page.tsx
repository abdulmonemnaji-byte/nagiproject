// ============================================================================
// شاشة أوامر العمل: نموذج إنشاء + فلاتر متقدمة + جدول + تقسيم صفحات
// ----------------------------------------------------------------------------
// searchParams تصل كوعد (Promise) في هذه النسخة من Next.js — لذلك await.
//
// النطاق يُطبَّق قبل الفلاتر: قائد الفريق يرى أوامر فريقه فقط، والفني يرى
// أوامره هو. الفلاتر تعمل داخل ما يُسمح له برؤيته، لا حوله.
// ============================================================================

import { Suspense } from "react";
import Link from "next/link";
import { spec } from "@/app.spec";
import { getSession } from "@/lib/session";
import { can, roleDefinition } from "@/lib/rbac";
import { listOrders } from "@/lib/store";
import { applyQuery, scopeRows } from "@/lib/query";
import { parseListQuery } from "@/lib/validate";
import { formatNumber } from "@/lib/format";
import { Card, Notice, PageHeader, SectionTitle, Skeleton } from "@/components/ui";
import DataTable from "@/components/DataTable";
import Filters from "@/components/Filters";
import RecordForm from "@/components/RecordForm";

export const dynamic = "force-dynamic";

export default async function RecordsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const sp = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (typeof value === "string") sp.set(key, value);
  }

  const session = await getSession();
  const nowMs = Date.now();
  const query = parseListQuery(sp);

  const all = scopeRows(await listOrders(), session);
  const result = applyQuery(all, query, nowMs);

  const scope = roleDefinition(session.role).scope;

  return (
    <>
      <PageHeader
        title={spec.record.labelPlural}
        subtitle={`${formatNumber(result.total)} أمر مطابق من ${formatNumber(all.length)} في نطاقك · صفحة ${result.page} من ${result.totalPages}`}
      />

      {scope !== "all" ? (
        <div className="mb-4">
          <Notice tone="info">
            نطاق دورك محدود:{" "}
            {scope === "team"
              ? `تظهر أوامر الفريق ${session.team_code ?? "—"} فقط.`
              : `تظهر الأوامر المسندة للفني ${session.technician_code ?? "—"} فقط.`}{" "}
            هذا مطبّق في الخادم، لا في الواجهة.
          </Notice>
        </div>
      ) : null}

      {can(session.role, "create_order") ? (
        <Card className="mb-6">
          <SectionTitle hint="مهلة التوزيع تبدأ من لحظة الحفظ">
            إنشاء {spec.record.label} جديد
          </SectionTitle>
          <RecordForm />
        </Card>
      ) : null}

      {/* Suspense مطلوب حول أي مكوّن يقرأ معاملات العنوان في العميل */}
      <Suspense fallback={<Skeleton className="mb-4 h-24 w-full" />}>
        <Filters total={result.total} canExport={can(session.role, "export_data")} />
      </Suspense>

      <DataTable rows={result.rows} nowMs={nowMs} />

      {result.totalPages > 1 ? (
        <nav className="mt-4 flex items-center justify-between gap-2 no-print" aria-label="التنقّل بين الصفحات">
          <PageLink sp={sp} page={result.page - 1} disabled={result.page <= 1} label="السابق" />
          <span className="tabular text-xs text-muted">
            صفحة {formatNumber(result.page)} من {formatNumber(result.totalPages)} ·{" "}
            {formatNumber(result.pageSize)} صف في الصفحة
          </span>
          <PageLink
            sp={sp}
            page={result.page + 1}
            disabled={result.page >= result.totalPages}
            label="التالي"
          />
        </nav>
      ) : null}
    </>
  );
}

/** رابط صفحة يحافظ على كل الفلاتر الحالية — لا يفقد المستخدم تصفيته */
function PageLink({
  sp,
  page,
  disabled,
  label,
}: {
  sp: URLSearchParams;
  page: number;
  disabled: boolean;
  label: string;
}) {
  if (disabled) {
    return (
      <span className="inline-flex h-9 items-center rounded-md border border-border px-3 text-sm text-muted opacity-50">
        {label}
      </span>
    );
  }
  const next = new URLSearchParams(sp.toString());
  next.set("page", String(page));
  return (
    <Link
      href={`?${next.toString()}`}
      className="inline-flex h-9 items-center rounded-md border border-border bg-surface px-3 text-sm font-medium text-text hover:bg-inset"
    >
      {label}
    </Link>
  );
}
