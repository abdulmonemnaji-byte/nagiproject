// ============================================================================
// GET /api/live — نبض المراقبة اللحظية
// ----------------------------------------------------------------------------
// شاشة المراقبة تستدعي هذا المسار كل 20 ثانية. يعيد:
//   • لقطة رقمية (مفتوح، بانتظار توزيع، متجاوز، قريب من التجاوز)
//   • التنبيهات مرتّبة بالإلحاح
//   • آخر تحديثات الحالة
//
// وينفّذ التصعيد التلقائي لكل أمر تجاوز SLA. قرار معماري صريح: لا مُجدوِل
// خلفي في هذا الإصدار (Vercel لا يشغّل عملية دائمة على الخطة المجانية)،
// فنبضة الشاشة هي ما يحرّك المحرك. البديل الإنتاجي: Cron Job — مذكور في
// PROJECT.md تحت «ما لم يُنفَّذ بعد».
// ============================================================================

import { NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { scopeRows } from "@/lib/query";
import { listHistory, listOrders } from "@/lib/store";
import { alerts, liveSnapshot } from "@/lib/ops";
import { autoEscalate } from "@/lib/workflow";
import { can } from "@/lib/rbac";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const session = await getSession();
    const nowMs = Date.now();
    let rows = scopeRows(await listOrders(), session);

    // التصعيد التلقائي يعمل لمن يملك رؤية كاملة فقط — لا نريد أن يشغّله فني
    let escalated: string[] = [];
    if (can(session.role, "view_all_orders")) {
      const result = await autoEscalate(rows, nowMs);
      escalated = result.escalated;
      if (escalated.length > 0) rows = scopeRows(await listOrders(), session);
    }

    const history = await listHistory();

    return NextResponse.json({
      snapshot: liveSnapshot(rows, nowMs),
      alerts: alerts(rows, nowMs).slice(0, 25),
      escalated,
      recent_changes: history
        .slice(-15)
        .reverse()
        .map((h) => ({
          work_order_id: h.work_order_id,
          to_status: h.to_status,
          at: h.at,
          actor_role: h.actor_role,
          note: h.note,
        })),
    });
  } catch {
    return NextResponse.json(
      { error: "live_failed", message: "تعذّر تحديث المراقبة اللحظية." },
      { status: 500 },
    );
  }
}
