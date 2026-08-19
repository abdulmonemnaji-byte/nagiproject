// ============================================================================
// سير العمل — كل كتابة على أمر عمل تمر من هنا
// ----------------------------------------------------------------------------
// ثلاث ضمانات يوفّرها هذا الملف، ولا يوفّرها أي مكان آخر في التطبيق:
//
//   1) الانتقال المسموح فقط: الحالة الجديدة يجب أن تكون في spec.status.flow،
//      فلا يمكن إغلاق أمر لم يُنجَز ولا استلام أمر لم يُوزَّع.
//   2) الطابع الزمني الصحيح: كل انتقال يكتب طابعه الخاص، ومنه تُحسب مؤشرات
//      الاستجابة والإنجاز. لا نحسب زمناً من حالة نصية.
//   3) أثر كامل: كل تغيير يُنتج سطر Timeline + سطر Audit + إشعاراً عند اللزوم،
//      في نفس العملية. لا يوجد مسار يعدّل أمراً بلا أثر.
//
// الصلاحيات تُفحص هنا أيضاً وليس في الواجهة فقط — إخفاء زر ليس حماية.
// ============================================================================

import { spec } from "@/app.spec";
import {
  allowedTransitions,
  isOpen,
  priorityValue,
  statusValue,
  type AssignmentRow,
  type AuditRow,
  type NotificationRow,
  type StatusHistoryRow,
  type WorkOrder,
} from "@/lib/spec";
import { can, roleLabel, type Permission, type Session } from "@/lib/rbac";
import { isDispatchable, station, team, technician } from "@/lib/reference";
import { slaStatus } from "@/lib/sla";
import {
  addAssignment,
  addAudit,
  addHistory,
  addNotification,
  newId,
  updateOrder,
} from "@/lib/store";

export interface WorkflowFailure {
  ok: false;
  /** رمز HTTP المناسب — المسارات تعيده كما هو */
  status: number;
  error: string;
  message: string;
}

export interface WorkflowSuccess {
  ok: true;
  order: WorkOrder;
  message: string;
}

export type WorkflowResult = WorkflowSuccess | WorkflowFailure;

function fail(status: number, error: string, message: string): WorkflowFailure {
  return { ok: false, status, error, message };
}

// ---------------------------------------------------------------------------
// الصلاحية المطلوبة لكل حالة هدف
// ---------------------------------------------------------------------------

const PERMISSION_FOR_STATUS: Record<string, Permission> = {
  pending_dispatch: "dispatch_order",
  dispatched: "dispatch_order",
  acknowledged: "acknowledge_order",
  en_route: "update_status",
  in_progress: "update_status",
  waiting_parts: "update_status",
  waiting_third_party: "update_status",
  completed: "complete_order",
  closed: "close_order",
  cancelled: "cancel_order",
};

/** الإجراءات المتاحة فعلياً لهذا المستخدم على هذا الأمر — تبنيها الواجهة منها */
export function availableActions(order: WorkOrder, session: Session): string[] {
  return allowedTransitions(spec, String(order.status)).filter((to) => {
    const permission = PERMISSION_FOR_STATUS[to];
    return permission ? can(session.role, permission) : false;
  });
}

// ---------------------------------------------------------------------------
// كتابة الأثر
// ---------------------------------------------------------------------------

async function writeHistory(
  order: WorkOrder,
  from: string | null,
  to: string,
  session: Session,
  note: string,
): Promise<void> {
  const row: StatusHistoryRow = {
    id: newId("H"),
    work_order_id: order.id,
    from_status: from,
    to_status: to,
    at: new Date().toISOString(),
    actor_role: session.role,
    note,
  };
  await addHistory(row);
}

async function writeAudit(
  action: string,
  entityId: string,
  session: Session,
  summary: string,
  entity = "work_order",
): Promise<void> {
  const row: AuditRow = {
    id: newId("A"),
    at: new Date().toISOString(),
    actor_role: session.role,
    action,
    entity,
    entity_id: entityId,
    summary,
  };
  await addAudit(row);
}

async function notify(
  event: string,
  title: string,
  body: string,
  tone: NotificationRow["tone"],
  orderId: string | null,
  audience: string[],
): Promise<void> {
  const row: NotificationRow = {
    id: newId("N"),
    at: new Date().toISOString(),
    event,
    title,
    body,
    tone,
    work_order_id: orderId,
    audience,
    read: false,
  };
  await addNotification(row);
}

// ---------------------------------------------------------------------------
// 1) تغيير الحالة
// ---------------------------------------------------------------------------

/** الطوابع التي يكتبها كل انتقال — مصدر أرقام الأداء كلها */
function timestampsFor(to: string, order: WorkOrder, nowIso: string): Record<string, unknown> {
  switch (to) {
    case "dispatched":
      return order.dispatched_at ? {} : { dispatched_at: nowIso };
    case "acknowledged":
      return order.acknowledged_at ? {} : { acknowledged_at: nowIso };
    case "en_route":
    case "in_progress":
      return order.started_at ? {} : { started_at: nowIso };
    case "completed":
      return { completed_at: nowIso };
    case "closed":
      return { closed_at: nowIso, completed_at: order.completed_at ?? nowIso };
    default:
      return {};
  }
}

export async function transitionOrder(input: {
  order: WorkOrder;
  to: string;
  session: Session;
  note?: string;
  delayReason?: string;
}): Promise<WorkflowResult> {
  const { order, to, session } = input;
  const from = String(order.status);

  const target = spec.status.values.find((s) => s.value === to);
  if (!target || target.derived) {
    return fail(400, "invalid_status", "حالة غير صالحة أو حالة محسوبة لا تُضبط يدوياً.");
  }

  if (!allowedTransitions(spec, from).includes(to)) {
    return fail(
      409,
      "invalid_transition",
      `لا يمكن الانتقال من «${statusValue(spec, from).label}» إلى «${target.label}».`,
    );
  }

  const permission = PERMISSION_FOR_STATUS[to];
  if (!permission || !can(session.role, permission)) {
    return fail(
      403,
      "forbidden",
      `دور «${roleLabel(session.role)}» لا يملك صلاحية الانتقال إلى «${target.label}».`,
    );
  }

  // لا استلام لأمر لم يُوزَّع — قاعدة تشغيلية لا تكفي فيها خريطة الانتقالات
  if (to === "acknowledged" && !order.team_code) {
    return fail(409, "not_dispatched", "لا يمكن تأكيد استلام أمر لم يُوزَّع على فريق.");
  }

  const nowIso = new Date().toISOString();
  const patch: Record<string, unknown> = {
    status: to,
    ...timestampsFor(to, order, nowIso),
  };

  // سبب التأخير مطلوب عند التوقّف — وإلا صار التأخير بلا تفسير في التقارير
  if (["waiting_parts", "waiting_third_party"].includes(to)) {
    const reason = input.delayReason?.trim();
    if (!reason || !spec.delayReasons.includes(reason)) {
      return fail(
        400,
        "delay_reason_required",
        `اختر سبب التأخير من القائمة: ${spec.delayReasons.join(" / ")}.`,
      );
    }
    patch.delay_reason = reason;
  }

  if (["in_progress", "completed"].includes(to)) patch.delay_reason = "";

  const updated = await updateOrder(order.id, patch);
  if (!updated) return fail(404, "not_found", "أمر العمل غير موجود.");

  const note = input.note?.trim() || `تغيير الحالة إلى ${target.label}`;
  await writeHistory(order, from, to, session, note);
  await writeAudit(
    "status_change",
    order.id,
    session,
    `${order.id}: ${statusValue(spec, from).label} ← ${target.label}`,
  );

  if (to === "completed") {
    await notify(
      "إنجاز أمر",
      `${order.id} أُنجِز وينتظر مراجعة المشرف`,
      `المحطة ${order.station_code} — الفريق ${order.team_code || "غير محدد"}`,
      "good",
      order.id,
      ["operations_manager", "dispatcher", "admin"],
    );
  }

  return { ok: true, order: updated, message: `تم الانتقال إلى «${target.label}».` };
}

// ---------------------------------------------------------------------------
// 2) التوزيع وإعادة التوزيع
// ---------------------------------------------------------------------------

export async function dispatchOrder(input: {
  order: WorkOrder;
  teamCode: string;
  technicianCode?: string | null;
  reason: string;
  session: Session;
  fromAiSuggestion?: boolean;
  /** تجاوز صريح لمانع (فريق فوق طاقته أو خارج الخدمة) */
  override?: boolean;
}): Promise<WorkflowResult> {
  const { order, session } = input;
  const isReassignment = !!order.team_code;

  const permission: Permission = isReassignment ? "reassign_order" : "dispatch_order";
  if (!can(session.role, permission)) {
    return fail(
      403,
      "forbidden",
      `دور «${roleLabel(session.role)}» لا يملك صلاحية ${isReassignment ? "إعادة التوزيع" : "التوزيع"}.`,
    );
  }

  if (!isOpen(String(order.status))) {
    return fail(409, "order_closed", "لا يمكن توزيع أمر مغلق أو ملغى.");
  }

  const targetTeam = team(input.teamCode);
  if (!targetTeam) return fail(400, "unknown_team", "الفريق غير معروف.");

  if (isReassignment && String(order.team_code) === targetTeam.code) {
    return fail(409, "same_team", "الأمر مُسند بالفعل إلى هذا الفريق.");
  }

  // إعادة التوزيع تحتاج سبباً مكتوباً — هذا شرط في معايير القبول لا تفصيل شكلي
  const reason = input.reason?.trim() ?? "";
  if (isReassignment && reason.length < 5) {
    return fail(400, "reason_required", "سبب إعادة التوزيع مطلوب (5 أحرف على الأقل).");
  }

  if (!isDispatchable(targetTeam.status) && !input.override) {
    return fail(
      409,
      "team_unavailable",
      `حالة الفريق «${targetTeam.name}» لا تسمح بالإسناد. أعد المحاولة مع تجاوز صريح إن كان ضرورياً.`,
    );
  }

  let technicianCode = (input.technicianCode ?? "").trim();
  if (technicianCode) {
    const tech = technician(technicianCode);
    if (!tech) return fail(400, "unknown_technician", "الفني غير معروف.");
    if (tech.team_code !== targetTeam.code) {
      return fail(400, "technician_team_mismatch", "الفني ليس عضواً في الفريق المكلف.");
    }
  } else {
    // تغيير الفريق يُلغي تعيين الفني السابق — وإلا بقي فني من فريق آخر مسنداً
    technicianCode = "";
  }

  const nowIso = new Date().toISOString();
  const patch: Record<string, unknown> = {
    team_code: targetTeam.code,
    technician_code: technicianCode,
    status: "dispatched",
    dispatched_at: order.dispatched_at ?? nowIso,
    reassign_count: Number(order.reassign_count ?? 0) + (isReassignment ? 1 : 0),
  };

  // إعادة التوزيع تُعيد عقارب الاستلام إلى الصفر: الفريق الجديد لم يستلم بعد
  if (isReassignment) patch.acknowledged_at = null;

  const updated = await updateOrder(order.id, patch);
  if (!updated) return fail(404, "not_found", "أمر العمل غير موجود.");

  const assignment: AssignmentRow = {
    id: newId("AS"),
    work_order_id: order.id,
    team_code: targetTeam.code,
    technician_code: technicianCode || null,
    at: nowIso,
    actor_role: session.role,
    reason: reason || "توزيع أولي",
    is_reassignment: isReassignment,
    from_ai_suggestion: !!input.fromAiSuggestion,
  };
  await addAssignment(assignment);

  await writeHistory(
    order,
    String(order.status),
    "dispatched",
    session,
    isReassignment
      ? `إعادة توزيع إلى ${targetTeam.name} — السبب: ${reason}`
      : `توزيع على ${targetTeam.name}${input.fromAiSuggestion ? " (اعتماد اقتراح آلي)" : ""}`,
  );

  await writeAudit(
    isReassignment ? "reassign" : "dispatch",
    order.id,
    session,
    `${order.id} ← ${targetTeam.code}${isReassignment ? ` (إعادة توزيع: ${reason})` : ""}${
      input.fromAiSuggestion ? " [اقتراح آلي معتمد]" : ""
    }`,
  );

  await notify(
    isReassignment ? "إعادة توزيع" : "توزيع أمر",
    `${order.id} ${isReassignment ? "أُعيد توزيعه إلى" : "أُسنِد إلى"} ${targetTeam.name}`,
    `${station(String(order.station_code))?.name ?? order.station_code} — أولوية ${
      priorityValue(spec, String(order.priority)).label
    }`,
    isReassignment ? "warn" : "info",
    order.id,
    ["team_leader", "technician", "operations_manager", "dispatcher"],
  );

  return {
    ok: true,
    order: updated,
    message: isReassignment
      ? `أُعيد توزيع الأمر إلى ${targetTeam.name}.`
      : `تم توزيع الأمر على ${targetTeam.name}.`,
  };
}

// ---------------------------------------------------------------------------
// 3) تعيين فني من داخل الفريق
// ---------------------------------------------------------------------------

export async function assignTechnician(input: {
  order: WorkOrder;
  technicianCode: string;
  session: Session;
}): Promise<WorkflowResult> {
  const { order, session } = input;

  if (!can(session.role, "assign_technician")) {
    return fail(403, "forbidden", "لا تملك صلاحية تعيين فني.");
  }
  if (!order.team_code) {
    return fail(409, "not_dispatched", "عيّن فريقاً أولاً قبل تعيين فني.");
  }

  const tech = technician(input.technicianCode);
  if (!tech) return fail(400, "unknown_technician", "الفني غير معروف.");
  if (tech.team_code !== String(order.team_code)) {
    return fail(400, "technician_team_mismatch", "الفني ليس عضواً في الفريق المكلف.");
  }

  const updated = await updateOrder(order.id, { technician_code: tech.code });
  if (!updated) return fail(404, "not_found", "أمر العمل غير موجود.");

  await writeAudit("assign_technician", order.id, session, `${order.id} ← الفني ${tech.code}`);
  await writeHistory(order, String(order.status), String(order.status), session, `تعيين الفني ${tech.name}`);

  return { ok: true, order: updated, message: `تم تعيين الفني ${tech.name}.` };
}

// ---------------------------------------------------------------------------
// 4) التصعيد
// ---------------------------------------------------------------------------

export async function escalateOrder(input: {
  order: WorkOrder;
  session: Session;
  reason: string;
}): Promise<WorkflowResult> {
  const { order, session } = input;
  if (!can(session.role, "approve_escalation") && !can(session.role, "dispatch_order")) {
    return fail(403, "forbidden", "لا تملك صلاحية التصعيد.");
  }

  const updated = await updateOrder(order.id, { escalated: true });
  if (!updated) return fail(404, "not_found", "أمر العمل غير موجود.");

  await writeAudit("escalate", order.id, session, `تصعيد ${order.id}: ${input.reason}`);
  await notify(
    "تصعيد",
    `${order.id} صُعِّد إلى الإدارة`,
    input.reason,
    "bad",
    order.id,
    ["operations_manager", "admin"],
  );

  return { ok: true, order: updated, message: "تم التصعيد وتسجيله." };
}

/**
 * تصعيد تلقائي لكل أمر تجاوز SLA ولم يُصعَّد بعد.
 * تُستدعى من مسار المراقبة اللحظية: لا يوجد مُجدوِل خلفي في هذا الإصدار،
 * والشاشة التي تُحدَّث كل 20 ثانية هي «نبض» النظام. القرار موثّق في PROJECT.md.
 */
export async function autoEscalate(
  rows: WorkOrder[],
  nowMs: number,
): Promise<{ escalated: string[] }> {
  const escalated: string[] = [];
  const system: Session = { role: "admin", team_code: null, technician_code: null };

  for (const row of rows) {
    if (!isOpen(String(row.status)) || row.escalated) continue;
    const sla = slaStatus(row, nowMs);
    if (sla.state !== "breached") continue;

    await updateOrder(row.id, { escalated: true });
    await writeAudit(
      "auto_escalate",
      row.id,
      system,
      `تصعيد تلقائي: تجاوز ${sla.percent}% من المهلة`,
      "sla_engine",
    );
    await notify(
      "تجاوز SLA",
      `${row.id} تجاوز مهلته وصُعِّد تلقائياً`,
      `المحطة ${row.station_code} — الفريق ${row.team_code || "غير موزّع"} — استُهلك ${sla.percent}%`,
      "bad",
      row.id,
      ["operations_manager", "admin", "dispatcher"],
    );
    escalated.push(row.id);

    // سقف لكل نبضة: لا نريد مئة كتابة في طلب واحد
    if (escalated.length >= 10) break;
  }

  return { escalated };
}

// ---------------------------------------------------------------------------
// 5) الملاحظات والمرفقات
// ---------------------------------------------------------------------------

export async function addOrderNote(input: {
  order: WorkOrder;
  field: "notes" | "supervisor_notes";
  text: string;
  session: Session;
}): Promise<WorkflowResult> {
  const { order, session, field } = input;
  const permission: Permission = field === "notes" ? "add_notes" : "supervisor_notes";
  if (!can(session.role, permission)) {
    return fail(403, "forbidden", "لا تملك صلاحية إضافة هذه الملاحظة.");
  }

  const text = input.text.trim().slice(0, 500);
  if (text.length === 0) return fail(400, "empty_note", "الملاحظة فارغة.");

  const updated = await updateOrder(order.id, { [field]: text });
  if (!updated) return fail(404, "not_found", "أمر العمل غير موجود.");

  await writeAudit("note", order.id, session, `${order.id}: تحديث ${field}`);
  return { ok: true, order: updated, message: "تم حفظ الملاحظة." };
}

export async function addOrderAttachment(input: {
  order: WorkOrder;
  name: string;
  kind: string;
  note?: string;
  session: Session;
}): Promise<WorkflowResult> {
  const { order, session } = input;
  if (!can(session.role, "add_attachment")) {
    return fail(403, "forbidden", "لا تملك صلاحية إضافة مرفق.");
  }

  const name = input.name.trim().slice(0, 80);
  if (name.length === 0) return fail(400, "empty_name", "اسم المرفق مطلوب.");

  const attachments = [
    ...(Array.isArray(order.attachments) ? order.attachments : []),
    {
      name,
      kind: input.kind.trim().slice(0, 40) || "مرفق",
      note: input.note?.trim().slice(0, 160),
      added_by: session.technician_code ?? session.role,
      at: new Date().toISOString(),
    },
  ];

  const updated = await updateOrder(order.id, { attachments });
  if (!updated) return fail(404, "not_found", "أمر العمل غير موجود.");

  await writeAudit("attachment", order.id, session, `${order.id}: إضافة مرفق ${name}`);
  return { ok: true, order: updated, message: "تم تسجيل المرفق." };
}

// ---------------------------------------------------------------------------
// 6) اعتماد أو رفض اقتراح الذكاء الاصطناعي
// ---------------------------------------------------------------------------

/**
 * يسجّل قرار المستخدم في اقتراح آلي. هذه الدالة هي التي تجعل جملة
 * «لا إسناد آلي بلا تأكيد» صحيحة في الشيفرة لا في الوثائق فقط:
 * الاقتراح يُحفظ على الأمر بحالة «لم يُراجع»، ولا يغيّر شيئاً بنفسه.
 */
export async function recordAiDecision(input: {
  order: WorkOrder;
  suggestion: {
    feature: string;
    value: string;
    label: string;
    reason: string;
    confidence: number;
    mode: string;
  };
  accepted: boolean | null;
  session: Session;
}): Promise<WorkflowResult> {
  const { order, session } = input;
  if (!can(session.role, "run_ai")) {
    return fail(403, "forbidden", "لا تملك صلاحية استخدام ميزات الذكاء الاصطناعي.");
  }

  const updated = await updateOrder(order.id, {
    ai: {
      ...input.suggestion,
      at: new Date().toISOString(),
      accepted: input.accepted,
    },
  });
  if (!updated) return fail(404, "not_found", "أمر العمل غير موجود.");

  await writeAudit(
    "ai_decision",
    order.id,
    session,
    `${order.id}: اقتراح ${input.suggestion.feature} = ${input.suggestion.value} — ${
      input.accepted === true ? "اعتُمد" : input.accepted === false ? "رُفض" : "بلا قرار"
    } (ثقة ${Math.round(input.suggestion.confidence * 100)}%)`,
  );

  return { ok: true, order: updated, message: "تم تسجيل قرارك في الاقتراح." };
}
