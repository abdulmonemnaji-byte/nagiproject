// ============================================================================
// الفرق والفنيون — الأحمال والأداء
// ============================================================================
// السؤال الذي تجيب عنه هذه الشاشة: «من يستطيع أن يأخذ عملاً إضافياً الآن،
// ومن يجب ألا نُحمّله أكثر؟» ولذلك العمود الأول بعد الاسم هو الحمل مقابل
// الطاقة، لا الاسم ولا التخصص.
// ============================================================================

import Link from "next/link";
import { getSession } from "@/lib/session";
import { can } from "@/lib/rbac";
import { scopeRows } from "@/lib/query";
import { listOrders } from "@/lib/store";
import { teamLoads, technicianLoads } from "@/lib/ops";
import { technician, techniciansInTeam } from "@/lib/reference";
import { formatDuration, formatNumber } from "@/lib/format";
import {
  Badge,
  Card,
  EmptyState,
  Meter,
  PageHeader,
  SectionTitle,
  TD,
  TH,
  TableShell,
} from "@/components/ui";

export const dynamic = "force-dynamic";

export default async function TeamsPage() {
  const session = await getSession();
  const nowMs = Date.now();
  const rows = scopeRows(await listOrders(), session);

  const loads = teamLoads(rows, nowMs);
  const techs = technicianLoads(rows, nowMs);

  return (
    <>
      <PageHeader
        title="فرق التشغيل والفنيون"
        subtitle={`${formatNumber(loads.length)} فريق · ${formatNumber(
          loads.reduce((sum, l) => sum + l.members, 0),
        )} فني · الأحمال محسوبة من الأوامر المفتوحة الآن`}
        action={
          can(session.role, "export_data") ? (
            <a
              href="/api/export?entity=teams"
              className="inline-flex h-9 items-center rounded-md border border-border bg-surface px-3 text-sm font-medium text-text hover:bg-inset"
            >
              تصدير CSV
            </a>
          ) : null
        }
      />

      <section className="mb-4">
        <TableShell caption="أحمال الفرق وأدائها" minWidth={1060}>
          <thead className="bg-inset">
            <tr className="border-b border-border">
              <th scope="col" className={TH}>الفريق</th>
              <th scope="col" className={TH}>الحمل / الطاقة</th>
              <th scope="col" className={TH}>الحالة</th>
              <th scope="col" className={TH}>المنطقة</th>
              <th scope="col" className={TH}>التخصص</th>
              <th scope="col" className={TH}>الأعضاء</th>
              <th scope="col" className={TH}>منجَز</th>
              <th scope="col" className={TH}>متجاوز</th>
              <th scope="col" className={TH}>متوسط الاستجابة</th>
              <th scope="col" className={TH}>نسبة الإغلاق</th>
              <th scope="col" className={TH}>سجل الأداء</th>
            </tr>
          </thead>
          <tbody>
            {loads.map((load) => (
              <tr key={load.code} className="border-b border-border last:border-0">
                <td className={TD}>
                  <p className="font-mono text-xs font-medium text-text">{load.code}</p>
                  <p className="text-[11px] text-muted">{load.name}</p>
                </td>
                <td className={TD}>
                  <div className="min-w-32">
                    <Meter
                      percent={load.utilization}
                      tone={load.utilization > 100 ? "bad" : load.utilization >= 80 ? "warn" : "good"}
                      size="sm"
                    />
                    <span className="tabular text-[11px] text-muted">
                      {formatNumber(load.open)}/{formatNumber(load.capacity)} · {load.utilization}%
                    </span>
                  </div>
                </td>
                <td className={TD}>
                  <Badge label={load.statusLabel} tone={load.statusTone} />
                </td>
                <td className={`${TD} text-xs`}>{load.regionLabel}</td>
                <td className={`${TD} text-xs`}>{load.specialty}</td>
                <td className={`${TD} tabular text-xs`}>{formatNumber(load.members)}</td>
                <td className={`${TD} tabular text-xs`}>{formatNumber(load.completed)}</td>
                <td className={`${TD} tabular text-xs`}>
                  {load.breached > 0 ? (
                    <span className="font-medium text-bad">{formatNumber(load.breached)}</span>
                  ) : (
                    "0"
                  )}
                  {load.atRisk > 0 ? (
                    <span className="text-muted"> (+{formatNumber(load.atRisk)} قريب)</span>
                  ) : null}
                </td>
                <td className={`${TD} tabular text-xs`}>{formatDuration(load.avgResponse)}</td>
                <td className={`${TD} tabular text-xs`}>{load.closeRate}%</td>
                <td className={`${TD} tabular text-xs`}>{load.performance}%</td>
              </tr>
            ))}
          </tbody>
        </TableShell>
      </section>

      <section className="mb-4 grid gap-3 lg:grid-cols-2">
        {loads.map((load) => {
          const members = techniciansInTeam(load.code);
          return (
            <Card key={load.code}>
              <SectionTitle hint={`${load.regionLabel} · ${load.specialty}`}>
                {load.code} — أعضاء الفريق
              </SectionTitle>
              <ul className="flex flex-wrap gap-1.5">
                {members.map((member) => {
                  const stats = techs.find((t) => t.code === member.code);
                  return (
                    <li
                      key={member.code}
                      className="rounded-md border border-border px-2 py-1 text-[11px]"
                      title={`${stats?.open ?? 0} أمر مفتوح · ${stats?.completed ?? 0} منجَز`}
                    >
                      <span className="font-medium text-text">{member.name}</span>
                      <span className="text-muted"> · {member.grade}</span>
                      {stats && stats.open > 0 ? (
                        <span className="tabular text-accent"> · {stats.open} مفتوح</span>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
              <p className="mt-2 text-[11px] text-muted">
                أسماء الفنيين اصطناعية ومولّدة، ولا تمثّل موظفين حقيقيين.
              </p>
            </Card>
          );
        })}
      </section>

      <section>
        <SectionTitle hint="مرتّبون بعدد الأوامر المنجَزة">أداء الفنيين</SectionTitle>
        {techs.length === 0 ? (
          <EmptyState title="لا أوامر مسندة لفنيين في نطاقك." />
        ) : (
          <TableShell caption="أداء الفنيين" minWidth={720}>
            <thead className="bg-inset">
              <tr className="border-b border-border">
                <th scope="col" className={TH}>الفني</th>
                <th scope="col" className={TH}>الفريق</th>
                <th scope="col" className={TH}>مفتوح</th>
                <th scope="col" className={TH}>منجَز</th>
                <th scope="col" className={TH}>متجاوز</th>
                <th scope="col" className={TH}>متوسط الاستجابة</th>
                <th scope="col" className={TH}>أوامره</th>
              </tr>
            </thead>
            <tbody>
              {techs.map((tech) => (
                <tr key={tech.code} className="border-b border-border last:border-0">
                  <td className={TD}>
                    <p className="text-xs font-medium text-text">{tech.name}</p>
                    <p className="font-mono text-[11px] text-muted">
                      {tech.code} · {technician(tech.code)?.grade ?? ""}
                    </p>
                  </td>
                  <td className={`${TD} font-mono text-xs`}>{tech.team_code}</td>
                  <td className={`${TD} tabular text-xs`}>{formatNumber(tech.open)}</td>
                  <td className={`${TD} tabular text-xs`}>{formatNumber(tech.completed)}</td>
                  <td className={`${TD} tabular text-xs`}>
                    {tech.breached > 0 ? (
                      <span className="font-medium text-bad">{formatNumber(tech.breached)}</span>
                    ) : (
                      "0"
                    )}
                  </td>
                  <td className={`${TD} tabular text-xs`}>{formatDuration(tech.avgResponse)}</td>
                  <td className={TD}>
                    <Link
                      href={`/records?technician_code=${tech.code}`}
                      className="text-xs text-accent hover:underline"
                    >
                      عرض
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </TableShell>
        )}
      </section>
    </>
  );
}
