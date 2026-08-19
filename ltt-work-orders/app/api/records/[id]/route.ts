// ============================================================================
// GET   /api/records/[id]   أمر عمل واحد + مساره الزمني وإسناداته
// PATCH /api/records/[id]   إجراء واحد على الأمر، يُحدَّد بحقل action
// ----------------------------------------------------------------------------
// لماذا action واحد بدل مسارات كثيرة؟ لأن كل إجراء هنا ينتهي بنفس الشيء:
// تعديل الأمر + سطر Timeline + سطر Audit. توحيد المدخل يمنع نسيان الأثر
// في مسار جديد يُضاف بعد شهر.
//
// params تصل كوعد (Promise) في هذه النسخة من Next.js — لذلك await.
// ============================================================================

import { NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { canSeeOrder } from "@/lib/rbac";
import { getOrder, listAssignments, listHistory } from "@/lib/store";
import { cleanId, cleanReason } from "@/lib/validate";
import { slaStatus } from "@/lib/sla";
import {
  addOrderAttachment,
  addOrderNote,
  assignTechnician,
  availableActions,
  escalateOrder,
  recordAiDecision,
  transitionOrder,
} from "@/lib/workflow";

export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const session = await getSession();
  const order = await getOrder(cleanId(id));

  if (!order) {
    return NextResponse.json(
      { error: "not_found", message: `لا يوجد أمر عمل بالمعرّف ${cleanId(id)}.` },
      { status: 404 },
    );
  }

  // النطاق يُفحص هنا أيضاً: معرفة المعرّف لا تمنح حق الرؤية
  if (!canSeeOrder(session, order)) {
    return NextResponse.json(
      { error: "forbidden", message: "هذا الأمر خارج نطاق دورك." },
      { status: 403 },
    );
  }

  return NextResponse.json({
    order,
    sla: slaStatus(order, Date.now()),
    history: await listHistory(order.id),
    assignments: await listAssignments(order.id),
    actions: availableActions(order, session),
  });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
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
  const order = await getOrder(cleanId(id));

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

  const action = String(input.action ?? "status");

  try {
    switch (action) {
      case "status": {
        const result = await transitionOrder({
          order,
          to: cleanReason(input.status, 40),
          session,
          note: cleanReason(input.note, 200),
          delayReason: cleanReason(input.delay_reason, 60),
        });
        return respond(result);
      }

      case "technician": {
        const result = await assignTechnician({
          order,
          technicianCode: cleanReason(input.technician_code, 20),
          session,
        });
        return respond(result);
      }

      case "note": {
        const field = input.field === "supervisor_notes" ? "supervisor_notes" : "notes";
        const result = await addOrderNote({
          order,
          field,
          text: cleanReason(input.text, 500),
          session,
        });
        return respond(result);
      }

      case "attachment": {
        const result = await addOrderAttachment({
          order,
          name: cleanReason(input.name, 80),
          kind: cleanReason(input.kind, 40),
          note: cleanReason(input.note, 160),
          session,
        });
        return respond(result);
      }

      case "escalate": {
        const result = await escalateOrder({
          order,
          session,
          reason: cleanReason(input.reason, 200) || "تصعيد يدوي",
        });
        return respond(result);
      }

      case "ai_decision": {
        const suggestion = (input.suggestion ?? {}) as Record<string, unknown>;
        const result = await recordAiDecision({
          order,
          suggestion: {
            feature: cleanReason(suggestion.feature, 40),
            value: cleanReason(suggestion.value, 40),
            label: cleanReason(suggestion.label, 80),
            reason: cleanReason(suggestion.reason, 200),
            confidence: Math.max(0, Math.min(1, Number(suggestion.confidence) || 0)),
            mode: cleanReason(suggestion.mode, 20),
          },
          accepted:
            input.accepted === true ? true : input.accepted === false ? false : null,
          session,
        });
        return respond(result);
      }

      default:
        return NextResponse.json(
          { error: "unknown_action", message: `إجراء غير معروف: ${action}` },
          { status: 400 },
        );
    }
  } catch {
    return NextResponse.json(
      { error: "update_failed", message: "تعذّر تنفيذ الإجراء." },
      { status: 500 },
    );
  }
}

/** شكل موحّد للرد: نفس المفاتيح في النجاح والفشل — أسهل على الواجهة */
function respond(
  result:
    | { ok: true; order: unknown; message: string }
    | { ok: false; status: number; error: string; message: string },
) {
  if (result.ok) {
    return NextResponse.json({ ok: true, message: result.message, order: result.order });
  }
  return NextResponse.json(
    { ok: false, error: result.error, message: result.message },
    { status: result.status },
  );
}
