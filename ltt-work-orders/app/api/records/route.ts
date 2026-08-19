// ============================================================================
// GET  /api/records   قائمة أوامر العمل: بحث، فلترة، فرز، تقسيم صفحات
// POST /api/records   إنشاء أمر عمل جديد بعد تحقق خادمي كامل
// ----------------------------------------------------------------------------
// كل طلب يمر بثلاث بوابات بالترتيب: الصلاحية، ثم النطاق (من يرى ماذا)،
// ثم التحقق من القيم. تخطّي أي واحدة منها يجعل الاثنتين الأخريين بلا معنى.
// ============================================================================

import { NextResponse, type NextRequest } from "next/server";
import { can } from "@/lib/rbac";
import { getSession } from "@/lib/session";
import { applyQuery, scopeRows } from "@/lib/query";
import { createOrder, listOrders, addAudit, addNotification, newId } from "@/lib/store";
import { parseListQuery, validateOrderInput } from "@/lib/validate";
import { slaStatus } from "@/lib/sla";
import { spec } from "@/app.spec";
import { priorityValue } from "@/lib/spec";

// نمنع التخزين المؤقت: لوحة عمليات يجب أن تعرض ما حدث الآن
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const session = await getSession();
    const query = parseListQuery(request.nextUrl.searchParams);
    const nowMs = Date.now();

    const all = scopeRows(await listOrders(), session);
    const result = applyQuery(all, query, nowMs);

    // نُرفق حالة SLA محسوبة — العميل لا يعيد حسابها فلا تختلف الأرقام
    const rows = result.rows.map((row) => ({ ...row, sla: slaStatus(row, nowMs) }));

    return NextResponse.json({ ...result, rows, role: session.role });
  } catch {
    // لا نُسرّب رسالة الخطأ الداخلية إلى المتصفح
    return NextResponse.json(
      { error: "list_failed", message: "تعذّر جلب أوامر العمل." },
      { status: 500 },
    );
  }
}

export async function POST(request: NextRequest) {
  const session = await getSession();
  if (!can(session.role, "create_order")) {
    return NextResponse.json(
      { error: "forbidden", message: "دورك الحالي لا يسمح بإنشاء أوامر عمل." },
      { status: 403 },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "invalid_json", message: "جسم الطلب ليس JSON صالحاً." },
      { status: 400 },
    );
  }

  const validated = validateOrderInput(body);
  if (!validated.ok) {
    // 400 مع أخطاء لكل حقل — الواجهة تعرضها بجانب الحقل مباشرة
    return NextResponse.json(
      {
        error: "validation_failed",
        message: "تحقق من الحقول المطلوبة.",
        errors: validated.errors,
      },
      { status: 400 },
    );
  }

  try {
    const created = await createOrder(validated.value);

    await addAudit({
      id: newId("A"),
      at: new Date().toISOString(),
      actor_role: session.role,
      action: "create",
      entity: "work_order",
      entity_id: created.id,
      summary: `إنشاء ${created.id} للمحطة ${created.station_code} بأولوية ${
        priorityValue(spec, String(created.priority)).label
      }`,
    });

    if (created.priority === "critical") {
      await addNotification({
        id: newId("N"),
        at: new Date().toISOString(),
        event: "أمر حرج",
        title: `أمر حرج جديد ${created.id}`,
        body: `المحطة ${created.station_code} — ${String(created.description).slice(0, 100)}`,
        tone: "bad",
        work_order_id: created.id,
        audience: ["dispatcher", "operations_manager", "admin"],
        read: false,
      });
    }

    return NextResponse.json(
      { ...created, sla: slaStatus(created, Date.now()) },
      { status: 201 },
    );
  } catch {
    return NextResponse.json(
      { error: "create_failed", message: "تعذّر حفظ أمر العمل." },
      { status: 500 },
    );
  }
}
