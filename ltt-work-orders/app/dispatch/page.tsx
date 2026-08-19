// ============================================================================
// مركز توزيع أوامر العمل
// ----------------------------------------------------------------------------
// الشاشة التي يجلس عليها الموزّع طول الوردية. تُبنى في الخادم: الطابور
// مرتّب بـ dispatchRank (الأولوية أولاً ثم أقل وقت متبقٍ)، والأحمال محسوبة
// من نفس محرك المؤشرات الذي تستخدمه اللوحة والتقارير.
//
// الصلاحية تُفحص هنا وفي الخادم معاً: من لا يملك dispatch_order لا يرى
// الشاشة أصلاً، ولو استدعى /api/dispatch مباشرة يحصل على 403.
// ============================================================================

import { getSession } from "@/lib/session";
import { can } from "@/lib/rbac";
import { scopeRows } from "@/lib/query";
import { listOrders } from "@/lib/store";
import { spec } from "@/app.spec";
import { isUndispatched, orderType, priorityValue } from "@/lib/spec";
import { dispatchRank, slaStatus, STAGE_LABEL } from "@/lib/sla";
import { isDispatchable, regionName, station } from "@/lib/reference";
import { teamLoads } from "@/lib/ops";
import { formatNumber } from "@/lib/format";
import { Notice, PageHeader, StatCard } from "@/components/ui";
import DispatchBoard, { type Lane, type QueueOrder } from "@/components/DispatchBoard";
import AiInsightPanel from "@/components/AiInsightPanel";

export const dynamic = "force-dynamic";

export default async function DispatchPage() {
  const session = await getSession();
  const nowMs = Date.now();
  const rows = scopeRows(await listOrders(), session);

  if (!can(session.role, "dispatch_order")) {
    return (
      <>
        <PageHeader title="مركز التوزيع" />
        <Notice tone="bad">
          دورك الحالي لا يملك صلاحية التوزيع. بدّل الدور من الشريط العلوي إلى «موزّع أوامر
          العمل» أو «مدير العمليات» لتجربة هذه الشاشة.
        </Notice>
      </>
    );
  }

  const queue: QueueOrder[] = rows
    .filter((row) => isUndispatched(row))
    .sort((a, b) => dispatchRank(b, nowMs) - dispatchRank(a, nowMs))
    .map((row) => {
      const sla = slaStatus(row, nowMs);
      const priority = priorityValue(spec, String(row.priority));
      const st = station(String(row.station_code));
      return {
        id: row.id,
        priority: String(row.priority),
        priorityLabel: priority.label,
        priorityTone: priority.tone,
        typeLabel: orderType(spec, String(row.type))?.label ?? String(row.type),
        stationName: st?.name ?? String(row.station_code),
        stationCode: String(row.station_code),
        region: String(row.region),
        regionLabel: regionName(String(row.region)),
        description: String(row.description),
        slaPercent: sla.percent,
        slaRemaining: sla.remaining,
        slaTone: sla.tone,
        slaStage: STAGE_LABEL[sla.stage],
        createdAt: String(row.created_at),
      };
    });

  const lanes: Lane[] = teamLoads(rows, nowMs).map((load) => ({
    code: load.code,
    name: load.name,
    region: load.region,
    regionLabel: load.regionLabel,
    specialty: load.specialty,
    statusLabel: load.statusLabel,
    statusTone: load.statusTone,
    open: load.open,
    capacity: load.capacity,
    utilization: load.utilization,
    breached: load.breached,
    dispatchable: isDispatchable(load.status),
  }));

  const overloaded = lanes.filter((l) => l.utilization > 100).length;
  const available = lanes.filter((l) => l.dispatchable && l.open < l.capacity).length;
  const critical = queue.filter((q) => q.priority === "critical").length;
  const late = queue.filter((q) => q.slaRemaining < 0).length;

  return (
    <>
      <PageHeader
        title="مركز توزيع أوامر العمل"
        subtitle="اسحب الأمر وأفلته على الفريق، أو استخدم القائمة — والاقتراح الآلي يبقى اقتراحاً حتى تعتمده"
      />

      <section className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="بانتظار التوزيع" value={formatNumber(queue.length)} tone={queue.length > 0 ? "warn" : "good"} />
        <StatCard label="حرجة في الطابور" value={formatNumber(critical)} tone={critical > 0 ? "bad" : "good"} />
        <StatCard label="تجاوزت مهلة التوزيع" value={formatNumber(late)} tone={late > 0 ? "bad" : "good"} />
        <StatCard
          label="فرق لديها سعة"
          value={`${formatNumber(available)}/${formatNumber(lanes.length)}`}
          tone={available === 0 ? "bad" : "good"}
          hint={overloaded > 0 ? `${formatNumber(overloaded)} فريق فوق طاقته` : "لا فريق فوق طاقته"}
        />
      </section>

      <DispatchBoard queue={queue} lanes={lanes} canRunAi={can(session.role, "run_ai")} />

      {can(session.role, "run_ai") ? (
        <section className="mt-6 grid gap-3 lg:grid-cols-2">
          <AiInsightPanel
            feature="workload_balancing"
            title="موازنة أحمال الفرق"
            cta="اقترح خطة إعادة توازن"
            hint="ينقل أوامر لم تُستلم بعد فقط"
          />
          <AiInsightPanel
            feature="delay_prediction"
            title="ما سيتأخر قريباً"
            cta="اكشف الأوامر المعرّضة للتأخير"
            hint="قبل تجاوز SLA لا بعده"
          />
        </section>
      ) : null}
    </>
  );
}
