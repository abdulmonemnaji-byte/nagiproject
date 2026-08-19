// ============================================================================
// POST /api/dispatch — توزيع أمر عمل أو إعادة توزيعه
// ----------------------------------------------------------------------------
// مسار منفصل عن PATCH لأن التوزيع ليس تعديل حقل: له صلاحية خاصة، وسبب
// مطلوب عند إعادة التوزيع، وسجل إسناد خاص به، وإشعار للفريق الجديد.
//
// هذا هو المسار الذي يستدعيه السحب والإفلات في مركز التوزيع، وهو أيضاً
// المسار الوحيد الذي يمكن أن يعتمد اقتراح الذكاء الاصطناعي — وحتى حينها
// يجب أن يصل from_ai_suggestion من نقرة مستخدم صريحة.
// ============================================================================

import { NextResponse, type NextRequest } from "next/server";
import { getSession } from "@/lib/session";
import { canSeeOrder } from "@/lib/rbac";
import { getOrder } from "@/lib/store";
import { cleanId, cleanReason } from "@/lib/validate";
import { dispatchOrder } from "@/lib/workflow";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const session = await getSession();

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "invalid_json", message: "جسم الطلب ليس JSON صالحاً." },
      { status: 400 },
    );
  }

  const input = (body ?? {}) as Record<string, unknown>;
  const orderId = cleanId(String(input.order_id ?? ""));
  const order = await getOrder(orderId);

  if (!order) {
    return NextResponse.json(
      { error: "not_found", message: "أمر العمل غير موجود." },
      { status: 404 },
    );
  }
  if (!canSeeOrder(session, order)) {
    return NextResponse.json(
      { error: "forbidden", message: "هذا الأمر خارج نطاق دورك." },
      { status: 403 },
    );
  }

  const result = await dispatchOrder({
    order,
    teamCode: cleanReason(input.team_code, 20),
    technicianCode: cleanReason(input.technician_code, 20),
    reason: cleanReason(input.reason, 200),
    session,
    fromAiSuggestion: input.from_ai_suggestion === true,
    override: input.override === true,
  });

  if (!result.ok) {
    return NextResponse.json(
      { ok: false, error: result.error, message: result.message },
      { status: result.status },
    );
  }

  return NextResponse.json({ ok: true, message: result.message, order: result.order });
}
