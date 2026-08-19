// ============================================================================
// طبقة الذكاء الاصطناعي
// ----------------------------------------------------------------------------
// المعمارية: القواعد أولاً، والنموذج طبقة فوقها.
//
//   1) محرك القواعد (lib/score.ts) ينتج نتيجة كاملة قابلة للتفسير — دائماً.
//   2) إن وُجد مفتاح بوابة، يُستدعى النموذج ليختار من قائمة مغلقة ويصوغ الشرح.
//   3) مخرَج النموذج يُعامل كمدخل خارجي غير موثوق: يُحلَّل، يُتحقّق مقابل
//      القائمة، ويُرفض عند الفشل — وحينها نعود إلى نتيجة القواعد لا إلى خطأ.
//
// فالنتيجة: الميزة تعمل بلا مفتاح، وتعمل بلا إنترنت، وتعمل عند تعطّل المزوّد.
// وأي اقتراح يحمل معه سببه ودرجة ثقته ومصدره (قواعد أم نموذج).
//
// ثلاث قواعد مطبّقة هنا وليست اختيارية:
//   • النداء من الخادم فقط — المفتاح لا يصل إلى المتصفح.
//   • المدخلات تُنقّح قبل الإرسال (lib/redact.ts).
//   • لا إسناد آلي: هذه الطبقة تقترح فقط، والكتابة تحدث في lib/workflow.ts
//     بعد تأكيد مستخدم صريح.
// ============================================================================

import { spec } from "@/app.spec";
import { orderType, priorityValue, type AiFeatureKey, type WorkOrder } from "@/lib/spec";
import { regionName, station, stationStatus } from "@/lib/reference";
import { redactFields } from "@/lib/redact";
import {
  atRiskOrders,
  dispatchConfidence,
  dispatchReason,
  loadSummary,
  rebalancePlan,
  scoreTeams,
  suggestPriority,
  type Candidate,
} from "@/lib/score";
import { alerts, liveSnapshot } from "@/lib/ops";
import {
  SYSTEM_PROMPT,
  balancePrompt,
  delayPrompt,
  dispatchPrompt,
  priorityPrompt,
  promptVersion,
  summaryPrompt,
} from "@/lib/prompts";

export type AiMode = "mock" | "gateway";

export interface AiRunResult {
  ok: boolean;
  feature: AiFeatureKey;
  mode: AiMode;
  model: string;
  prompt_version: string;
  /** true إذا فشل النموذج وعُدنا إلى نتيجة القواعد */
  fallback: boolean;
  /** مصدر الاقتراح المعروض: rules أو model */
  source: "rules" | "model";
  latency_ms: number;
  redactions: number;
  data: Record<string, unknown> | null;
  error?: string;
  notice: string;
}

/** حدود التكلفة: لا نرسل نصاً بلا سقف ولا نطلب مخرجات طويلة */
const MAX_INPUT_CHARS = 1500;
const MAX_OUTPUT_TOKENS = 500;

export const AI_NOTICE = "مخرَج مولّد آلياً — راجعه قبل الاعتماد عليه. لا إسناد بلا تأكيدك.";

export function aiMode(): AiMode {
  return process.env.AI_GATEWAY_API_KEY ? "gateway" : "mock";
}

export function aiModel(): string {
  // غيّر النموذج بتعديل متغيّر بيئة واحد — لا شيء في الشيفرة.
  return process.env.AI_MODEL ?? "anthropic/claude-sonnet-4.5";
}

// ---------------------------------------------------------------------------
// نداء النموذج + تحليل مخرجاته
// ---------------------------------------------------------------------------

/** يستخرج أول كائن JSON من نص قد يحتوي زخارف حول الإجابة */
function extractJson(raw: string): Record<string, unknown> | null {
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start === -1 || end === -1 || end <= start) return null;
  try {
    const parsed = JSON.parse(raw.slice(start, end + 1));
    return typeof parsed === "object" && parsed !== null
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

async function callModel(
  prompt: string,
): Promise<{ ok: true; json: Record<string, unknown> } | { ok: false; error: string }> {
  try {
    const { generateText } = await import("ai");
    const response = await generateText({
      model: aiModel(),
      system: SYSTEM_PROMPT,
      prompt: prompt.slice(0, MAX_INPUT_CHARS * 4),
      maxOutputTokens: MAX_OUTPUT_TOKENS,
      // ملاحظة نسخة: في إصدارات أقدم من AI SDK يُسمّى هذا الخيار maxTokens.
    } as Parameters<typeof generateText>[0]);

    const json = extractJson(response.text);
    if (!json) return { ok: false, error: "output_not_json" };
    return { ok: true, json };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message.slice(0, 120) : "ai_call_failed",
    };
  }
}

function cleanSentence(raw: unknown, max = 300): string {
  return String(raw ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

function cleanConfidence(raw: unknown, fallback: number): number {
  const n = Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.round(Math.max(0, Math.min(1, n)) * 100) / 100;
}

function cleanActions(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item) => cleanSentence(item, 160))
    .filter((s) => s.length > 0)
    .slice(0, 5);
}

// ---------------------------------------------------------------------------
// نقطة الدخول الوحيدة
// ---------------------------------------------------------------------------

export interface AiInput {
  feature: AiFeatureKey;
  /** أمر عمل قائم (اقتراح الفريق) */
  order?: WorkOrder | null;
  /** مسودة أمر لم يُحفظ بعد (اقتراح الأولوية داخل النموذج) */
  draft?: {
    type?: string;
    description?: string;
    station_code?: string;
    equipment_type?: string;
  };
  /** كل الأوامر — لازمة لحساب الأحمال وحالة SLA */
  rows: WorkOrder[];
  nowMs: number;
}

export async function runAi(input: AiInput): Promise<AiRunResult> {
  const started = Date.now();
  const mode = aiMode();
  const version = promptVersion(input.feature);

  const base = {
    feature: input.feature,
    mode,
    model: mode === "mock" ? "rules/local" : aiModel(),
    prompt_version: version,
    notice: AI_NOTICE,
  };

  // كل نص يخرج من التطبيق يُنقّح أولاً، حتى في الوضع المحلي (لترسيخ العادة)
  const rawText = {
    description: String(input.order?.description ?? input.draft?.description ?? "").slice(
      0,
      MAX_INPUT_CHARS,
    ),
  };
  const { values: safeText, hits: redactions } = redactFields(rawText);

  const finish = (
    extra: Partial<AiRunResult> & { data: Record<string, unknown> | null; ok: boolean },
  ): AiRunResult => ({
    ...base,
    fallback: false,
    source: "rules",
    latency_ms: Date.now() - started,
    redactions,
    ...extra,
  });

  switch (input.feature) {
    // -----------------------------------------------------------------------
    case "smart_dispatch": {
      const order = input.order;
      if (!order) {
        return finish({ ok: false, data: null, error: "order_required" });
      }

      const candidates = scoreTeams(order, input.rows, input.nowMs);
      if (candidates.length === 0) {
        return finish({ ok: false, data: null, error: "no_candidates" });
      }

      const top = candidates[0];
      let chosen: Candidate = top;
      let reason = dispatchReason(top);
      let confidence = dispatchConfidence(candidates);
      let source: "rules" | "model" = "rules";
      let fallback = false;
      let error: string | undefined;

      if (mode === "gateway") {
        const st = station(String(order.station_code));
        const result = await callModel(
          dispatchPrompt({
            description: safeText.description,
            typeLabel: orderType(spec, String(order.type))?.label ?? String(order.type),
            priorityLabel: priorityValue(spec, String(order.priority)).label,
            stationName: st?.name ?? String(order.station_code),
            regionLabel: regionName(String(order.region)),
            candidates,
          }),
        );

        if (result.ok) {
          const picked = candidates.find(
            (c) => c.team_code === cleanSentence(result.json.team_code, 20),
          );
          if (picked) {
            chosen = picked;
            reason = cleanSentence(result.json.reason, 200) || dispatchReason(picked);
            confidence = cleanConfidence(result.json.confidence, confidence);
            source = "model";
          } else {
            // النموذج اقترح فريقاً غير موجود ⇒ نرفض إجابته ونعود للقواعد
            fallback = true;
            error = "model_picked_unknown_team";
          }
        } else {
          fallback = true;
          error = result.error;
        }
      }

      return finish({
        ok: true,
        source,
        fallback,
        error,
        data: {
          order_id: order.id,
          suggestion: {
            team_code: chosen.team_code,
            team_name: chosen.team_name,
            reason,
            confidence,
            score: chosen.score,
            blockers: chosen.blockers,
          },
          candidates: candidates.slice(0, 5),
          requires_confirmation: spec.ai.confirmationRequired,
        },
      });
    }

    // -----------------------------------------------------------------------
    case "priority_prediction": {
      const src = input.order ?? input.draft ?? {};
      const stationCode = String(src.station_code ?? "");
      const rule = suggestPriority({
        type: String(src.type ?? ""),
        description: safeText.description,
        station_code: stationCode,
        equipment_type: String(src.equipment_type ?? ""),
      });

      let priority = rule.priority;
      let reason = rule.reason;
      let confidence = Math.round(rule.confidence * 100) / 100;
      let source: "rules" | "model" = "rules";
      let fallback = false;
      let error: string | undefined;

      if (mode === "gateway") {
        const st = station(stationCode);
        const result = await callModel(
          priorityPrompt({
            description: safeText.description,
            typeLabel: orderType(spec, String(src.type ?? ""))?.label ?? "غير محدد",
            stationName: st?.name ?? (stationCode || "غير محددة"),
            stationType: st?.type ?? "غير معروف",
            stationStatus: st ? stationStatus(st.status).label : "غير معروفة",
            equipment: String(src.equipment_type ?? "غير محددة"),
            ruleSuggestion: rule,
          }),
        );

        if (result.ok) {
          const allowed = spec.priority.values.map((p) => p.value);
          const picked = cleanSentence(result.json.priority, 20);
          if (allowed.includes(picked)) {
            priority = picked;
            reason = cleanSentence(result.json.reason, 200) || rule.reason;
            confidence = cleanConfidence(result.json.confidence, confidence);
            source = "model";
          } else {
            fallback = true;
            error = "model_returned_invalid_priority";
          }
        } else {
          fallback = true;
          error = result.error;
        }
      }

      return finish({
        ok: true,
        source,
        fallback,
        error,
        data: {
          priority,
          label: priorityValue(spec, priority).label,
          reason,
          confidence,
          factors: rule.factors,
          rule_priority: rule.priority,
          requires_confirmation: spec.ai.confirmationRequired,
        },
      });
    }

    // -----------------------------------------------------------------------
    case "delay_prediction": {
      const items = atRiskOrders(input.rows, input.nowMs);
      let summary =
        items.length === 0
          ? "لا توجد أوامر معرّضة لتجاوز SLA خلال المهلة الحالية."
          : `${items.length} أمر عمل معرّض للتأخير، أعلاها خطراً ${items[0].order_id} بنسبة ${items[0].score}%.`;
      let actions = items
        .slice(0, 3)
        .map((r) => `${r.order_id}: ${r.reasons[0] ?? "متابعة عاجلة"}`);
      let source: "rules" | "model" = "rules";
      let fallback = false;
      let error: string | undefined;

      if (mode === "gateway" && items.length > 0) {
        const result = await callModel(delayPrompt(items));
        if (result.ok) {
          const modelSummary = cleanSentence(result.json.summary, 400);
          const modelActions = cleanActions(result.json.actions);
          if (modelSummary) {
            summary = modelSummary;
            if (modelActions.length > 0) actions = modelActions;
            source = "model";
          } else {
            fallback = true;
            error = "model_returned_empty_summary";
          }
        } else {
          fallback = true;
          error = result.error;
        }
      }

      return finish({
        ok: true,
        source,
        fallback,
        error,
        data: { summary, actions, items },
      });
    }

    // -----------------------------------------------------------------------
    case "workload_balancing": {
      const moves = rebalancePlan(input.rows, input.nowMs);
      const loads = loadSummary(input.rows, input.nowMs);

      let summary =
        moves.length === 0
          ? "الأحمال متوازنة حالياً: لا فريق يتجاوز طاقته الاستيعابية."
          : `${moves.length} نقلة مقترحة لتخفيف الضغط عن ${new Set(moves.map((m) => m.from_team)).size} فريق.`;
      let actions = moves.slice(0, 3).map((m) => `${m.order_id}: ${m.from_team} ← ${m.to_team}`);
      let source: "rules" | "model" = "rules";
      let fallback = false;
      let error: string | undefined;

      if (mode === "gateway") {
        const result = await callModel(balancePrompt({ moves, loads }));
        if (result.ok) {
          const modelSummary = cleanSentence(result.json.summary, 400);
          if (modelSummary) {
            summary = modelSummary;
            const modelActions = cleanActions(result.json.actions);
            if (modelActions.length > 0) actions = modelActions;
            source = "model";
          } else {
            fallback = true;
            error = "model_returned_empty_summary";
          }
        } else {
          fallback = true;
          error = result.error;
        }
      }

      return finish({
        ok: true,
        source,
        fallback,
        error,
        data: { summary, actions, moves, requires_confirmation: true },
      });
    }

    // -----------------------------------------------------------------------
    case "operations_summary": {
      const snap = liveSnapshot(input.rows, input.nowMs);
      const topAlerts = alerts(input.rows, input.nowMs).slice(0, 5);
      const numbers = [
        `إجمالي الأوامر: ${snap.total}`,
        `مفتوحة: ${snap.open}`,
        `بانتظار التوزيع: ${snap.undispatched}`,
        `تجاوزت SLA: ${snap.breached}`,
        `قريبة من التجاوز: ${snap.at_risk}`,
        `حرجة مفتوحة: ${snap.critical_open}`,
      ].join(" · ");

      let summary =
        `${numbers}. ` +
        (snap.breached > 0
          ? `الضغط الأكبر على الأوامر المتجاوزة (${snap.breached}).`
          : "لا تجاوزات SLA حالياً.");
      let actions = topAlerts.slice(0, 3).map((a) => `${a.title} — ${a.body}`);
      let source: "rules" | "model" = "rules";
      let fallback = false;
      let error: string | undefined;

      if (mode === "gateway") {
        const result = await callModel(
          summaryPrompt({
            numbers,
            alerts: topAlerts.map((a) => `- ${a.title}: ${a.body}`).join("\n"),
            loads: loadSummary(input.rows, input.nowMs),
          }),
        );
        if (result.ok) {
          const modelSummary = cleanSentence(result.json.summary, 600);
          if (modelSummary) {
            summary = modelSummary;
            const modelActions = cleanActions(result.json.actions);
            if (modelActions.length > 0) actions = modelActions;
            source = "model";
          } else {
            fallback = true;
            error = "model_returned_empty_summary";
          }
        } else {
          fallback = true;
          error = result.error;
        }
      }

      return finish({
        ok: true,
        source,
        fallback,
        error,
        data: { summary, actions, snapshot: snap as unknown as Record<string, unknown> },
      });
    }

    default:
      return finish({ ok: false, data: null, error: "unknown_feature" });
  }
}

/** وصف الميزة للعرض في الواجهة */
export function featureLabel(feature: string): string {
  return spec.ai.features.find((f) => f.key === feature)?.label ?? feature;
}
