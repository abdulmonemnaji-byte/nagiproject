"use client";

// ============================================================================
// المراقبة اللحظية
// ----------------------------------------------------------------------------
// التحديث بالاستقصاء (polling) كل 20 ثانية، وليس WebSocket. القرار صريح:
// لوحة عمليات داخلية بعشرات المستخدمين لا تحتاج اتصالاً دائماً، والاستقصاء
// يعمل على أي استضافة بلا خادم حالة. ما دون 20 ثانية لا يضيف معلومة لمشرف
// بشري ويضاعف الحمل بلا مقابل.
//
// التسمية على الشاشة صادقة: «تحديث كل 20 ثانية» لا «لحظي». والمستخدم يرى
// عدّاداً تنازلياً وزر إيقاف، فلا يفاجئه تغيّر الأرقام تحت يده.
//
// نبضة هذا المكوّن هي أيضاً ما يشغّل التصعيد التلقائي في الخادم — انظر
// app/api/live/route.ts.
// ============================================================================

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Badge, Button, Card, EmptyState, Notice, SectionTitle, StatCard } from "@/components/ui";
import { toneClasses, type Tone } from "@/lib/spec";

const INTERVAL_MS = 20_000;

interface Snapshot {
  generated_at: string;
  total: number;
  open: number;
  undispatched: number;
  breached: number;
  at_risk: number;
  critical_open: number;
  alerts: number;
}

interface Alert {
  id: string;
  tone: Tone;
  event: string;
  title: string;
  body: string;
  order_id: string;
  at: string;
}

interface Change {
  work_order_id: string;
  to_status: string;
  at: string;
  actor_role: string;
  note: string;
}

interface LivePayload {
  snapshot: Snapshot;
  alerts: Alert[];
  escalated: string[];
  recent_changes: Change[];
}

export default function LiveMonitor({
  initial,
  statusLabels,
  roleLabels,
}: {
  initial: LivePayload;
  statusLabels: Record<string, string>;
  roleLabels: Record<string, string>;
}) {
  const router = useRouter();
  const [data, setData] = useState<LivePayload>(initial);
  const [running, setRunning] = useState(true);
  const [countdown, setCountdown] = useState(INTERVAL_MS / 1000);
  const [error, setError] = useState<string | null>(null);
  const [escalatedNotice, setEscalatedNotice] = useState<string[]>([]);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/live", { cache: "no-store" });
      if (!res.ok) {
        setError("تعذّر التحديث — سنعيد المحاولة.");
        return;
      }
      const body = (await res.json()) as LivePayload;
      setData(body);
      setError(null);
      if (body.escalated.length > 0) {
        setEscalatedNotice(body.escalated);
        // تغيّرت بيانات على الخادم: نحدّث بقية الشاشة أيضاً
        router.refresh();
      }
    } catch {
      setError("تعذّر الاتصال بالخادم.");
    }
  }, [router]);

  useEffect(() => {
    if (!running) return;
    const tick = setInterval(() => {
      setCountdown((prev) => {
        if (prev <= 1) {
          void load();
          return INTERVAL_MS / 1000;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(tick);
  }, [running, load]);

  const snap = data.snapshot;

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Badge
          label={running ? `تحديث بعد ${countdown} ث` : "التحديث موقوف"}
          tone={running ? "good" : "muted"}
        />
        <Button size="sm" variant="ghost" onClick={() => setRunning((prev) => !prev)}>
          {running ? "أوقف التحديث" : "شغّل التحديث"}
        </Button>
        <Button
          size="sm"
          variant="ghost"
          onClick={() => {
            setCountdown(INTERVAL_MS / 1000);
            void load();
          }}
        >
          حدّث الآن
        </Button>
        <span className="text-[11px] text-muted">
          استقصاء كل {INTERVAL_MS / 1000} ثانية — ليس WebSocket، والتسمية صادقة عن قصد.
        </span>
      </div>

      {error ? (
        <div className="mb-3">
          <Notice tone="warn">{error}</Notice>
        </div>
      ) : null}

      {escalatedNotice.length > 0 ? (
        <div className="mb-3">
          <Notice tone="bad" title="تصعيد تلقائي">
            صُعِّدت الأوامر التالية لتجاوزها SLA: {escalatedNotice.join(" · ")}
          </Notice>
        </div>
      ) : null}

      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <StatCard label="مفتوحة" value={String(snap.open)} hint={`من ${snap.total} أمر`} />
        <StatCard
          label="بانتظار التوزيع"
          value={String(snap.undispatched)}
          tone={snap.undispatched > 0 ? "warn" : "good"}
        />
        <StatCard label="تجاوزت SLA" value={String(snap.breached)} tone={snap.breached > 0 ? "bad" : "good"} />
        <StatCard label="قريبة من التجاوز" value={String(snap.at_risk)} tone={snap.at_risk > 0 ? "warn" : "good"} />
        <StatCard
          label="حرجة مفتوحة"
          value={String(snap.critical_open)}
          tone={snap.critical_open > 0 ? "bad" : "good"}
        />
      </section>

      <div className="mt-3 grid gap-3 lg:grid-cols-2">
        <Card>
          <SectionTitle hint="مرتّبة بالإلحاح">التنبيهات ({data.alerts.length})</SectionTitle>
          {data.alerts.length === 0 ? (
            <EmptyState title="لا تنبيهات الآن." hint="لا تجاوزات ولا أوامر حرجة بلا توزيع." />
          ) : (
            <ul className="thin-scroll flex max-h-[26rem] flex-col gap-2 overflow-y-auto">
              {data.alerts.map((alert) => (
                <li key={alert.id} className="rounded-md border border-border p-2.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`inline-flex rounded-full border px-1.5 py-0.5 text-[10px] ${toneClasses(alert.tone)}`}
                    >
                      {alert.event}
                    </span>
                    <Link
                      href={`/records/${alert.order_id}`}
                      className="font-mono text-[11px] text-accent hover:underline"
                    >
                      {alert.order_id}
                    </Link>
                  </div>
                  <p className="mt-1 text-xs font-medium text-text">{alert.title}</p>
                  <p className="text-[11px] text-body">{alert.body}</p>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card>
          <SectionTitle hint="آخر 15 انتقالاً">آخر التحديثات</SectionTitle>
          {data.recent_changes.length === 0 ? (
            <EmptyState title="لا تحديثات بعد." />
          ) : (
            <ul className="flex flex-col gap-1.5">
              {data.recent_changes.map((change, index) => (
                <li
                  key={`${change.work_order_id}-${change.at}-${index}`}
                  className="flex flex-wrap items-center gap-2 border-b border-border pb-1.5 text-xs last:border-0"
                >
                  <Link
                    href={`/records/${change.work_order_id}`}
                    className="font-mono text-[11px] text-accent hover:underline"
                  >
                    {change.work_order_id}
                  </Link>
                  <span className="font-medium text-text">
                    {statusLabels[change.to_status] ?? change.to_status}
                  </span>
                  <span className="text-muted">
                    {change.actor_role === "system"
                      ? "النظام"
                      : (roleLabels[change.actor_role] ?? change.actor_role)}
                  </span>
                  <span className="ms-auto text-[10px] text-muted">
                    {new Date(change.at).toLocaleTimeString("ar-LY-u-nu-latn", {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}
