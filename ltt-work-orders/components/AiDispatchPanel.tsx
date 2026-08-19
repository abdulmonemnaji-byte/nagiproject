"use client";

// ============================================================================
// لوحة التوزيع الذكي لأمر عمل واحد
// ----------------------------------------------------------------------------
// هذه اللوحة هي المكان الذي تصبح فيه جملة «لا إسناد آلي بلا تأكيد بشري»
// شيئاً ملموساً:
//
//   • زر «اقترح» يستدعي محرك القواعد (ومعه النموذج إن وُجد مفتاح) ولا يكتب شيئاً.
//   • الاقتراح يُعرض مع أسبابه ودرجة ثقته وموانعه، وبجانبه بقية المرشّحين.
//   • «اعتمد الاقتراح» ينفّذ إسناداً موسوماً بأنه جاء من اقتراح آلي.
//   • «ارفض» يسجّل الرفض في سجل التدقيق — فنعرف لاحقاً كم مرة أخطأ المحرك.
//   • وفي كل الأحوال يبقى التوزيع اليدوي متاحاً بلا مرور على الاقتراح.
// ============================================================================

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  Badge,
  Button,
  Card,
  Confidence,
  Meter,
  Notice,
  SectionTitle,
  Skeleton,
  selectClass,
} from "@/components/ui";

interface Candidate {
  team_code: string;
  team_name: string;
  score: number;
  reasons: string[];
  blockers: string[];
  open: number;
  capacity: number;
  utilization: number;
  specialty: string;
  region: string;
  statusLabel: string;
}

interface DispatchAi {
  ok: boolean;
  mode: string;
  source: "rules" | "model";
  fallback: boolean;
  latency_ms: number;
  error?: string;
  notice: string;
  data: {
    suggestion: {
      team_code: string;
      team_name: string;
      reason: string;
      confidence: number;
      score: number;
      blockers: string[];
    };
    candidates: Candidate[];
  } | null;
}

export default function AiDispatchPanel({
  orderId,
  currentTeam,
  teams,
  canRunAi,
  canDispatch,
  isReassignment,
}: {
  orderId: string;
  currentTeam: string;
  teams: { code: string; label: string }[];
  canRunAi: boolean;
  canDispatch: boolean;
  isReassignment: boolean;
}) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [ai, setAi] = useState<DispatchAi | null>(null);
  const [manualTeam, setManualTeam] = useState("");
  const [reason, setReason] = useState("");
  const [override, setOverride] = useState(false);
  const [message, setMessage] = useState<{ tone: "good" | "bad"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  async function suggest() {
    setLoading(true);
    setMessage(null);
    try {
      const res = await fetch("/api/ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ feature: "smart_dispatch", order_id: orderId }),
      });
      const body = (await res.json()) as DispatchAi & { message?: string };
      if (!res.ok) {
        setMessage({ tone: "bad", text: body.message ?? "تعذّر تشغيل الاقتراح." });
        return;
      }
      setAi(body);
      if (body.data) setManualTeam(body.data.suggestion.team_code);
    } catch {
      setMessage({ tone: "bad", text: "تعذّر الاتصال بالخادم." });
    } finally {
      setLoading(false);
    }
  }

  async function dispatch(teamCode: string, fromAi: boolean) {
    if (!teamCode) {
      setMessage({ tone: "bad", text: "اختر فريقاً أولاً." });
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch("/api/dispatch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          order_id: orderId,
          team_code: teamCode,
          reason: reason.trim(),
          from_ai_suggestion: fromAi,
          override,
        }),
      });
      const body = (await res.json()) as { message?: string };
      if (!res.ok) {
        setMessage({ tone: "bad", text: body.message ?? "تعذّر التوزيع." });
        return;
      }
      setMessage({ tone: "good", text: body.message ?? "تم التوزيع." });
      setAi(null);
      setReason("");
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function rejectSuggestion() {
    if (!ai?.data) return;
    setBusy(true);
    try {
      await fetch(`/api/records/${orderId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "ai_decision",
          accepted: false,
          suggestion: {
            feature: "smart_dispatch",
            value: ai.data.suggestion.team_code,
            label: ai.data.suggestion.team_name,
            reason: ai.data.suggestion.reason,
            confidence: ai.data.suggestion.confidence,
            mode: ai.mode,
          },
        }),
      });
      setMessage({ tone: "good", text: "تم تسجيل رفض الاقتراح في سجل التدقيق." });
      setAi(null);
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  const suggestion = ai?.data?.suggestion;

  return (
    <Card>
      <SectionTitle hint={isReassignment ? "إعادة توزيع تحتاج سبباً" : "توزيع أولي"}>
        {isReassignment ? "إعادة التوزيع" : "التوزيع"}
      </SectionTitle>

      {!canDispatch ? (
        <Notice tone="muted">
          دورك الحالي لا يملك صلاحية {isReassignment ? "إعادة التوزيع" : "التوزيع"}. الخادم
          سيرفض الطلب أيضاً، لا الواجهة وحدها.
        </Notice>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            {canRunAi ? (
              <Button variant="ghost" onClick={suggest} disabled={loading || busy}>
                {loading ? "جارٍ الحساب…" : "اقترح الفريق الأنسب"}
              </Button>
            ) : null}
            {ai ? (
              <>
                <Badge
                  label={ai.source === "model" ? "نموذج لغوي فوق القواعد" : "قواعد محلية"}
                  tone={ai.source === "model" ? "info" : "muted"}
                />
                {ai.fallback ? <Badge label="رجوع إلى القواعد" tone="warn" title={ai.error} /> : null}
                <span className="font-mono text-[11px] text-muted">{ai.latency_ms}ms</span>
              </>
            ) : null}
          </div>

          {loading ? (
            <div className="mt-3 flex flex-col gap-2">
              <Skeleton className="h-16 w-full" />
              <Skeleton className="h-3 w-2/3" />
            </div>
          ) : null}

          {suggestion ? (
            <div className="mt-3 rounded-md border border-accent/30 bg-accent/5 p-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-semibold text-text">
                  {suggestion.team_name}
                </span>
                <Badge label={suggestion.team_code} tone="info" />
                <Confidence value={suggestion.confidence} />
                <span className="tabular font-mono text-[11px] text-muted">
                  درجة القواعد {suggestion.score}/100
                </span>
              </div>

              <p className="mt-1.5 text-xs leading-relaxed text-body">
                <span className="font-medium text-text">السبب: </span>
                {suggestion.reason}
              </p>

              {suggestion.blockers.length > 0 ? (
                <p className="mt-1.5 text-xs font-medium text-bad">
                  موانع: {suggestion.blockers.join(" · ")} — يحتاج تجاوزاً صريحاً.
                </p>
              ) : null}

              <div className="mt-3 flex flex-wrap items-center gap-2">
                <Button
                  onClick={() => dispatch(suggestion.team_code, true)}
                  disabled={busy || (isReassignment && reason.trim().length < 5)}
                  title={
                    isReassignment && reason.trim().length < 5
                      ? "اكتب سبب إعادة التوزيع أولاً"
                      : undefined
                  }
                >
                  اعتمد الاقتراح
                </Button>
                <Button variant="ghost" onClick={rejectSuggestion} disabled={busy}>
                  ارفض وسجّل السبب
                </Button>
              </div>
            </div>
          ) : null}

          {ai?.data?.candidates && ai.data.candidates.length > 1 ? (
            <details className="mt-3">
              <summary className="cursor-pointer text-xs font-medium text-accent">
                بقية المرشّحين ({ai.data.candidates.length - 1}) وأسباب ترتيبهم
              </summary>
              <ul className="mt-2 flex flex-col gap-2">
                {ai.data.candidates.slice(1).map((candidate) => (
                  <li key={candidate.team_code} className="rounded-md border border-border p-2">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-medium text-text">{candidate.team_name}</span>
                      <Badge label={candidate.statusLabel} tone="muted" />
                      <span className="tabular font-mono text-[11px] text-muted">
                        {candidate.score}/100
                      </span>
                      <button
                        type="button"
                        className="ms-auto text-[11px] font-medium text-accent hover:underline"
                        onClick={() => setManualTeam(candidate.team_code)}
                      >
                        اختر هذا بدلاً منه
                      </button>
                    </div>
                    <div className="mt-1.5 max-w-56">
                      <Meter
                        percent={candidate.utilization}
                        tone={candidate.utilization > 100 ? "bad" : "info"}
                        size="sm"
                      />
                    </div>
                    <p className="mt-1 text-[11px] text-muted">
                      {candidate.reasons.slice(0, 3).join(" · ")}
                    </p>
                  </li>
                ))}
              </ul>
            </details>
          ) : null}

          {/* التوزيع اليدوي — متاح دائماً بلا مرور على الاقتراح */}
          <div className="mt-4 grid gap-2 border-t border-border pt-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1">
              <label htmlFor="manual-team" className="text-[11px] text-muted">
                الفريق
              </label>
              <select
                id="manual-team"
                className={selectClass}
                value={manualTeam}
                onChange={(event) => setManualTeam(event.target.value)}
              >
                <option value="">اختر فريقاً…</option>
                {teams
                  .filter((t) => t.code !== currentTeam)
                  .map((t) => (
                    <option key={t.code} value={t.code}>
                      {t.label}
                    </option>
                  ))}
              </select>
            </div>

            <div className="flex flex-col gap-1">
              <label htmlFor="dispatch-reason" className="text-[11px] text-muted">
                السبب {isReassignment ? "(مطلوب)" : "(اختياري)"}
              </label>
              <input
                id="dispatch-reason"
                className="h-9 w-full rounded-md border border-border bg-surface px-3 text-sm text-text"
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                placeholder={isReassignment ? "مثال: الفريق الأول مشغول بعطل حرج" : "توزيع أولي"}
                maxLength={200}
              />
            </div>

            <label className="flex items-center gap-2 text-xs text-body sm:col-span-2">
              <input
                type="checkbox"
                className="h-4 w-4"
                checked={override}
                onChange={(event) => setOverride(event.target.checked)}
              />
              تجاوز الموانع (فريق فوق طاقته أو خارج الخدمة) — يُسجَّل في التدقيق
            </label>

            <div className="sm:col-span-2">
              <Button
                onClick={() => dispatch(manualTeam, false)}
                disabled={busy || !manualTeam || (isReassignment && reason.trim().length < 5)}
              >
                {isReassignment ? "أعد التوزيع يدوياً" : "وزّع يدوياً"}
              </Button>
            </div>
          </div>
        </>
      )}

      {message ? (
        <div className="mt-3">
          <Notice tone={message.tone === "good" ? "good" : "bad"}>{message.text}</Notice>
        </div>
      ) : null}

      {ai ? <p className="mt-2 text-[11px] text-muted">{ai.notice}</p> : null}
    </Card>
  );
}
