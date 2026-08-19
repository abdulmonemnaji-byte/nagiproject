// ============================================================================
// سجل التدقيق
// ============================================================================
// كل عملية حساسة في هذا التطبيق تكتب سطراً هنا: الإنشاء، التوزيع، إعادة
// التوزيع، تغيير الحالة، تعيين الفني، الملاحظات، المرفقات، التصعيد، وقرار
// المستخدم في كل اقتراح آلي.
//
// السجل للقراءة فقط: لا يوجد في التطبيق أي مسار يحذف منه أو يعدّله — وهذه
// نصف قيمة سجل التدقيق. النصف الآخر أن يُقرأ فعلاً، ولذلك هو شاشة لا ملف.
// ============================================================================

import Link from "next/link";
import { getSession } from "@/lib/session";
import { can, roleLabel } from "@/lib/rbac";
import { listAudit } from "@/lib/store";
import { stripControlChars } from "@/lib/validate";
import { formatDateTime, formatNumber } from "@/lib/format";
import {
  Badge,
  EmptyState,
  Notice,
  PageHeader,
  TD,
  TH,
  TableShell,
} from "@/components/ui";

export const dynamic = "force-dynamic";

const ACTION_LABELS: Record<string, string> = {
  create: "إنشاء",
  dispatch: "توزيع",
  reassign: "إعادة توزيع",
  status_change: "تغيير حالة",
  assign_technician: "تعيين فني",
  note: "ملاحظة",
  attachment: "مرفق",
  escalate: "تصعيد",
  auto_escalate: "تصعيد تلقائي",
  ai_decision: "قرار في اقتراح آلي",
  close: "إغلاق",
  cancel: "إلغاء",
};

const ACTION_TONES: Record<string, "info" | "warn" | "bad" | "good" | "muted"> = {
  create: "info",
  dispatch: "info",
  reassign: "warn",
  status_change: "muted",
  escalate: "bad",
  auto_escalate: "bad",
  ai_decision: "info",
  close: "good",
  cancel: "muted",
};

export default async function AuditPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await getSession();
  if (!can(session.role, "view_audit")) {
    return (
      <>
        <PageHeader title="سجل التدقيق" />
        <Notice tone="bad">
          سجل التدقيق متاح لمدير النظام ومدير العمليات فقط. بدّل الدور من الشريط العلوي
          لتجربته.
        </Notice>
      </>
    );
  }

  const params = await searchParams;
  const search = stripControlChars(typeof params.search === "string" ? params.search : "")
    .trim()
    .slice(0, 64)
    .toLowerCase();
  const action = typeof params.action === "string" ? params.action : "";

  const all = await listAudit();
  let rows = all;
  if (action) rows = rows.filter((r) => r.action === action);
  if (search) {
    rows = rows.filter((r) =>
      `${r.entity_id} ${r.summary} ${r.actor_role} ${r.action}`.toLowerCase().includes(search),
    );
  }

  const actions = [...new Set(all.map((r) => r.action))].sort();

  return (
    <>
      <PageHeader
        title="سجل التدقيق"
        subtitle={`${formatNumber(rows.length)} عملية من ${formatNumber(all.length)} · للقراءة فقط`}
        action={
          can(session.role, "export_data") ? (
            <a
              href="/api/export?entity=audit"
              className="inline-flex h-9 items-center rounded-md border border-border bg-surface px-3 text-sm font-medium text-text hover:bg-inset"
            >
              تصدير CSV
            </a>
          ) : null
        }
      />

      <nav className="mb-4 flex flex-wrap items-center gap-1.5 no-print" aria-label="تصفية حسب العملية">
        <Link
          href="/audit"
          className={`rounded-md border px-2.5 py-1 text-xs ${
            action
              ? "border-border bg-surface text-body hover:bg-inset"
              : "border-accent/30 bg-accent/10 font-medium text-accent"
          }`}
        >
          كل العمليات
        </Link>
        {actions.map((key) => (
          <Link
            key={key}
            href={`/audit?action=${key}`}
            className={`rounded-md border px-2.5 py-1 text-xs ${
              action === key
                ? "border-accent/30 bg-accent/10 font-medium text-accent"
                : "border-border bg-surface text-body hover:bg-inset"
            }`}
          >
            {ACTION_LABELS[key] ?? key}
          </Link>
        ))}
      </nav>

      {rows.length === 0 ? (
        <EmptyState
          title="لا عمليات مطابقة"
          hint="جرّب إزالة التصفية، أو نفّذ إجراءً على أمر عمل وارجع إلى هنا."
        />
      ) : (
        <TableShell caption="سجل التدقيق" minWidth={860}>
          <thead className="bg-inset">
            <tr className="border-b border-border">
              <th scope="col" className={TH}>التاريخ والوقت</th>
              <th scope="col" className={TH}>العملية</th>
              <th scope="col" className={TH}>الدور المنفّذ</th>
              <th scope="col" className={TH}>الكيان</th>
              <th scope="col" className={TH}>الوصف</th>
            </tr>
          </thead>
          <tbody>
            {rows.slice(0, 300).map((row) => (
              <tr key={row.id} className="border-b border-border last:border-0">
                <td className={`${TD} whitespace-nowrap text-[11px] text-muted`}>
                  {formatDateTime(row.at)}
                </td>
                <td className={TD}>
                  <Badge
                    label={ACTION_LABELS[row.action] ?? row.action}
                    tone={ACTION_TONES[row.action] ?? "muted"}
                  />
                </td>
                <td className={`${TD} text-xs`}>
                  {row.actor_role === "system" || row.entity === "sla_engine"
                    ? "النظام"
                    : roleLabel(row.actor_role)}
                </td>
                <td className={TD}>
                  {row.entity === "work_order" ? (
                    <Link
                      href={`/records/${row.entity_id}`}
                      className="font-mono text-xs text-accent hover:underline"
                    >
                      {row.entity_id}
                    </Link>
                  ) : (
                    <span className="font-mono text-xs text-muted">{row.entity_id}</span>
                  )}
                </td>
                <td className={`${TD} text-xs`}>{row.summary}</td>
              </tr>
            ))}
          </tbody>
        </TableShell>
      )}

      {rows.length > 300 ? (
        <p className="mt-3 text-xs text-muted">
          يُعرض أول 300 سطر. استخدم التصفية أعلاه أو صدّر الملف الكامل CSV.
        </p>
      ) : null}
    </>
  );
}
