// ============================================================================
// GET /api/export — تصدير التقارير
// ----------------------------------------------------------------------------
// ?entity=orders|teams|stations|audit  &  نفس فلاتر قائمة الأوامر
//
// الصيغة CSV بعلامة BOM حتى يفتحها Excel بالعربية صحيحة من النقرة الأولى
// (بلا BOM يقرأ Excel العربية كرموز). Excel يقرأ CSV مباشرة، وملف PDF
// يُنتَج من زر الطباعة في الصفحة — كلاهما بلا أي حزمة إضافية.
//
// التصدير يمر بنفس بوابات القائمة: صلاحية export_data، ثم نطاق الجلسة،
// ثم نفس الفلاتر. لا يوجد باب خلفي يصدّر أكثر مما تُظهره الشاشة.
// ============================================================================

import { type NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { spec } from "@/app.spec";
import { can } from "@/lib/rbac";
import { getSession } from "@/lib/session";
import { applyQuery, scopeRows } from "@/lib/query";
import { listAudit, listOrders } from "@/lib/store";
import { parseListQuery } from "@/lib/validate";
import { slaStatus, SLA_STATE_LABEL } from "@/lib/sla";
import { orderType, priorityValue, statusValue } from "@/lib/spec";
import { optionLabel, regionName, station } from "@/lib/reference";
import { stationStats, teamLoads } from "@/lib/ops";

export const dynamic = "force-dynamic";

/** تهريب حقل CSV: أي فاصلة أو سطر جديد أو علامة تنصيص يفرض التغليف */
function cell(value: unknown): string {
  const text = value === null || value === undefined ? "" : String(value);
  if (/[",\n\r]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

function toCsv(headers: string[], rows: unknown[][]): string {
  const lines = [headers.map(cell).join(","), ...rows.map((r) => r.map(cell).join(","))];
  // BOM أولاً — بدونه يفتح Excel الملف بترميز خاطئ فتظهر العربية رموزاً.
  // نبنيه من رمزه العددي لا كمحرف غير مرئي في الشيفرة: المحرف الخفي يضيع مع
  // أي أداة تُنظّف الملف، والخطأ الناتج يظهر لاحقاً على جهاز مستخدم آخر.
  const BOM = String.fromCharCode(0xfeff);
  return `${BOM}${lines.join("\r\n")}\r\n`;
}

function csvResponse(filename: string, body: string) {
  return new NextResponse(body, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
    },
  });
}

export async function GET(request: NextRequest) {
  const session = await getSession();
  if (!can(session.role, "export_data")) {
    return NextResponse.json(
      { error: "forbidden", message: "دورك الحالي لا يسمح بتصدير البيانات." },
      { status: 403 },
    );
  }

  const nowMs = Date.now();
  const entity = (request.nextUrl.searchParams.get("entity") ?? "orders").trim();
  const stamp = new Date(nowMs).toISOString().slice(0, 16).replace(/[:T]/g, "-");
  const rows = scopeRows(await listOrders(), session);

  if (entity === "teams") {
    const loads = teamLoads(rows, nowMs);
    const csv = toCsv(
      ["كود الفريق", "الفريق", "المنطقة", "التخصص", "الحالة", "الأعضاء", "الطاقة", "مفتوح", "الاستغلال %", "منجَز", "متجاوز", "قريب من SLA", "متوسط الاستجابة (د)", "نسبة الإغلاق %", "سجل الأداء %"],
      loads.map((l) => [
        l.code,
        l.name,
        l.regionLabel,
        l.specialty,
        l.statusLabel,
        l.members,
        l.capacity,
        l.open,
        l.utilization,
        l.completed,
        l.breached,
        l.atRisk,
        l.avgResponse,
        l.closeRate,
        l.performance,
      ]),
    );
    return csvResponse(`ltt-teams-${stamp}.csv`, csv);
  }

  if (entity === "stations") {
    const stats = stationStats(rows, nowMs);
    const csv = toCsv(
      ["كود المحطة", "المحطة", "المنطقة", "النوع", "الحالة", "إجمالي الأوامر", "مفتوح", "متجاوز", "أعطال متكررة", "آخر أمر"],
      stats.map((s) => [
        s.code,
        s.name,
        s.regionLabel,
        s.type,
        s.status,
        s.total,
        s.open,
        s.breached,
        s.repeated ? "نعم" : "لا",
        s.lastOrderAt ?? "",
      ]),
    );
    return csvResponse(`ltt-stations-${stamp}.csv`, csv);
  }

  if (entity === "audit") {
    if (!can(session.role, "view_audit")) {
      return NextResponse.json(
        { error: "forbidden", message: "سجل التدقيق غير متاح لدورك." },
        { status: 403 },
      );
    }
    const audit = await listAudit();
    const csv = toCsv(
      ["المعرّف", "التاريخ", "الدور", "العملية", "الكيان", "معرّف الكيان", "الوصف"],
      audit.map((a) => [a.id, a.at, a.actor_role, a.action, a.entity, a.entity_id, a.summary]),
    );
    return csvResponse(`ltt-audit-${stamp}.csv`, csv);
  }

  // الافتراضي: أوامر العمل بنفس فلاتر الشاشة
  const query = parseListQuery(request.nextUrl.searchParams);
  // التصدير يتجاهل التقسيم على صفحات: المطلوب كل المطابق لا صفحة واحدة
  const result = applyQuery(rows, { ...query, page: 1, pageSize: 100000 }, nowMs);

  const csv = toCsv(
    [
      "رقم أمر العمل",
      "تاريخ الإنشاء",
      "مصدر الطلب",
      "نوع الأمر",
      "المحطة",
      "كود المحطة",
      "المنطقة",
      "الموقع",
      "نوع المعدة",
      "الأولوية",
      "الحالة",
      "الفريق",
      "الفني",
      "حالة SLA",
      "المستهلك %",
      "المتبقي (د)",
      "وقت التوزيع",
      "وقت الاستلام",
      "وقت البدء",
      "وقت الإنجاز",
      "وقت الإغلاق",
      "إعادة التوزيع",
      "سبب التأخير",
      "مصعَّد",
      "وصف المشكلة",
      "ملاحظات التنفيذ",
      "ملاحظات المشرف",
    ],
    result.rows.map((row) => {
      const sla = slaStatus(row, nowMs);
      return [
        row.id,
        row.created_at,
        row.source,
        orderType(spec, String(row.type))?.label ?? row.type,
        station(String(row.station_code))?.name ?? "",
        row.station_code,
        regionName(String(row.region)),
        row.site,
        row.equipment_type,
        priorityValue(spec, String(row.priority)).label,
        statusValue(spec, String(row.status)).label,
        optionLabel("team_code", row.team_code),
        optionLabel("technician_code", row.technician_code),
        SLA_STATE_LABEL[sla.state],
        sla.percent,
        sla.remaining,
        row.dispatched_at ?? "",
        row.acknowledged_at ?? "",
        row.started_at ?? "",
        row.completed_at ?? "",
        row.closed_at ?? "",
        row.reassign_count,
        row.delay_reason,
        row.escalated ? "نعم" : "لا",
        row.description,
        row.notes,
        row.supervisor_notes,
      ];
    }),
  );

  return csvResponse(`ltt-work-orders-${stamp}.csv`, csv);
}
