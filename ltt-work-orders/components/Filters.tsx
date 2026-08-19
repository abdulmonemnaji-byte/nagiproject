"use client";

// ============================================================================
// الفلاتر المتقدمة
// ----------------------------------------------------------------------------
// حالة الفلاتر تعيش في عنوان الصفحة (query string) لا في ذاكرة المكوّن.
// السبب عملي: الشاشة المفلترة تصبح رابطاً يمكن إرساله لزميل، وزر الرجوع
// يعمل، والخادم يقرأ نفس القيم دون أي مزامنة إضافية، والتصدير يستخدم نفس
// المعاملات فيصدّر ما تراه بالضبط.
//
// الحقول تأتي من app.spec.ts، وقيمها من نفس دالة fieldOptions التي يستخدمها
// التحقق الخادمي — فلا يمكن أن يعرض الفلتر قيمة يرفضها الخادم.
// ============================================================================

import { useRouter, useSearchParams } from "next/navigation";
import { spec } from "@/app.spec";
import { filterFields } from "@/lib/spec";
import { fieldOptions } from "@/lib/reference";
import { SLA_FILTERS } from "@/lib/sla";
import { Button, selectClass } from "@/components/ui";

const RANGES = [
  { value: "", label: "كل الفترات" },
  { value: "1", label: "آخر 24 ساعة" },
  { value: "3", label: "آخر 3 أيام" },
  { value: "7", label: "آخر أسبوع" },
  { value: "30", label: "آخر 30 يوماً" },
];

export default function Filters({
  total,
  canExport,
}: {
  total: number;
  /** صلاحية التصدير تأتي من الخادم: لا نعرض زراً يعلم الخادم أنه سيرفضه */
  canExport: boolean;
}) {
  const router = useRouter();
  const params = useSearchParams();
  const fields = filterFields(spec);

  function setParam(key: string, value: string) {
    const next = new URLSearchParams(params.toString());
    if (value) next.set(key, value);
    else next.delete(key);
    next.delete("page"); // أي تغيير في الفلتر يعيدنا إلى الصفحة الأولى
    router.push(`?${next.toString()}`);
  }

  const activeKeys = [...params.keys()].filter((k) => k !== "page" && k !== "pageSize");
  const hasFilters = activeKeys.length > 0;
  const exportHref = `/api/export?${params.toString()}`;

  return (
    <div className="mb-4 rounded-lg bg-surface p-3 shadow-card no-print">
      <div className="flex flex-wrap items-end gap-2">
        <div className="flex flex-col gap-1">
          <label htmlFor="filter-search" className="text-[11px] text-muted">
            بحث
          </label>
          <input
            id="filter-search"
            type="search"
            defaultValue={params.get("search") ?? ""}
            placeholder="رقم الأمر · المحطة · الفريق"
            className="h-9 w-52 rounded-md border border-border bg-surface px-2 text-sm text-text placeholder:text-muted"
            onKeyDown={(event) => {
              if (event.key === "Enter") setParam("search", event.currentTarget.value.trim());
            }}
          />
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor="filter-days" className="text-[11px] text-muted">
            الفترة الزمنية
          </label>
          <select
            id="filter-days"
            className={`${selectClass} w-36`}
            value={params.get("days") ?? ""}
            onChange={(event) => setParam("days", event.target.value)}
          >
            {RANGES.map((range) => (
              <option key={range.value} value={range.value}>
                {range.label}
              </option>
            ))}
          </select>
        </div>

        {fields.map((field) => (
          <div key={field.name} className="flex flex-col gap-1">
            <label htmlFor={`filter-${field.name}`} className="text-[11px] text-muted">
              {field.label}
            </label>
            <select
              id={`filter-${field.name}`}
              className={`${selectClass} w-40`}
              value={params.get(field.name) ?? ""}
              onChange={(event) => setParam(field.name, event.target.value)}
            >
              <option value="">الكل</option>
              {fieldOptions(field.name).map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>
        ))}

        <div className="flex flex-col gap-1">
          <label htmlFor="filter-priority" className="text-[11px] text-muted">
            {spec.priority.label}
          </label>
          <select
            id="filter-priority"
            className={`${selectClass} w-32`}
            value={params.get("priority") ?? ""}
            onChange={(event) => setParam("priority", event.target.value)}
          >
            <option value="">الكل</option>
            {spec.priority.values.map((p) => (
              <option key={p.value} value={p.value}>
                {p.label}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor="filter-status" className="text-[11px] text-muted">
            {spec.status.label}
          </label>
          <select
            id="filter-status"
            className={`${selectClass} w-40`}
            value={params.get("status") ?? ""}
            onChange={(event) => setParam("status", event.target.value)}
          >
            <option value="">الكل</option>
            {spec.status.values
              .filter((s) => !s.derived)
              .map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
          </select>
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor="filter-sla" className="text-[11px] text-muted">
            حالة SLA
          </label>
          <select
            id="filter-sla"
            className={`${selectClass} w-36`}
            value={params.get("sla") ?? ""}
            onChange={(event) => setParam("sla", event.target.value)}
          >
            <option value="">الكل</option>
            {SLA_FILTERS.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor="filter-assigned" className="text-[11px] text-muted">
            التوزيع
          </label>
          <select
            id="filter-assigned"
            className={`${selectClass} w-32`}
            value={params.get("assigned") ?? ""}
            onChange={(event) => setParam("assigned", event.target.value)}
          >
            <option value="">الكل</option>
            {/* «بلا فريق» لا «بانتظار التوزيع»: الأوامر الملغاة أيضاً بلا فريق */}
            <option value="no">بلا فريق مكلّف</option>
            <option value="yes">موزّعة على فريق</option>
          </select>
        </div>

        <div className="flex items-center gap-2">
          {hasFilters ? (
            <Button variant="ghost" onClick={() => router.push("?")}>
              مسح الفلاتر ({activeKeys.length})
            </Button>
          ) : null}
          {canExport ? (
            <a
              href={exportHref}
              className="inline-flex h-9 items-center rounded-md border border-border bg-surface px-3 text-sm font-medium text-text hover:bg-inset"
              title="يصدّر ما تراه الآن بنفس الفلاتر — CSV بترميز يفتحه Excel بالعربية"
            >
              تصدير CSV ({total})
            </a>
          ) : null}
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex h-9 items-center rounded-md border border-border bg-surface px-3 text-sm font-medium text-text hover:bg-inset"
            title="اطبع الصفحة أو احفظها PDF من نافذة الطباعة"
          >
            طباعة / PDF
          </button>
        </div>
      </div>
    </div>
  );
}
