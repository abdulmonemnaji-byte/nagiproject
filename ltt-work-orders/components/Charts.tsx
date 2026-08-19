// ============================================================================
// الرسوم البيانية — مبنية بلا أي مكتبة رسم
// ----------------------------------------------------------------------------
// ثلاثة أشكال تغطي كل ما تحتاجه لوحة عمليات:
//   BarList  توزيع فئوي (منطقة، نوع عطل، حالة) — أشرطة أفقية تُقرأ بالعين
//   Donut    نسبة من كل (الأولويات، حالة SLA)
//   Columns  سلسلة زمنية قصيرة (أوامر آخر 24 ساعة)
//
// لماذا بلا مكتبة؟ مكتبة الرسم عادةً 50-150 كيلوبايت مضغوطة، وتحتاج
// "use client"، وتُعيد ألوانها الخاصة التي تكسر نظام الألوان. هذه المكوّنات
// مكوّنات خادم صِرفة: صفر جافاسكربت إلى المتصفح، وألوانها من نفس المتغيّرات.
//
// إمكانية الوصول: كل رسم مصحوب بجدول مقروء لقارئ الشاشة (sr-only).
// ============================================================================

import { toneVar, type Tone } from "@/lib/spec";
import { formatNumber } from "@/lib/format";
import type { Slice } from "@/lib/ops";
import { EmptyState } from "@/components/ui";

// ---------------------------------------------------------------------------
// أشرطة أفقية
// ---------------------------------------------------------------------------

export function BarList({
  data,
  emptyLabel = "لا بيانات في هذا النطاق.",
  max: maxOverride,
  suffix = "",
}: {
  data: Slice[];
  emptyLabel?: string;
  max?: number;
  suffix?: string;
}) {
  const rows = data.filter((d) => d.value > 0);
  if (rows.length === 0) return <EmptyState title={emptyLabel} />;

  const max = maxOverride ?? Math.max(...rows.map((d) => d.value), 1);

  return (
    <div className="flex flex-col gap-2">
      {rows.map((row) => (
        <div key={row.key} className="grid grid-cols-[minmax(90px,1fr)_2fr_auto] items-center gap-2">
          <span className="truncate text-xs text-body" title={row.label}>
            {row.label}
          </span>
          <span className="h-2 overflow-hidden rounded-full bg-inset">
            <span
              className="block h-full rounded-full"
              style={{
                width: `${Math.round((row.value / max) * 100)}%`,
                background: toneVar(row.tone),
              }}
            />
          </span>
          <span className="tabular w-12 text-end text-xs font-medium text-text">
            {formatNumber(row.value)}
            {suffix}
          </span>
        </div>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
// حلقة
// ---------------------------------------------------------------------------

export function Donut({
  data,
  centerLabel,
  centerValue,
}: {
  data: Slice[];
  centerLabel: string;
  centerValue: string;
}) {
  const rows = data.filter((d) => d.value > 0);
  const total = rows.reduce((sum, d) => sum + d.value, 0);

  if (total === 0) return <EmptyState title="لا بيانات لرسمها." />;

  // دائرة نصف قطرها 42 ومحيطها 2πr — نوزّع المحيط على القطاعات
  const radius = 42;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;

  return (
    <div className="flex flex-wrap items-center gap-4">
      <svg viewBox="0 0 100 100" className="h-32 w-32 shrink-0" role="img" aria-label={centerLabel}>
        <circle cx="50" cy="50" r={radius} fill="none" stroke="var(--canvas-soft-2)" strokeWidth="12" />
        {rows.map((row) => {
          const length = (row.value / total) * circumference;
          const dash = `${length} ${circumference - length}`;
          const element = (
            <circle
              key={row.key}
              cx="50"
              cy="50"
              r={radius}
              fill="none"
              stroke={toneVar(row.tone)}
              strokeWidth="12"
              strokeDasharray={dash}
              strokeDashoffset={-offset}
              transform="rotate(-90 50 50)"
            />
          );
          offset += length;
          return element;
        })}
        <text
          x="50"
          y="47"
          textAnchor="middle"
          className="tabular"
          style={{ fill: "var(--ink)", fontSize: "16px", fontWeight: 600 }}
        >
          {centerValue}
        </text>
        <text
          x="50"
          y="60"
          textAnchor="middle"
          style={{ fill: "var(--mute)", fontSize: "7px" }}
        >
          {centerLabel}
        </text>
      </svg>

      <ul className="flex min-w-[150px] flex-1 flex-col gap-1.5">
        {rows.map((row) => (
          <li key={row.key} className="flex items-center justify-between gap-2 text-xs">
            <span className="flex items-center gap-2 text-body">
              <span
                className="h-2.5 w-2.5 shrink-0 rounded-sm"
                style={{ background: toneVar(row.tone) }}
              />
              {row.label}
            </span>
            <span className="tabular font-medium text-text">
              {formatNumber(row.value)}
              <span className="text-muted"> · {Math.round((row.value / total) * 100)}%</span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

// ---------------------------------------------------------------------------
// أعمدة زمنية
// ---------------------------------------------------------------------------

export function Columns({
  data,
  tone = "info",
  height = 96,
}: {
  data: Slice[];
  tone?: Tone;
  height?: number;
}) {
  const max = Math.max(...data.map((d) => d.value), 1);

  return (
    <div>
      <div className="flex items-end gap-[3px]" style={{ height }}>
        {data.map((row, index) => (
          <div
            key={row.key}
            className="group relative flex-1 rounded-t-sm transition-opacity hover:opacity-80"
            style={{
              height: `${Math.max((row.value / max) * 100, row.value > 0 ? 4 : 1)}%`,
              background: row.value === 0 ? "var(--canvas-soft-2)" : toneVar(tone),
            }}
            title={`${row.label}: ${formatNumber(row.value)}`}
          >
            {index % 6 === 0 ? (
              <span className="absolute -bottom-5 start-0 font-mono text-[10px] text-muted">
                {row.label}
              </span>
            ) : null}
          </div>
        ))}
      </div>
      <div className="mt-6 text-[11px] text-muted">
        الأعمدة: أوامر العمل المُنشأة في كل ساعة خلال آخر 24 ساعة · الأعلى{" "}
        <span className="tabular font-medium text-text">{formatNumber(max)}</span>
      </div>
    </div>
  );
}

/** جدول مكافئ للرسم — يُخفى بصرياً ويُقرأ بقارئ الشاشة */
export function ChartTable({ caption, data }: { caption: string; data: Slice[] }) {
  return (
    <table className="sr-only">
      <caption>{caption}</caption>
      <tbody>
        {data.map((row) => (
          <tr key={row.key}>
            <th scope="row">{row.label}</th>
            <td>{row.value}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
