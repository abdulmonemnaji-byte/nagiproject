// ============================================================================
// محرك SLA
// ----------------------------------------------------------------------------
// سؤال واحد يجيب عليه هذا الملف: «أين يقف هذا الأمر بالنسبة لزمنه المتاح؟»
//
// المرحلة الحالية تُشتق من طوابع دورة الحياة لا من الحالة النصية:
//   لم يُوزَّع بعد        => نقيس مهلة التوزيع (dispatch)
//   وُزِّع ولم يُستلم      => نقيس مهلة الاستجابة (response)
//   استُلم ولم يُنجَز      => نقيس مهلة الإنجاز (resolve)
//   أُنجِز أو أُغلِق       => نحكم تاريخياً: التُزم أم تُجوِّز
//
// الأزمنة نفسها ليست مكتوبة هنا: تأتي من app.spec.ts (الأولوية × نوع الأمر).
// الملف نقي بالكامل — يستقبل «الآن» كوسيط، فيمكن اختباره بلا ساعة حقيقية.
// ============================================================================

import { spec } from "@/app.spec";
import { orderType, priorityValue, type Tone, type WorkOrder } from "@/lib/spec";

export type SlaStage = "dispatch" | "response" | "resolve" | "settled";
export type SlaState = "ok" | "warning" | "critical" | "breached" | "met" | "none";

export interface SlaTargets {
  dispatch: number;
  response: number;
  resolve: number;
  factor: number;
}

export interface SlaStatus {
  stage: SlaStage;
  state: SlaState;
  label: string;
  tone: Tone;
  /** هدف المرحلة الحالية بالدقائق */
  target: number;
  /** الدقائق المنقضية في المرحلة الحالية */
  elapsed: number;
  /** المتبقي بالدقائق — سالب يعني تجاوزاً */
  remaining: number;
  /** النسبة المستهلكة من الزمن، مقصوصة عند 200 للعرض */
  percent: number;
  /** الموعد النهائي للمرحلة الحالية بصيغة ISO، أو null إن انتهى الأمر */
  deadline: string | null;
}

/** أهداف SLA لأمر عمل = هدف الأولوية × معامل نوع الأمر */
export function slaTargets(row: WorkOrder): SlaTargets {
  const p = priorityValue(spec, String(row.priority));
  const factor = orderType(spec, String(row.type))?.slaFactor ?? 1;
  return {
    dispatch: Math.round(p.dispatch * factor),
    response: Math.round(p.response * factor),
    resolve: Math.round(p.resolve * factor),
    factor,
  };
}

function minutesBetween(fromIso: string, toMs: number): number {
  const from = Date.parse(fromIso);
  if (Number.isNaN(from)) return 0;
  return Math.round((toMs - from) / 60000);
}

function classify(percent: number): { state: SlaState; tone: Tone; label: string } {
  const { warning, critical } = spec.priority.thresholds;
  if (percent > 100) return { state: "breached", tone: "bad", label: "تجاوز SLA" };
  if (percent >= critical) return { state: "critical", tone: "bad", label: "حرج — على وشك التجاوز" };
  if (percent >= warning) return { state: "warning", tone: "warn", label: "تحذير — يقترب من SLA" };
  return { state: "ok", tone: "good", label: "داخل SLA" };
}

/**
 * حالة SLA لأمر عمل في لحظة معيّنة.
 * nowMs يُمرَّر دائماً من الخارج حتى تعطي الصفحة والـ API نفس النتيجة
 * في نفس الطلب، ولا يتغيّر الرقم بين سطر وسطر.
 */
export function slaStatus(row: WorkOrder, nowMs: number): SlaStatus {
  const targets = slaTargets(row);
  const created = String(row.created_at);
  const status = String(row.status);

  // 1) أوامر منتهية: حكم تاريخي على زمن الإنجاز الفعلي
  if (status === "cancelled") {
    return {
      stage: "settled",
      state: "none",
      label: "ملغي — لا يُحاسب على SLA",
      tone: "muted",
      target: targets.resolve,
      elapsed: 0,
      remaining: 0,
      percent: 0,
      deadline: null,
    };
  }

  const finishedAt = (row.completed_at ?? row.closed_at) as string | null;
  if (finishedAt) {
    const used = minutesBetween(created, Date.parse(String(finishedAt)));
    const percent = targets.resolve === 0 ? 0 : Math.round((used / targets.resolve) * 100);
    const met = percent <= 100;
    return {
      stage: "settled",
      state: met ? "met" : "breached",
      label: met ? "أُنجِز داخل SLA" : "أُنجِز بعد تجاوز SLA",
      tone: met ? "good" : "bad",
      target: targets.resolve,
      elapsed: used,
      remaining: targets.resolve - used,
      percent: Math.min(percent, 200),
      deadline: null,
    };
  }

  // 2) أوامر مفتوحة: المرحلة تُشتق من الطوابع
  let stage: SlaStage = "resolve";
  let target = targets.resolve;

  if (!row.dispatched_at) {
    stage = "dispatch";
    target = targets.dispatch;
  } else if (!row.acknowledged_at) {
    stage = "response";
    target = targets.response;
  }

  const elapsed = minutesBetween(created, nowMs);
  const percent = target === 0 ? 0 : Math.round((elapsed / target) * 100);
  const { state, tone, label } = classify(percent);

  return {
    stage,
    state,
    label,
    tone,
    target,
    elapsed,
    remaining: target - elapsed,
    percent: Math.min(percent, 200),
    deadline: new Date(Date.parse(created) + target * 60000).toISOString(),
  };
}

export const STAGE_LABEL: Record<SlaStage, string> = {
  dispatch: "مهلة التوزيع",
  response: "مهلة الاستجابة",
  resolve: "مهلة الإنجاز",
  settled: "منتهٍ",
};

export const SLA_STATE_LABEL: Record<SlaState, string> = {
  ok: "داخل SLA",
  warning: "تحذير 75%",
  critical: "حرج 90%",
  breached: "متجاوز",
  met: "التُزم",
  none: "غير محاسب",
};

/** فلتر حالة SLA في الواجهة — أربع قيم يفهمها المشرف بلا شرح */
export const SLA_FILTERS: readonly { value: string; label: string }[] = [
  { value: "ok", label: "داخل SLA" },
  { value: "warning", label: "تحذير (≥75%)" },
  { value: "critical", label: "حرج (≥90%)" },
  { value: "breached", label: "متجاوز" },
];

/** هل يستحق هذا الأمر تصعيداً تلقائياً الآن؟ */
export function needsEscalation(row: WorkOrder, sla: SlaStatus): boolean {
  return sla.state === "breached" && !row.escalated && !["closed", "cancelled"].includes(String(row.status));
}

/** ترتيب أوامر التوزيع: الأولوية أولاً، ثم أقل وقت متبقٍ */
export function dispatchRank(row: WorkOrder, nowMs: number): number {
  const weight = priorityValue(spec, String(row.priority)).weight;
  const sla = slaStatus(row, nowMs);
  // الوزن يهيمن، والوقت المتبقي يفصل بين المتساويين
  return weight * 100000 - sla.remaining;
}
