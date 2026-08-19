// ============================================================================
// مكوّنات الواجهة الأساسية
// ----------------------------------------------------------------------------
// لا مكتبة واجهة خارجية: المتدرّب — ومهندس الصيانة بعده — يستطيع قراءة كل
// سطر يشحنه التطبيق.
//
// قواعد الشكل مقفلة ومتّسقة عبر التطبيق كله:
//   نصف قطر:  الأزرار والمدخلات 6px · البطاقات 8px · الشارات دائرية
//   الظل:      shadow-card فقط، وshadow-float للعناصر العائمة
//   اللون:     من متغيّرات globals.css حصراً — لا لون مكتوب داخل مكوّن
// ============================================================================

import Link from "next/link";
import type { ReactNode } from "react";
import { toneClasses, toneVar, type Tone } from "@/lib/spec";

export function PageHeader({
  title,
  subtitle,
  action,
}: {
  title: string;
  subtitle?: string;
  action?: ReactNode;
}) {
  return (
    <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        <h1 className="text-2xl font-semibold tracking-tight text-text">{title}</h1>
        {subtitle ? <p className="mt-1 text-sm text-body">{subtitle}</p> : null}
      </div>
      {action ? <div className="flex flex-wrap items-center gap-2 no-print">{action}</div> : null}
    </div>
  );
}

export function Card({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={`rounded-lg bg-surface p-4 shadow-card ${className}`}>{children}</div>
  );
}

export function SectionTitle({
  children,
  hint,
  action,
}: {
  children: ReactNode;
  hint?: string;
  action?: ReactNode;
}) {
  return (
    <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
      <h2 className="text-sm font-semibold text-text">{children}</h2>
      {hint ? <span className="text-xs text-muted">{hint}</span> : null}
      {action}
    </div>
  );
}

/** بطاقة مؤشر: التسمية بخط أحادي صغير، والرقم كبير ومصطف عمودياً */
export function StatCard({
  label,
  value,
  suffix = "",
  hint,
  tone = "muted",
  href,
}: {
  label: string;
  value: string;
  suffix?: string;
  hint?: string;
  tone?: Tone;
  href?: string;
}) {
  const body = (
    <>
      <p className="font-mono text-[11px] uppercase tracking-wide text-muted">{label}</p>
      <p
        className="tabular mt-1.5 text-3xl font-semibold tracking-tight"
        style={{ color: tone === "muted" ? "var(--ink)" : toneVar(tone) }}
      >
        {value}
        <span className="text-base font-normal text-muted">{suffix}</span>
      </p>
      {hint ? <p className="mt-1 text-xs text-muted">{hint}</p> : null}
    </>
  );

  if (href) {
    return (
      <Link
        href={href}
        className="block rounded-lg bg-surface p-4 shadow-card transition hover:shadow-float"
      >
        {body}
      </Link>
    );
  }
  return <Card>{body}</Card>;
}

export function Badge({
  label,
  tone = "muted",
  title,
}: {
  label: string;
  tone?: Tone;
  title?: string;
}) {
  return (
    <span
      title={title}
      className={`inline-flex items-center whitespace-nowrap rounded-full border px-2 py-0.5 text-xs font-medium ${toneClasses(tone)}`}
    >
      {label}
    </span>
  );
}

export function Button({
  children,
  variant = "primary",
  type = "button",
  size = "md",
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "ghost" | "danger" | "quiet";
  size?: "sm" | "md";
}) {
  const styles =
    variant === "primary"
      ? "bg-brand text-white hover:opacity-90 active:translate-y-px"
      : variant === "danger"
        ? "bg-bad text-white hover:opacity-90 active:translate-y-px"
        : variant === "quiet"
          ? "text-body hover:bg-inset hover:text-text"
          : "border border-border bg-surface text-text hover:bg-inset active:translate-y-px";

  const dims = size === "sm" ? "h-8 px-2.5 text-xs" : "h-9 px-3 text-sm";

  return (
    <button
      type={type}
      {...rest}
      className={`inline-flex items-center justify-center gap-1.5 rounded-md font-medium transition disabled:cursor-not-allowed disabled:opacity-50 ${dims} ${styles}`}
    >
      {children}
    </button>
  );
}

export function LinkButton({
  href,
  children,
  variant = "ghost",
}: {
  href: string;
  children: ReactNode;
  variant?: "primary" | "ghost";
}) {
  const styles =
    variant === "primary"
      ? "bg-brand text-white hover:opacity-90"
      : "border border-border bg-surface text-text hover:bg-inset";
  return (
    <Link
      href={href}
      className={`inline-flex h-9 items-center justify-center rounded-md px-3 text-sm font-medium transition ${styles}`}
    >
      {children}
    </Link>
  );
}

/** حقل نموذج: التسمية مرتبطة بالمدخل دائماً — أساس إمكانية الوصول */
export function Field({
  id,
  label,
  error,
  help,
  children,
  className = "",
}: {
  id: string;
  label: string;
  error?: string;
  help?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={`flex flex-col gap-1.5 ${className}`}>
      <label htmlFor={id} className="text-sm font-medium text-text">
        {label}
      </label>
      {children}
      {help && !error ? <p className="text-xs text-muted">{help}</p> : null}
      {error ? (
        <p className="text-xs font-medium text-bad" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}

export const inputClass =
  "h-9 w-full rounded-md border border-border bg-surface px-3 text-sm text-text placeholder:text-muted";
export const areaClass =
  "w-full rounded-md border border-border bg-surface px-3 py-2 text-sm text-text placeholder:text-muted";
export const selectClass =
  "h-9 w-full rounded-md border border-border bg-surface px-2 text-sm text-text";

/** الحالة الفارغة — أكثر ما يُنسى، وأول ما يلاحظه المستخدم */
export function EmptyState({
  title,
  hint,
  action,
}: {
  title: string;
  hint?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-border bg-inset px-6 py-12 text-center">
      <p className="font-medium text-text">{title}</p>
      {hint ? <p className="max-w-sm text-sm text-body">{hint}</p> : null}
      {action}
    </div>
  );
}

export function Notice({
  tone = "info",
  children,
  title,
}: {
  tone?: Tone;
  children: ReactNode;
  title?: string;
}) {
  return (
    <div className={`rounded-md border px-3 py-2 text-sm ${toneClasses(tone)}`}>
      {title ? <p className="mb-0.5 font-semibold">{title}</p> : null}
      {children}
    </div>
  );
}

/** هيكل تحميل — يأخذ شكل المحتوى القادم بدل دوّارة عامة */
export function Skeleton({ className = "h-4 w-full" }: { className?: string }) {
  return <div className={`animate-pulse rounded-md bg-inset ${className}`} />;
}

/**
 * شريط نسبة: يُستخدم لاستهلاك SLA وللحمل مقابل الطاقة.
 * ما بعد 100% يُرسم بلون التجاوز ويُقص بصرياً — الرقم يبقى في النص.
 */
export function Meter({
  percent,
  tone = "info",
  label,
  size = "md",
}: {
  percent: number;
  tone?: Tone;
  label?: string;
  size?: "sm" | "md";
}) {
  const clamped = Math.max(0, Math.min(100, percent));
  const over = percent > 100;
  return (
    <div className="w-full">
      <div
        className={`w-full overflow-hidden rounded-full bg-inset ${size === "sm" ? "h-1.5" : "h-2"}`}
        role="progressbar"
        aria-valuenow={Math.round(percent)}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={label ?? "نسبة"}
      >
        <div
          className="h-full rounded-full transition-all"
          style={{
            width: `${clamped}%`,
            background: over ? toneVar("bad") : toneVar(tone),
          }}
        />
      </div>
      {label ? <p className="mt-1 text-[11px] text-muted">{label}</p> : null}
    </div>
  );
}

/** درجة ثقة الاقتراح — تُعرض دائماً بجانب أي مخرَج آلي */
export function Confidence({ value }: { value: number }) {
  const pct = Math.round(Math.max(0, Math.min(1, value)) * 100);
  const tone: Tone = pct >= 75 ? "good" : pct >= 50 ? "warn" : "bad";
  return (
    <span className="inline-flex items-center gap-1.5" title="درجة ثقة الاقتراح">
      <span className="font-mono text-[11px] text-muted">ثقة</span>
      <span className="h-1.5 w-16 overflow-hidden rounded-full bg-inset">
        <span
          className="block h-full rounded-full"
          style={{ width: `${pct}%`, background: toneVar(tone) }}
        />
      </span>
      <span className="tabular text-xs font-medium text-body">{pct}%</span>
    </span>
  );
}

export const TH =
  "px-3 py-2 text-start font-mono text-[11px] font-normal uppercase tracking-wide text-muted whitespace-nowrap";
export const TD = "px-3 py-2 align-top text-body";

/** غلاف جدول: تمرير أفقي على الشاشات الصغيرة بدل ضغط الأعمدة */
export function TableShell({
  children,
  caption,
  minWidth = 900,
}: {
  children: ReactNode;
  caption: string;
  minWidth?: number;
}) {
  return (
    <div className="thin-scroll overflow-x-auto rounded-lg bg-surface shadow-card">
      <table className="w-full text-sm" style={{ minWidth }}>
        <caption className="sr-only">{caption}</caption>
        {children}
      </table>
    </div>
  );
}
