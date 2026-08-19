// ============================================================================
// المراقبة اللحظية
// ----------------------------------------------------------------------------
// أول تحميل يأتي من الخادم (لا شاشة فارغة أثناء الانتظار)، ثم يتولّى مكوّن
// LiveMonitor التحديث بالاستقصاء. الخريطة والفرق تُبنى في الخادم أيضاً.
// ============================================================================

import { spec } from "@/app.spec";
import { getSession } from "@/lib/session";
import { ROLES } from "@/lib/rbac";
import { scopeRows } from "@/lib/query";
import { listHistory, listOrders } from "@/lib/store";
import { isOpen } from "@/lib/spec";
import { slaStatus } from "@/lib/sla";
import { stations, stationStatus } from "@/lib/reference";
import { alerts, liveSnapshot } from "@/lib/ops";
import { Card, PageHeader } from "@/components/ui";
import LiveMonitor from "@/components/LiveMonitor";
import OpsMap, { type MapPoint } from "@/components/OpsMap";

export const dynamic = "force-dynamic";

export default async function LivePage() {
  const session = await getSession();
  const nowMs = Date.now();
  const rows = scopeRows(await listOrders(), session);
  const history = await listHistory();

  const initial = {
    snapshot: liveSnapshot(rows, nowMs),
    alerts: alerts(rows, nowMs).slice(0, 25),
    escalated: [] as string[],
    recent_changes: history
      .slice(-15)
      .reverse()
      .map((h) => ({
        work_order_id: h.work_order_id,
        to_status: h.to_status,
        at: h.at,
        actor_role: h.actor_role,
        note: h.note,
      })),
  };

  // نقاط الخريطة: محطة واحدة لكل نقطة، مع أسوأ حالة SLA عليها
  const points: MapPoint[] = stations().map((st) => {
    const mine = rows.filter((r) => String(r.station_code) === st.code && isOpen(String(r.status)));
    const states = mine.map((r) => slaStatus(r, nowMs).state);
    const status = stationStatus(st.status);
    return {
      code: st.code,
      name: st.name,
      regionLabel: spec.regions.find((r) => r.code === st.region)?.name ?? st.region,
      lat: st.lat,
      lng: st.lng,
      open: mine.length,
      breached: states.filter((s) => s === "breached").length,
      atRisk: states.filter((s) => s === "warning" || s === "critical").length,
      stationStatus: status.label,
      stationTone: status.tone,
    };
  });

  const statusLabels = Object.fromEntries(spec.status.values.map((s) => [s.value, s.label]));
  const roleLabels = Object.fromEntries(ROLES.map((r) => [r.role, r.label]));

  return (
    <>
      <PageHeader
        title="المراقبة اللحظية"
        subtitle="تنبيهات SLA، الأوامر الحرجة، والخريطة التشغيلية — مع تصعيد تلقائي لكل تجاوز"
      />

      <LiveMonitor initial={initial} statusLabels={statusLabels} roleLabels={roleLabels} />

      <div className="mt-3">
        <Card>
          <OpsMap points={points} />
        </Card>
      </div>
    </>
  );
}
