// ============================================================================
// جدول أوامر العمل
// ----------------------------------------------------------------------------
// الأعمدة ليست مكتوبة هنا: تأتي من الحقول المعلّمة بـ inTable في app.spec.ts،
// ثم نضيف ثلاثة أعمدة يحسبها النظام دائماً: الأولوية، الحالة، وSLA.
//
// عمود SLA هو سبب وجود هذه الشاشة: شريط + نسبة + وقت متبقٍ. المشرف يرى
// الترتيب بالعين قبل أن يقرأ رقماً.
// ============================================================================

import Link from "next/link";
import { spec } from "@/app.spec";
import { priorityValue, statusValue, tableFields, type WorkOrder } from "@/lib/spec";
import { slaStatus } from "@/lib/sla";
import { optionLabel, station } from "@/lib/reference";
import { formatDuration, formatRelative, formatValue } from "@/lib/format";
import { Badge, EmptyState, Meter, TableShell, TD, TH } from "@/components/ui";

export default function DataTable({
  rows,
  nowMs,
  emptyHint,
}: {
  rows: WorkOrder[];
  nowMs: number;
  emptyHint?: string;
}) {
  const columns = tableFields(spec);

  if (rows.length === 0) {
    return (
      <EmptyState
        title="لا أوامر عمل مطابقة"
        hint={emptyHint ?? "جرّب إزالة أحد الفلاتر، أو أنشئ أمر عمل جديداً من النموذج أعلاه."}
      />
    );
  }

  return (
    <TableShell caption="قائمة أوامر العمل" minWidth={1040}>
      <thead className="bg-inset">
        <tr className="border-b border-border">
          <th scope="col" className={TH}>رقم الأمر</th>
          {columns.map((field) => (
            <th key={field.name} scope="col" className={TH}>
              {field.label}
            </th>
          ))}
          <th scope="col" className={TH}>{spec.priority.label}</th>
          <th scope="col" className={TH}>{spec.status.label}</th>
          <th scope="col" className={TH}>SLA</th>
          <th scope="col" className={TH}>أُنشئ</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => {
          const status = statusValue(spec, String(row.status));
          const priority = priorityValue(spec, String(row.priority));
          const sla = slaStatus(row, nowMs);

          return (
            <tr key={row.id} className="border-b border-border last:border-0 hover:bg-inset/60">
              <td className={TD}>
                <Link
                  href={`/records/${row.id}`}
                  className="font-mono text-xs font-medium text-accent hover:underline"
                >
                  {row.id}
                </Link>
                {row.escalated ? (
                  <span className="ms-1 align-middle text-[10px] font-medium text-bad">مصعَّد</span>
                ) : null}
              </td>

              {columns.map((field) => (
                <td key={field.name} className={`${TD} ${field.type === "number" ? "tabular" : ""}`}>
                  {field.type === "enum" ? (
                    <span className="line-clamp-2 text-xs" title={field.name === "station_code" ? station(String(row[field.name]))?.name : undefined}>
                      {optionLabel(field.name, row[field.name])}
                    </span>
                  ) : (
                    <span className="line-clamp-2 text-xs">
                      {formatValue(row[field.name], field.type)}
                    </span>
                  )}
                </td>
              ))}

              <td className={TD}>
                <Badge label={priority.label} tone={priority.tone} />
              </td>
              <td className={TD}>
                <Badge label={status.label} tone={status.tone} />
              </td>
              <td className={TD}>
                <div className="min-w-28">
                  <Meter percent={sla.percent} tone={sla.tone} size="sm" />
                  <span className="tabular text-[11px] text-muted" title={sla.label}>
                    {sla.percent}% · {formatDuration(sla.remaining)}
                  </span>
                </div>
              </td>
              <td className={`${TD} whitespace-nowrap text-[11px] text-muted`}>
                {formatRelative(String(row.created_at), nowMs)}
              </td>
            </tr>
          );
        })}
      </tbody>
    </TableShell>
  );
}
