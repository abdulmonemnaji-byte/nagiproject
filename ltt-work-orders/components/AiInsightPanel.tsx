"use client";

// ============================================================================
// لوحة الاستبصار الذكي — الملخص التشغيلي، التنبؤ بالتأخير، موازنة الأحمال
// ----------------------------------------------------------------------------
// ثلاث قواعد تظهر في كل مخرَج على هذه اللوحة، لأنها مكتوبة في المكوّن نفسه
// لا في وثيقة:
//   1) المصدر ظاهر: «قواعد محلية» أو «نموذج لغوي» — والمستخدم يعرف الفرق.
//   2) السبب ظاهر: لا رقم بلا تفسير.
//   3) لا تنفيذ آلي: اللوحة تقترح، والتنفيذ يحتاج نقرة في مكانه الصحيح.
//
// وإن فشل المزوّد، تظهر نتيجة القواعد مع شارة «رجوع إلى القواعد» بدل خطأ.
// ============================================================================

import { useState } from "react";
import Link from "next/link";
import { Badge, Button, Card, Notice, SectionTitle, Skeleton } from "@/components/ui";

type Feature = "operations_summary" | "delay_prediction" | "workload_balancing";

interface RiskItem {
  order_id: string;
  score: number;
  level: string;
  reasons: string[];
  remaining: number;
}

interface Move {
  order_id: string;
  order_priority: string;
  from_team: string;
  from_team_name: string;
  to_team: string;
  to_team_name: string;
  reason: string;
}

interface AiResponse {
  ok: boolean;
  mode: string;
  source: "rules" | "model";
  fallback: boolean;
  latency_ms: number;
  error?: string;
  notice: string;
  data: {
    summary?: string;
    actions?: string[];
    items?: RiskItem[];
    moves?: Move[];
  } | null;
}

export default function AiInsightPanel({
  feature,
  title,
  cta,
  hint,
}: {
  feature: Feature;
  title: string;
  cta: string;
  hint: string;
}) {
  const [state, setState] = useState<"idle" | "loading" | "done" | "error">("idle");
  const [result, setResult] = useState<AiResponse | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  async function run() {
    setState("loading");
    setMessage(null);
    try {
      const res = await fetch("/api/ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ feature }),
      });
      const body = (await res.json()) as AiResponse & { message?: string };

      if (!res.ok) {
        setMessage(body.message ?? "تعذّر تشغيل الميزة.");
        setState("error");
        return;
      }
      setResult(body);
      setState("done");
    } catch {
      setMessage("تعذّر الاتصال بالخادم.");
      setState("error");
    }
  }

  const data = result?.data;

  return (
    <Card>
      <SectionTitle hint={hint}>{title}</SectionTitle>

      <div className="flex flex-wrap items-center gap-2">
        <Button onClick={run} disabled={state === "loading"}>
          {state === "loading" ? "جارٍ التحليل…" : cta}
        </Button>
        {result ? (
          <>
            <Badge
              label={result.source === "model" ? "نموذج لغوي" : "قواعد محلية"}
              tone={result.source === "model" ? "info" : "muted"}
              title={
                result.source === "model"
                  ? "صياغة النموذج فوق حساب القواعد"
                  : "لا مفتاح نموذج: النتيجة من قواعد التشغيل وحدها"
              }
            />
            {result.fallback ? (
              <Badge label="رجوع إلى القواعد" tone="warn" title={result.error} />
            ) : null}
            <span className="font-mono text-[11px] text-muted">{result.latency_ms}ms</span>
          </>
        ) : null}
      </div>

      {state === "loading" ? (
        <div className="mt-3 flex flex-col gap-2">
          <Skeleton className="h-3 w-full" />
          <Skeleton className="h-3 w-4/5" />
          <Skeleton className="h-3 w-2/3" />
        </div>
      ) : null}

      {state === "error" ? (
        <div className="mt-3">
          <Notice tone="bad">{message}</Notice>
        </div>
      ) : null}

      {state === "done" && data ? (
        <div className="mt-3 flex flex-col gap-3">
          <p className="text-sm leading-relaxed text-text">{data.summary}</p>

          {data.actions && data.actions.length > 0 ? (
            <ul className="flex flex-col gap-1.5">
              {data.actions.map((action, index) => (
                <li key={index} className="flex gap-2 text-xs text-body">
                  <span className="font-mono text-muted">{index + 1}.</span>
                  <span>{action}</span>
                </li>
              ))}
            </ul>
          ) : null}

          {data.items && data.items.length > 0 ? (
            <div className="thin-scroll max-h-64 overflow-y-auto rounded-md border border-border">
              <table className="w-full text-xs">
                <caption className="sr-only">الأوامر المعرّضة للتأخير</caption>
                <thead className="bg-inset">
                  <tr>
                    <th className="px-2 py-1.5 text-start font-mono text-[10px] text-muted">الأمر</th>
                    <th className="px-2 py-1.5 text-start font-mono text-[10px] text-muted">الخطر</th>
                    <th className="px-2 py-1.5 text-start font-mono text-[10px] text-muted">المتبقي</th>
                    <th className="px-2 py-1.5 text-start font-mono text-[10px] text-muted">السبب الأول</th>
                  </tr>
                </thead>
                <tbody>
                  {data.items.map((item) => (
                    <tr key={item.order_id} className="border-t border-border">
                      <td className="px-2 py-1.5">
                        <Link href={`/records/${item.order_id}`} className="font-mono text-accent hover:underline">
                          {item.order_id}
                        </Link>
                      </td>
                      <td className="tabular px-2 py-1.5 font-medium text-text">
                        {item.score}% · {item.level}
                      </td>
                      <td className="tabular px-2 py-1.5 text-body">{item.remaining} د</td>
                      <td className="px-2 py-1.5 text-body">{item.reasons[0]}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}

          {data.moves && data.moves.length > 0 ? (
            <ul className="flex flex-col gap-2">
              {data.moves.map((move) => (
                <li key={`${move.order_id}-${move.to_team}`} className="rounded-md border border-border p-2">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <Link href={`/records/${move.order_id}`} className="font-mono text-accent hover:underline">
                      {move.order_id}
                    </Link>
                    <Badge label={move.order_priority} tone="muted" />
                    <span className="text-body">
                      {move.from_team_name} ← {move.to_team_name}
                    </span>
                    <Link
                      href={`/records/${move.order_id}`}
                      className="ms-auto text-[11px] font-medium text-accent hover:underline"
                    >
                      راجِع ونفّذ يدوياً
                    </Link>
                  </div>
                  <p className="mt-1 text-[11px] leading-relaxed text-muted">{move.reason}</p>
                </li>
              ))}
            </ul>
          ) : null}

          <p className="text-[11px] text-muted">{result?.notice}</p>
        </div>
      ) : null}
    </Card>
  );
}
