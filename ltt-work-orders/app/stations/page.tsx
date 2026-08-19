// ============================================================================
// المحطات والراديو
// ============================================================================
// الشاشة مبنية حول سؤالين: أي محطة متوقفة الآن، وأي محطة تُستهلك فيها موارد
// الصيانة بلا نهاية (الأعطال المتكررة: ثلاثة أوامر أو أكثر خلال أسبوع).
//
// المحطة المتكررة الأعطال ليست مشكلة صيانة بل مشكلة قرار — استبدال معدة أو
// معالجة تغذية كهربائية — ولذلك تُعلَّم بصرياً هنا لا في تقرير شهري.
// ============================================================================

import Link from "next/link";
import { getSession } from "@/lib/session";
import { can } from "@/lib/rbac";
import { scopeRows } from "@/lib/query";
import { listOrders } from "@/lib/store";
import { stationStats } from "@/lib/ops";
import { station, stationStatus } from "@/lib/reference";
import { formatNumber, formatRelative } from "@/lib/format";
import { spec } from "@/app.spec";
import {
  Badge,
  Card,
  PageHeader,
  SectionTitle,
  StatCard,
  TD,
  TH,
  TableShell,
} from "@/components/ui";

export const dynamic = "force-dynamic";

export default async function StationsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const regionFilter = typeof params.region === "string" ? params.region : "";

  const session = await getSession();
  const nowMs = Date.now();
  const rows = scopeRows(await listOrders(), session);

  let stats = stationStats(rows, nowMs);
  if (regionFilter) stats = stats.filter((s) => s.region === regionFilter);

  const down = stats.filter((s) => s.status === "down").length;
  const degraded = stats.filter((s) => s.status === "degraded").length;
  const repeated = stats.filter((s) => s.repeated).length;
  const openTotal = stats.reduce((sum, s) => sum + s.open, 0);

  return (
    <>
      <PageHeader
        title="المحطات والراديو"
        subtitle={`${formatNumber(stats.length)} محطة${regionFilter ? " في المنطقة المختارة" : ""} · ${formatNumber(openTotal)} أمر مفتوح`}
        action={
          can(session.role, "export_data") ? (
            <a
              href="/api/export?entity=stations"
              className="inline-flex h-9 items-center rounded-md border border-border bg-surface px-3 text-sm font-medium text-text hover:bg-inset"
            >
              تصدير CSV
            </a>
          ) : null
        }
      />

      <section className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="متوقفة" value={formatNumber(down)} tone={down > 0 ? "bad" : "good"} />
        <StatCard label="بقدرة محدودة" value={formatNumber(degraded)} tone={degraded > 0 ? "warn" : "good"} />
        <StatCard
          label="أعطال متكررة"
          value={formatNumber(repeated)}
          tone={repeated > 0 ? "warn" : "good"}
          hint="3 أوامر أو أكثر في أسبوع"
        />
        <StatCard label="أوامر مفتوحة" value={formatNumber(openTotal)} />
      </section>

      <nav className="mb-4 flex flex-wrap items-center gap-1.5 no-print" aria-label="تصفية حسب المنطقة">
        <Link
          href="/stations"
          className={`rounded-md border px-2.5 py-1 text-xs ${
            regionFilter
              ? "border-border bg-surface text-body hover:bg-inset"
              : "border-accent/30 bg-accent/10 font-medium text-accent"
          }`}
        >
          كل المناطق
        </Link>
        {spec.regions.map((region) => (
          <Link
            key={region.code}
            href={`/stations?region=${region.code}`}
            className={`rounded-md border px-2.5 py-1 text-xs ${
              regionFilter === region.code
                ? "border-accent/30 bg-accent/10 font-medium text-accent"
                : "border-border bg-surface text-body hover:bg-inset"
            }`}
          >
            {region.name}
          </Link>
        ))}
      </nav>

      <TableShell caption="قائمة المحطات" minWidth={980}>
        <thead className="bg-inset">
          <tr className="border-b border-border">
            <th scope="col" className={TH}>كود المحطة</th>
            <th scope="col" className={TH}>الاسم</th>
            <th scope="col" className={TH}>المنطقة</th>
            <th scope="col" className={TH}>النوع</th>
            <th scope="col" className={TH}>الحالة</th>
            <th scope="col" className={TH}>الأجهزة</th>
            <th scope="col" className={TH}>مفتوح</th>
            <th scope="col" className={TH}>إجمالي</th>
            <th scope="col" className={TH}>متجاوز</th>
            <th scope="col" className={TH}>آخر أمر</th>
          </tr>
        </thead>
        <tbody>
          {stats.map((stat) => {
            const ref = station(stat.code);
            const status = stationStatus(stat.status);
            return (
              <tr
                key={stat.code}
                className={`border-b border-border last:border-0 ${stat.repeated ? "bg-warn/5" : ""}`}
              >
                <td className={TD}>
                  <Link
                    href={`/records?station_code=${stat.code}`}
                    className="font-mono text-xs font-medium text-accent hover:underline"
                  >
                    {stat.code}
                  </Link>
                  {stat.repeated ? (
                    <span className="ms-1 text-[10px] font-medium text-warn">أعطال متكررة</span>
                  ) : null}
                </td>
                <td className={`${TD} text-xs`}>{stat.name}</td>
                <td className={`${TD} text-xs`}>{stat.regionLabel}</td>
                <td className={`${TD} text-xs`}>{stat.type}</td>
                <td className={TD}>
                  <Badge label={status.label} tone={status.tone} />
                </td>
                <td className={`${TD} text-[11px] text-muted`}>
                  {(ref?.equipment ?? []).join(" · ")}
                </td>
                <td className={`${TD} tabular text-xs`}>{formatNumber(stat.open)}</td>
                <td className={`${TD} tabular text-xs`}>{formatNumber(stat.total)}</td>
                <td className={`${TD} tabular text-xs`}>
                  {stat.breached > 0 ? (
                    <span className="font-medium text-bad">{formatNumber(stat.breached)}</span>
                  ) : (
                    "0"
                  )}
                </td>
                <td className={`${TD} whitespace-nowrap text-[11px] text-muted`}>
                  {stat.lastOrderAt ? formatRelative(stat.lastOrderAt, nowMs) : "—"}
                </td>
              </tr>
            );
          })}
        </tbody>
      </TableShell>

      <div className="mt-4">
        <Card>
          <SectionTitle hint="مرتّبة بعدد الأوامر">أكثر المحطات استهلاكاً للموارد</SectionTitle>
          <ol className="flex flex-col gap-1.5">
            {stats.slice(0, 8).map((stat, index) => (
              <li key={stat.code} className="flex flex-wrap items-center gap-2 text-xs">
                <span className="tabular w-5 font-mono text-muted">{index + 1}.</span>
                <Link href={`/records?station_code=${stat.code}`} className="font-medium text-accent hover:underline">
                  {stat.code}
                </Link>
                <span className="text-body">{stat.name}</span>
                <span className="tabular ms-auto text-muted">
                  {formatNumber(stat.total)} أمر · {formatNumber(stat.open)} مفتوح
                </span>
              </li>
            ))}
          </ol>
        </Card>
      </div>
    </>
  );
}
