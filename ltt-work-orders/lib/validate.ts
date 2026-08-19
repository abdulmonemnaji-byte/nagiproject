// ============================================================================
// التحقق من المدخلات — يعمل في الخادم دائماً
// ----------------------------------------------------------------------------
// قاعدة: عناصر التحكم في الواجهة اقتراح، والخادم هو القاعدة.
// كل قيمة قادمة من المتصفح تمر من هنا قبل أن تُحفظ أو تُستخدم في استعلام.
//
// القواعد ليست مكتوبة يدوياً: تُشتق من app.spec.ts ومن البيانات المرجعية،
// فتعديل حقل في المواصفة يعدّل التحقق تلقائياً. ولا توجد قائمة قيم مسموحة
// في مكانين — النموذج والخادم يقرآن fieldOptions نفسها.
// ============================================================================

import { spec } from "@/app.spec";
import type { FieldSpec } from "@/lib/spec";
import { fieldOptions, station, team, technician } from "@/lib/reference";
import { SLA_FILTERS } from "@/lib/sla";

const MAX_TEXT = 2000;
const MAX_SEARCH = 64;

/** يزيل محارف التحكم غير المرئية القادمة من لصق نص خارجي */
export function stripControlChars(input: string): string {
  let out = "";
  for (const ch of input) {
    const code = ch.codePointAt(0) ?? 0;
    if (code >= 32 && code !== 127) out += ch;
  }
  return out;
}

export type ValidationResult<T> =
  | { ok: true; value: T }
  | { ok: false; errors: Record<string, string> };

function validateField(
  field: FieldSpec,
  raw: unknown,
  errors: Record<string, string>,
): unknown {
  const missing = raw === undefined || raw === null || raw === "";

  if (missing) {
    if (field.required) errors[field.name] = `${field.label} مطلوب.`;
    return undefined;
  }

  switch (field.type) {
    case "enum": {
      const value = stripControlChars(String(raw)).trim();
      const allowed = fieldOptions(field.name).map((o) => o.value);
      if (!allowed.includes(value)) {
        errors[field.name] = `${field.label}: قيمة غير مسموحة.`;
        return undefined;
      }
      return value;
    }
    case "number": {
      const n = Number(raw);
      if (!Number.isFinite(n)) {
        errors[field.name] = `${field.label} يجب أن يكون رقماً.`;
        return undefined;
      }
      if (field.min !== undefined && n < field.min) {
        errors[field.name] = `${field.label} لا يقل عن ${field.min}.`;
        return undefined;
      }
      if (field.max !== undefined && n > field.max) {
        errors[field.name] = `${field.label} لا يزيد عن ${field.max}.`;
        return undefined;
      }
      return n;
    }
    case "boolean":
      return raw === true || raw === "true" || raw === "on";
    case "date": {
      const value = stripControlChars(String(raw)).trim().slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
        errors[field.name] = `${field.label}: التاريخ بصيغة YYYY-MM-DD.`;
        return undefined;
      }
      return value;
    }
    default: {
      const limit = Math.min(field.maxLength ?? MAX_TEXT, MAX_TEXT);
      const value = stripControlChars(String(raw)).trim();
      if (value.length > limit) {
        errors[field.name] = `${field.label} أطول من ${limit} حرفاً.`;
        return undefined;
      }
      return value;
    }
  }
}

/**
 * يتحقق من جسم طلب إنشاء أو تعديل أمر عمل.
 *
 * partial = true  => تعديل جزئي: الحقول الغائبة تُترك كما هي.
 * allowSystem     => يسمح بحقول سير العمل (الملاحظات، سبب التأخير، الفني).
 *                    الصلاحيات نفسها تُفحص في مسار الـ API لا هنا.
 *
 * الحقول المشتقة (region) تُحسب هنا ولا تُقبل من المتصفح إطلاقاً.
 */
export function validateOrderInput(
  body: unknown,
  options: { partial?: boolean; allowSystem?: boolean } = {},
): ValidationResult<Record<string, unknown>> {
  const errors: Record<string, string> = {};

  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return { ok: false, errors: { body: "جسم الطلب يجب أن يكون كائن JSON." } };
  }
  const input = body as Record<string, unknown>;
  const value: Record<string, unknown> = {};

  for (const field of spec.fields) {
    if (field.derived) continue; // يحسبه الخادم
    if (field.system && !options.allowSystem) continue;

    const raw = input[field.name];
    if (options.partial && raw === undefined) continue;

    const parsed = validateField(field, raw, errors);
    if (parsed !== undefined) value[field.name] = parsed;
  }

  // الأولوية: من قائمة المواصفة فقط
  const rawPriority = input.priority;
  if (rawPriority !== undefined) {
    const allowed = spec.priority.values.map((p) => p.value);
    if (!allowed.includes(String(rawPriority))) {
      errors.priority = `أولوية غير صالحة. المسموح: ${allowed.join(", ")}.`;
    } else {
      value.priority = String(rawPriority);
    }
  } else if (!options.partial) {
    value.priority = spec.priority.initial;
  }

  // الحالة: القيم غير المشتقة فقط، ولا يجوز ضبطها مباشرة عند الإنشاء
  const rawStatus = input.status;
  if (rawStatus !== undefined) {
    const allowed = spec.status.values.filter((s) => !s.derived).map((s) => s.value);
    if (!allowed.includes(String(rawStatus))) {
      errors.status = "حالة غير صالحة.";
    } else {
      value.status = String(rawStatus);
    }
  } else if (!options.partial) {
    value.status = spec.status.initial;
  }

  // المنطقة مشتقة من المحطة — مصدر واحد للحقيقة، ولا ثقة بما يرسله المتصفح
  const stationCode = value.station_code;
  if (typeof stationCode === "string") {
    const found = station(stationCode);
    if (!found) {
      errors.station_code = "المحطة غير معروفة.";
    } else {
      value.region = found.region;
    }
  }

  // الفني يجب أن يكون فعلاً من الفريق المكلف
  if (typeof value.technician_code === "string" && value.technician_code !== "") {
    const tech = technician(value.technician_code);
    const teamCode = typeof value.team_code === "string" ? value.team_code : null;
    if (!tech) {
      errors.technician_code = "الفني غير معروف.";
    } else if (teamCode && tech.team_code !== teamCode) {
      errors.technician_code = "الفني ليس عضواً في الفريق المكلف.";
    }
  }

  if (typeof value.team_code === "string" && value.team_code !== "" && !team(value.team_code)) {
    errors.team_code = "الفريق غير معروف.";
  }

  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, value };
}

// ---------------------------------------------------------------------------
// معاملات قائمة أوامر العمل
// ---------------------------------------------------------------------------

export interface ListQuery {
  search: string;
  /** فلاتر الحقول المعرّفة في المواصفة */
  filters: Record<string, string>;
  status: string | null;
  priority: string | null;
  /** حالة SLA: ok | warning | critical | breached */
  sla: string | null;
  /** yes = موزّع، no = بانتظار التوزيع */
  assigned: string | null;
  /** المدى الزمني بالأيام إلى الوراء من الآن */
  days: number | null;
  sort: string;
  dir: "asc" | "desc";
  page: number;
  pageSize: number;
}

/**
 * يحوّل query string غير موثوق إلى كائن بقيم ضمن نطاقات معروفة.
 * الفرز مقيّد بقائمة بيضاء: اسم عمود عشوائي من المتصفح لا يصل إلى المخزن.
 */
export function parseListQuery(sp: URLSearchParams): ListQuery {
  const get = (k: string) => (sp.get(k) ?? "").trim();

  const filters: Record<string, string> = {};
  for (const field of spec.fields) {
    if (field.type !== "enum" || !field.filter) continue;
    const raw = get(field.name);
    if (!raw) continue;
    const allowed = fieldOptions(field.name).map((o) => o.value);
    if (allowed.includes(raw)) filters[field.name] = raw;
  }

  const statusRaw = get("status");
  const statusAllowed = spec.status.values.map((s) => s.value);

  const priorityRaw = get("priority");
  const priorityAllowed = spec.priority.values.map((p) => p.value);

  const slaRaw = get("sla");
  const slaAllowed = SLA_FILTERS.map((s) => s.value);

  const assignedRaw = get("assigned");

  const sortable = [
    "created_at",
    "updated_at",
    "id",
    "priority",
    "status",
    "sla",
    ...spec.fields.map((f) => f.name),
  ];
  const sortRaw = get("sort");

  const page = Number.parseInt(get("page"), 10);
  const pageSize = Number.parseInt(get("pageSize"), 10);
  const days = Number.parseInt(get("days"), 10);

  return {
    search: stripControlChars(get("search")).slice(0, MAX_SEARCH),
    filters,
    status: statusAllowed.includes(statusRaw) ? statusRaw : null,
    priority: priorityAllowed.includes(priorityRaw) ? priorityRaw : null,
    sla: slaAllowed.includes(slaRaw) ? slaRaw : null,
    assigned: assignedRaw === "yes" || assignedRaw === "no" ? assignedRaw : null,
    days: Number.isFinite(days) && days > 0 ? Math.min(days, 365) : null,
    sort: sortable.includes(sortRaw) ? sortRaw : "created_at",
    dir: get("dir") === "asc" ? "asc" : "desc",
    page: Number.isFinite(page) && page > 0 ? Math.min(page, 1000) : 1,
    pageSize: Number.isFinite(pageSize) && pageSize > 0 ? Math.min(pageSize, 200) : 25,
  };
}

/** تحقق من نص حر قصير (سبب إعادة التوزيع، ملاحظة انتقال حالة) */
export function cleanReason(raw: unknown, max = 200): string {
  return stripControlChars(String(raw ?? ""))
    .trim()
    .slice(0, max);
}

/** تنظيف معرّف قادم من المسار */
export function cleanId(raw: string): string {
  return stripControlChars(decodeURIComponent(raw)).trim().slice(0, 40);
}
