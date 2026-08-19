// ============================================================================
// البحث والفلترة والفرز والتقسيم على صفحات
// ----------------------------------------------------------------------------
// منطق واحد يستخدمه الـ API وصفحات الواجهة معاً. لو كُتب مرتين لاختلف الرقم
// بين الجدول والمؤشرات يوماً ما — وهذا نوع الخطأ الذي يستغرق ساعة لاكتشافه.
//
// فلتر حالة SLA لا يعتمد على حقل محفوظ: يُحسب لحظياً من محرك SLA، فيبقى
// صحيحاً دائماً بلا وظيفة خلفية تحدّث الأعمدة.
// ============================================================================

import type { WorkOrder } from "@/lib/spec";
import { slaStatus } from "@/lib/sla";
import { station, team, technician, regionName } from "@/lib/reference";
import type { ListQuery } from "@/lib/validate";
import { canSeeOrder, type Session } from "@/lib/rbac";

export interface QueryResult {
  rows: WorkOrder[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

/** النص القابل للبحث لكل أمر — يشمل أسماء المحطات والفرق لا الأكواد فقط */
function searchableText(row: WorkOrder): string {
  const st = station(String(row.station_code));
  const tm = team(String(row.team_code));
  const tc = technician(String(row.technician_code));
  return [
    row.id,
    row.description,
    row.site,
    row.equipment_type,
    row.station_code,
    st?.name,
    regionName(String(row.region)),
    row.team_code,
    tm?.name,
    row.technician_code,
    tc?.name,
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
}

/** يطبّق نطاق رؤية الجلسة — قبل أي فلتر آخر، وفي الخادم دائماً */
export function scopeRows(rows: WorkOrder[], session: Session): WorkOrder[] {
  return rows.filter((row) => canSeeOrder(session, row));
}

export function applyQuery(all: WorkOrder[], q: ListQuery, nowMs: number): QueryResult {
  let rows = all;

  if (q.search) {
    const needle = q.search.toLowerCase();
    rows = rows.filter((row) => searchableText(row).includes(needle));
  }

  for (const [field, value] of Object.entries(q.filters)) {
    rows = rows.filter((row) => String(row[field] ?? "") === value);
  }

  if (q.status) rows = rows.filter((row) => String(row.status) === q.status);
  if (q.priority) rows = rows.filter((row) => String(row.priority) === q.priority);

  if (q.assigned === "yes") rows = rows.filter((row) => !!row.team_code);
  if (q.assigned === "no") rows = rows.filter((row) => !row.team_code);

  if (q.sla) {
    rows = rows.filter((row) => {
      const state = slaStatus(row, nowMs).state;
      // «متجاوز» يشمل الأوامر المنتهية التي تجاوزت زمنها أيضاً
      return state === q.sla;
    });
  }

  if (q.days) {
    const from = nowMs - q.days * 86400000;
    rows = rows.filter((row) => Date.parse(String(row.created_at)) >= from);
  }

  const factor = q.dir === "asc" ? 1 : -1;
  rows = [...rows].sort((a, b) => {
    if (q.sort === "sla") {
      // الأقرب إلى تجاوز المهلة أولاً
      return (slaStatus(a, nowMs).remaining - slaStatus(b, nowMs).remaining) * factor;
    }
    const av = a[q.sort];
    const bv = b[q.sort];
    if (typeof av === "number" && typeof bv === "number") return (av - bv) * factor;
    return String(av ?? "").localeCompare(String(bv ?? "")) * factor;
  });

  const total = rows.length;
  const totalPages = Math.max(1, Math.ceil(total / q.pageSize));
  const page = Math.min(q.page, totalPages);
  const start = (page - 1) * q.pageSize;

  return {
    rows: rows.slice(start, start + q.pageSize),
    total,
    page,
    pageSize: q.pageSize,
    totalPages,
  };
}
