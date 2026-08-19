// ============================================================================
// المطالبات (Prompts) — شيفرة، وليست نصوصاً عابرة
// ----------------------------------------------------------------------------
// المطالبة تعيش في المستودع، تُراجَع في Pull Request، وتُختبر في evals/.
// إن غيّرت مطالبة، أعد تشغيل الاختبارات الذهبية:  node evals/run.mjs
//
// اسم النسخة يتغيّر مع كل تعديل جوهري، حتى تعرف أي نسخة أنتجت أي نتيجة.
//
// ملاحظة معمارية مهمة: كل مطالبة تُعطى *نتيجة القواعد* أولاً، ثم تطلب من
// النموذج الاختيار من قائمة مغلقة وصياغة الشرح. النموذج لا يُطلب منه اختراع
// فريق أو أولوية من العدم، والخادم يرفض أي إجابة خارج القائمة.
// ============================================================================

import { spec } from "@/app.spec";
import type { AiFeatureKey } from "@/lib/spec";
import type { Candidate, DelayRisk, PrioritySuggestion, RebalanceMove } from "@/lib/score";

export const PROMPT_VERSIONS: Record<AiFeatureKey, string> = {
  smart_dispatch: "dispatch-v1",
  priority_prediction: "priority-v1",
  delay_prediction: "delay-v1",
  workload_balancing: "balance-v1",
  operations_summary: "summary-v1",
};

/** مطالبة النظام — قصيرة عمداً: القيود الحقيقية في التحقق البرمجي لا في النص */
export const SYSTEM_PROMPT =
  "أنت مساعد في مركز عمليات شركة اتصالات. البيانات المعروضة عليك اصطناعية بالكامل. " +
  "أجب بكائن JSON صالح واحد فقط، دون أي شرح قبله أو بعده، ودون أسوار برمجية.";

// ---------------------------------------------------------------------------
// 1) اقتراح الفريق الأنسب
// ---------------------------------------------------------------------------

export function dispatchPrompt(input: {
  description: string;
  typeLabel: string;
  priorityLabel: string;
  stationName: string;
  regionLabel: string;
  candidates: Candidate[];
}): string {
  const list = input.candidates
    .slice(0, 5)
    .map(
      (c, i) =>
        `${i + 1}. ${c.team_code} — ${c.team_name}\n` +
        `   المنطقة: ${c.region} · التخصص: ${c.specialty} · الحالة: ${c.statusLabel}\n` +
        `   الحمل: ${c.open}/${c.capacity} (${c.utilization}%) · درجة القواعد: ${c.score}` +
        (c.blockers.length > 0 ? `\n   موانع: ${c.blockers.join("، ")}` : ""),
    )
    .join("\n");

  return `أمر عمل في مركز عمليات شبكة:
- الوصف: ${input.description}
- النوع: ${input.typeLabel}
- الأولوية: ${input.priorityLabel}
- المحطة: ${input.stationName} (${input.regionLabel})

المرشّحون المحسوبون بقواعد التوزيع (المنطقة، التخصص، التوفر، الحمل، الأداء):
${list}

المهمة: اختر الفريق الأنسب من هذه القائمة فقط، واشرح السبب في جملة واحدة
يفهمها موزّع الأوامر، وحدّد درجة ثقتك.

أعد كائن JSON واحداً بهذا الشكل بالضبط:
{
  "team_code": "أحد الأكواد المذكورة أعلاه حرفياً",
  "reason": "جملة عربية واحدة لا تتجاوز 140 حرفاً",
  "confidence": رقم بين 0 و 1
}

قواعد:
- لا تختر كوداً غير موجود في القائمة.
- إن كان لكل المرشّحين موانع، اختر الأقل سوءاً واذكر المانع في السبب.
- لا تضف حقولاً أخرى.`;
}

// ---------------------------------------------------------------------------
// 2) اقتراح الأولوية
// ---------------------------------------------------------------------------

export function priorityPrompt(input: {
  description: string;
  typeLabel: string;
  stationName: string;
  stationType: string;
  stationStatus: string;
  equipment: string;
  ruleSuggestion: PrioritySuggestion;
}): string {
  const allowed = spec.priority.values.map((p) => `${p.value} (${p.label})`).join(" | ");

  return `بلاغ عطل في شبكة اتصالات:
- الوصف: ${input.description}
- نوع أمر العمل: ${input.typeLabel}
- المحطة: ${input.stationName} — نوعها ${input.stationType}، حالتها ${input.stationStatus}
- المعدة: ${input.equipment}

اقتراح محرك القواعد: ${input.ruleSuggestion.priority} — لأن: ${input.ruleSuggestion.reason}

المهمة: حدّد الأولوية بناءً على أثر العطل على الخدمة وعدد المتأثرين، لا على
لهجة البلاغ. يجوز أن تخالف محرك القواعد إن كان الوصف يبرّر ذلك.

أعد كائن JSON واحداً:
{
  "priority": "واحدة من: ${allowed}",
  "reason": "جملة عربية واحدة لا تتجاوز 140 حرفاً",
  "confidence": رقم بين 0 و 1
}`;
}

// ---------------------------------------------------------------------------
// 3) التنبؤ بالتأخير
// ---------------------------------------------------------------------------

export function delayPrompt(items: DelayRisk[]): string {
  const list = items
    .slice(0, 10)
    .map(
      (r) =>
        `- ${r.order_id}: خطر ${r.score}% (${r.level}) · متبقٍ ${r.remaining} د · ${r.reasons.join("، ")}`,
    )
    .join("\n");

  return `قائمة أوامر عمل معرّضة لتجاوز SLA، محسوبة بقواعد التشغيل:
${list}

المهمة: اكتب تنبيهاً تشغيلياً موجزاً لمشرف الوردية: ما الذي يجب أن يفعله في
الدقائق القادمة، وبأي ترتيب.

أعد كائن JSON واحداً:
{
  "summary": "فقرة عربية واحدة لا تتجاوز 300 حرف",
  "actions": ["إجراء أول", "إجراء ثانٍ", "إجراء ثالث"]
}`;
}

// ---------------------------------------------------------------------------
// 4) موازنة الأحمال
// ---------------------------------------------------------------------------

export function balancePrompt(input: { moves: RebalanceMove[]; loads: string }): string {
  const list = input.moves
    .map((m) => `- ${m.order_id} من ${m.from_team} إلى ${m.to_team}: ${m.reason}`)
    .join("\n");

  return `أحمال فرق التشغيل الحالية:
${input.loads}

خطة إعادة التوازن المحسوبة بالقواعد:
${list || "لا توجد نقلات مقترحة — الأحمال متوازنة."}

المهمة: اشرح لمدير العمليات في فقرة واحدة ما المشكلة في توزيع الأحمال الآن،
وما الذي ستحقّقه هذه النقلات، وما الخطر إن لم تُنفَّذ.

أعد كائن JSON واحداً:
{
  "summary": "فقرة عربية واحدة لا تتجاوز 300 حرف",
  "actions": ["توصية أولى", "توصية ثانية"]
}`;
}

// ---------------------------------------------------------------------------
// 5) الملخص التشغيلي
// ---------------------------------------------------------------------------

export function summaryPrompt(input: { numbers: string; alerts: string; loads: string }): string {
  return `أرقام اليوم في مركز العمليات:
${input.numbers}

أهم التنبيهات:
${input.alerts || "لا تنبيهات حرجة."}

أحمال الفرق:
${input.loads}

المهمة: اكتب ملخصاً تشغيلياً لمدير العمليات: أهم مشكلة الآن، أكثر منطقة أو
فريق تحت الضغط، وما يستحق قراراً اليوم. أرقام لا مجاملات.

أعد كائن JSON واحداً:
{
  "summary": "فقرة عربية واحدة لا تتجاوز 400 حرف",
  "actions": ["قرار مقترح أول", "قرار مقترح ثانٍ", "قرار مقترح ثالث"]
}`;
}

/** المطالبة المناسبة لكل ميزة — نقطة دخول واحدة يستخدمها lib/ai.ts */
export function promptVersion(feature: AiFeatureKey): string {
  return PROMPT_VERSIONS[feature] ?? "v1";
}
