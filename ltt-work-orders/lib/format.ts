// ============================================================================
// التنسيق — مكان واحد لكل رقم وتاريخ ومدة
// ----------------------------------------------------------------------------
// نستخدم Intl بدل تنسيق يدوي: الفواصل والتقويم واتجاه الأرقام تأتي صحيحة
// تلقائياً حسب لغة التطبيق المعرّفة في app.spec.ts.
//
// ملاحظة مقصودة: نستخدم أرقاماً لاتينية (ar-LY بترقيم latn) لأن لوحة عمليات
// تُقرأ بسرعة، وخلط الترقيمين في جدول واحد يُبطئ القراءة.
// ============================================================================

import { spec } from "@/app.spec";

const locale = `${spec.app.locale}-LY-u-nu-latn`;

export function formatNumber(value: number): string {
  return new Intl.NumberFormat(locale).format(value);
}

export function formatPercent(value: number): string {
  return `${formatNumber(Math.round(value))}%`;
}

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat(locale, {
    year: "numeric",
    month: "short",
    day: "numeric",
  }).format(d);
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat(locale, {
    dateStyle: "short",
    timeStyle: "short",
  }).format(d);
}

export function formatTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat(locale, { timeStyle: "short" }).format(d);
}

/**
 * مدة بالدقائق إلى نص مقروء: 95 => «١س ٣٥د».
 * القيمة السالبة تعني تجاوزاً، فنضيف علامة صريحة بدل إشارة ناقص وحدها.
 */
export function formatDuration(minutes: number | null | undefined): string {
  if (minutes === null || minutes === undefined || !Number.isFinite(minutes)) return "—";
  const over = minutes < 0;
  const total = Math.abs(Math.round(minutes));
  const days = Math.floor(total / 1440);
  const hours = Math.floor((total % 1440) / 60);
  const mins = total % 60;

  const parts: string[] = [];
  if (days > 0) parts.push(`${formatNumber(days)}ي`);
  if (hours > 0) parts.push(`${formatNumber(hours)}س`);
  if (parts.length === 0 || (days === 0 && mins > 0)) parts.push(`${formatNumber(mins)}د`);

  const text = parts.join(" ");
  return over ? `متأخر ${text}` : text;
}

/** «قبل ١٢ دقيقة» — للمراقبة اللحظية */
export function formatRelative(iso: string | null | undefined, nowMs: number): string {
  if (!iso) return "—";
  const at = Date.parse(iso);
  if (Number.isNaN(at)) return "—";
  const minutes = Math.round((nowMs - at) / 60000);
  if (minutes < 1) return "الآن";
  if (minutes < 60) return `قبل ${formatNumber(minutes)} د`;
  if (minutes < 1440) return `قبل ${formatNumber(Math.floor(minutes / 60))} س`;
  return `قبل ${formatNumber(Math.floor(minutes / 1440))} ي`;
}

/** يعرض قيمة حقل بحسب نوعها — يمنع ظهور undefined أو [object Object] */
export function formatValue(value: unknown, type: string): string {
  if (value === null || value === undefined || value === "") return "—";
  if (type === "number") return formatNumber(Number(value));
  if (type === "date") return formatDate(String(value));
  if (type === "boolean") return value ? "نعم" : "لا";
  return String(value);
}
