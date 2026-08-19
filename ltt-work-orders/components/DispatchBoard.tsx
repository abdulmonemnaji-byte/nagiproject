"use client";

// ============================================================================
// مركز التوزيع — سحب وإفلات + اقتراح آلي
// ----------------------------------------------------------------------------
// الشاشة عمودان: طابور الأوامر غير الموزّعة (مرتّب بالأولوية ثم بأقل وقت
// متبقٍ)، ومسارات الفرق مع حمل كل فريق مقابل طاقته.
//
// السحب والإفلات ليس الطريق الوحيد: كل بطاقة تحمل قائمة «وزّع إلى» وزراً،
// لأن السحب بالفأرة غير متاح لمستخدم لوحة المفاتيح أو قارئ الشاشة. الوظيفة
// نفسها بمسارين — لا ميزة حصرية للفأرة.
//
// الإفلات على فريق فوق طاقته أو خارج الخدمة يرفضه الخادم برسالة واضحة،
// وتظهر خانة «تجاوز صريح» عند الحاجة الحقيقية لذلك.
// ============================================================================

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Badge, Button, EmptyState, Meter, Notice, SectionTitle, selectClass } from "@/components/ui";
import type { Tone } from "@/lib/spec";

export interface QueueOrder {
  id: string;
  priority: string;
  priorityLabel: string;
  priorityTone: Tone;
  typeLabel: string;
  stationName: string;
  stationCode: string;
  region: string;
  regionLabel: string;
  description: string;
  slaPercent: number;
  slaRemaining: number;
  slaTone: Tone;
  slaStage: string;
  createdAt: string;
}

export interface Lane {
  code: string;
  name: string;
  region: string;
  regionLabel: string;
  specialty: string;
  statusLabel: string;
  statusTone: Tone;
  open: number;
  capacity: number;
  utilization: number;
  breached: number;
  dispatchable: boolean;
}

interface Suggestion {
  team_code: string;
  team_name: string;
  reason: string;
  confidence: number;
}

export default function DispatchBoard({
  queue,
  lanes,
  canRunAi,
}: {
  queue: QueueOrder[];
  lanes: Lane[];
  canRunAi: boolean;
}) {
  const router = useRouter();
  const [dragging, setDragging] = useState<string | null>(null);
  const [hoverLane, setHoverLane] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [override, setOverride] = useState(false);
  const [message, setMessage] = useState<{ tone: Tone; text: string } | null>(null);
  const [suggestions, setSuggestions] = useState<Record<string, Suggestion>>({});
  const [suggesting, setSuggesting] = useState<string | null>(null);
  const [picked, setPicked] = useState<Record<string, string>>({});

  async function dispatch(orderId: string, teamCode: string, fromAi: boolean) {
    setBusy(orderId);
    setMessage(null);
    try {
      const res = await fetch("/api/dispatch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          order_id: orderId,
          team_code: teamCode,
          reason: fromAi ? "اعتماد اقتراح الذكاء الاصطناعي" : "توزيع من مركز التوزيع",
          from_ai_suggestion: fromAi,
          override,
        }),
      });
      const body = (await res.json().catch(() => ({}))) as { message?: string };
      if (!res.ok) {
        setMessage({ tone: "bad", text: body.message ?? "تعذّر التوزيع." });
        return;
      }
      setMessage({ tone: "good", text: body.message ?? "تم التوزيع." });
      router.refresh();
    } finally {
      setBusy(null);
      setDragging(null);
      setHoverLane(null);
    }
  }

  async function suggest(orderId: string) {
    setSuggesting(orderId);
    try {
      const res = await fetch("/api/ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ feature: "smart_dispatch", order_id: orderId }),
      });
      const body = (await res.json()) as {
        data: { suggestion: Suggestion } | null;
        message?: string;
      };
      if (body.data?.suggestion) {
        setSuggestions((prev) => ({ ...prev, [orderId]: body.data!.suggestion }));
        setPicked((prev) => ({ ...prev, [orderId]: body.data!.suggestion.team_code }));
      } else {
        setMessage({ tone: "bad", text: body.message ?? "لا اقتراح متاح." });
      }
    } finally {
      setSuggesting(null);
    }
  }

  const lanesByRegion = lanes.reduce<Record<string, Lane[]>>((acc, lane) => {
    acc[lane.regionLabel] = acc[lane.regionLabel] ?? [];
    acc[lane.regionLabel].push(lane);
    return acc;
  }, {});

  return (
    <div>
      {message ? (
        <div className="mb-3">
          <Notice tone={message.tone}>{message.text}</Notice>
        </div>
      ) : null}

      <label className="mb-3 flex items-center gap-2 text-xs text-body">
        <input
          type="checkbox"
          className="h-4 w-4"
          checked={override}
          onChange={(event) => setOverride(event.target.checked)}
        />
        تجاوز صريح لموانع الإسناد (فريق فوق طاقته أو خارج الخدمة) — يُسجَّل في سجل التدقيق
      </label>

      <div className="grid gap-3 lg:grid-cols-[minmax(320px,420px)_1fr]">
        {/* ---- طابور الأوامر ---- */}
        <div>
          <SectionTitle hint="الأولوية أولاً، ثم أقل وقت متبقٍ">
            بانتظار التوزيع ({queue.length})
          </SectionTitle>

          {queue.length === 0 ? (
            <EmptyState
              title="لا أوامر بانتظار التوزيع"
              hint="كل أمر مفتوح لديه فريق مكلّف. هذه هي الحالة التي نريدها في بداية الوردية."
            />
          ) : (
            <ul className="thin-scroll flex max-h-[70vh] flex-col gap-2 overflow-y-auto pe-1">
              {queue.map((order) => {
                const suggestion = suggestions[order.id];
                return (
                  <li
                    key={order.id}
                    draggable
                    onDragStart={() => setDragging(order.id)}
                    onDragEnd={() => {
                      setDragging(null);
                      setHoverLane(null);
                    }}
                    className={`cursor-grab rounded-lg bg-surface p-3 shadow-card transition ${
                      dragging === order.id ? "opacity-50" : ""
                    }`}
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        href={`/records/${order.id}`}
                        className="font-mono text-xs font-medium text-accent hover:underline"
                      >
                        {order.id}
                      </Link>
                      <Badge label={order.priorityLabel} tone={order.priorityTone} />
                      <Badge label={order.typeLabel} tone="muted" />
                    </div>

                    <p className="mt-1.5 text-xs font-medium text-text">{order.stationName}</p>
                    <p className="line-clamp-2 text-[11px] text-body">{order.description}</p>

                    <div className="mt-2">
                      <Meter percent={order.slaPercent} tone={order.slaTone} size="sm" />
                      <p className="tabular mt-1 text-[11px] text-muted">
                        {order.slaStage} · استُهلك {order.slaPercent}% ·{" "}
                        {order.slaRemaining >= 0
                          ? `يتبقى ${order.slaRemaining} د`
                          : `متأخر ${Math.abs(order.slaRemaining)} د`}
                      </p>
                    </div>

                    {suggestion ? (
                      <div className="mt-2 rounded-md border border-accent/30 bg-accent/5 p-2">
                        <p className="text-[11px] font-medium text-text">
                          مقترح: {suggestion.team_name} · ثقة{" "}
                          {Math.round(suggestion.confidence * 100)}%
                        </p>
                        <p className="mt-0.5 text-[11px] text-muted">{suggestion.reason}</p>
                      </div>
                    ) : null}

                    {/* مسار متاح للوحة المفاتيح — نفس وظيفة السحب */}
                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      <label htmlFor={`assign-${order.id}`} className="sr-only">
                        وزّع {order.id} إلى فريق
                      </label>
                      <select
                        id={`assign-${order.id}`}
                        className={`${selectClass} h-8 max-w-44 text-xs`}
                        value={picked[order.id] ?? ""}
                        onChange={(event) =>
                          setPicked((prev) => ({ ...prev, [order.id]: event.target.value }))
                        }
                      >
                        <option value="">وزّع إلى…</option>
                        {lanes.map((lane) => (
                          <option key={lane.code} value={lane.code}>
                            {lane.code} · {lane.specialty} · {lane.open}/{lane.capacity}
                          </option>
                        ))}
                      </select>

                      <Button
                        size="sm"
                        disabled={busy === order.id || !picked[order.id]}
                        onClick={() =>
                          dispatch(
                            order.id,
                            picked[order.id],
                            suggestion?.team_code === picked[order.id],
                          )
                        }
                      >
                        وزّع
                      </Button>

                      {canRunAi ? (
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={suggesting === order.id}
                          onClick={() => suggest(order.id)}
                        >
                          {suggesting === order.id ? "…" : "اقترح"}
                        </Button>
                      ) : null}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* ---- مسارات الفرق ---- */}
        <div>
          <SectionTitle hint="أفلت البطاقة على الفريق، أو استخدم قائمة «وزّع إلى»">
            الفرق حسب المنطقة
          </SectionTitle>

          <div className="flex flex-col gap-4">
            {Object.entries(lanesByRegion).map(([region, regionLanes]) => (
              <div key={region}>
                <p className="mb-1.5 font-mono text-[11px] uppercase tracking-wide text-muted">
                  {region}
                </p>
                <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                  {regionLanes.map((lane) => (
                    <div
                      key={lane.code}
                      onDragOver={(event) => {
                        event.preventDefault();
                        setHoverLane(lane.code);
                      }}
                      onDragLeave={() => setHoverLane(null)}
                      onDrop={(event) => {
                        event.preventDefault();
                        if (dragging) {
                          const fromAi = suggestions[dragging]?.team_code === lane.code;
                          dispatch(dragging, lane.code, fromAi);
                        }
                      }}
                      className={`rounded-lg bg-surface p-3 shadow-card transition ${
                        hoverLane === lane.code ? "drop-target" : ""
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate text-xs font-semibold text-text" title={lane.name}>
                            {lane.code} · {lane.specialty}
                          </p>
                          <p className="text-[11px] text-muted">{lane.name}</p>
                        </div>
                        <Badge label={lane.statusLabel} tone={lane.statusTone} />
                      </div>

                      <div className="mt-2">
                        <Meter
                          percent={lane.utilization}
                          tone={
                            lane.utilization > 100 ? "bad" : lane.utilization >= 80 ? "warn" : "good"
                          }
                          size="sm"
                        />
                        <p className="tabular mt-1 text-[11px] text-muted">
                          {lane.open}/{lane.capacity} مفتوح · {lane.utilization}%
                          {lane.breached > 0 ? (
                            <span className="text-bad"> · {lane.breached} متجاوز</span>
                          ) : null}
                        </p>
                      </div>

                      {!lane.dispatchable ? (
                        <p className="mt-1.5 text-[11px] font-medium text-bad">
                          غير قابل للإسناد بحالته الحالية — يحتاج تجاوزاً صريحاً.
                        </p>
                      ) : null}
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
