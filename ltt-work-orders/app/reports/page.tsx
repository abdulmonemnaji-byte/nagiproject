// ============================================================================
// التقارير والتحليلات
// ============================================================================
// عشرة مؤشرات أداء + خمسة تقارير، كلها محسوبة من نفس دوال lib/ops.ts التي
// تغذّي اللوحة و/api/summary. الرقم في التقرير هو نفسه الرقم على الشاشة —
// وهذا شرط لأي اجتماع مؤشرات لا يتحوّل إلى جدال عن الأرقام.
//
// الفترة الزمنية تُقرأ من العنوان (days)، فالتقرير قابل للمشاركة كرابط.
// «تصدير PDF» هنا هو زر الطباعة: الصفحة تحمل تنسيق طباعة في globals.css.
// ============================================================================

import Link from "next/link";
import { getSession } from "@/lib/session";
import { can } from "@/lib/rbac";
import { scopeRows } from "@/lib/query";
import { listAssignments, listOrders } from "@/lib/store";
import {
  byPriority,
  byRegion,
  bySlaState,
  byStatus,
  byType,
  kpis,
  stationStats,
  teamLoads,
  technicianLoads,
} from "@/lib/ops";
import { formatDuration, formatNumber } from "@/lib/format";
import {
  Badge,
  Card,
  EmptyState,
  Meter,
  Notice,
  PageHeader,
  SectionTitle,
  StatCard,
  TD,
  TH,
  TableShell,
} from "@/components/ui";
import { BarList, ChartTable, Donut } from "@/components/Charts";

export const dynamic = "force-dynamic";

const RANGES = [
  { value: "", label: "كل الفترات" },
  { value: "1", label: "24 ساعة" },
  { value: "7", label: "أسبوع" },
  { value: "30", label: "شهر" },
];

export default async function ReportsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const daysRaw = typeof params.days === "string" ? Number.parseInt(params.days, 10) : NaN;
  const days = Number.isFinite(daysRaw) && daysRaw > 0 ? Math.min(daysRaw, 365) : null;

  const session = await getSession();
  if (!can(session.role, "view_reports")) {
    return (
      <>
        <PageHeader title="التقارير" />
        <Notice tone="bad">دورك الحالي لا يملك صلاحية عرض التقارير.</Notice>
      </>
    );
  }

  const nowMs = Date.now();
  const all = scopeRows(await listOrders(), session);
  const rows = days ? all.filter((r) => Date.parse(String(r.created_at)) >= nowMs - days * 86400000) : all;

  const performance = kpis(rows, nowMs);
  const loads = teamLoads(rows, nowMs);
  const techs = technicianLoads(rows, nowMs);
  const stats = stationStats(rows, nowMs).filter((s) => s.total > 0);
  const assignments = await listAssignments();

  const aiAssignments = assignments.filter((a) => a.from_ai_suggestion).length;
  const reassignments = assignments.filter((a) => a.is_reassignment).length;

  const exportQuery = days ? `?days=${days}` : "";

  return (
    <>
      <PageHeader
        title="التقارير والتحليلات"
        subtitle={`${formatNumber(rows.length)} أمر عمل في نطاق التقرير${days ? ` · آخر ${days} يوم` : ""}`}
        action={
          <>
            {can(session.role, "export_data") ? (
              <>
                <a
                  href={`/api/export${exportQuery}`}
                  className="inline-flex h-9 items-center rounded-md border border-border bg-surface px-3 text-sm font-medium text-text hover:bg-inset"
                >
                  تصدير أوامر العمل
                </a>
                <a
                  href="/api/export?entity=teams"
                  className="inline-flex h-9 items-center rounded-md border border-border bg-surface px-3 text-sm font-medium text-text hover:bg-inset"
                >
                  تصدير الفرق
                </a>
              </>
            ) : null}
          </>
        }
      />

      <nav className="mb-4 flex flex-wrap items-center gap-1.5 no-print" aria-label="الفترة الزمنية">
        {RANGES.map((range) => {
          const active = (range.value === "" && !days) || String(days ?? "") === range.value;
          return (
            <Link
              key={range.value}
              href={range.value ? `/reports?days=${range.value}` : "/reports"}
              className={`rounded-md border px-2.5 py-1 text-xs ${
                active
                  ? "border-accent/30 bg-accent/10 font-medium text-accent"
                  : "border-border bg-surface text-body hover:bg-inset"
              }`}
            >
              {range.label}
            </Link>
          );
        })}
      </nav>

      {/* ---- مؤشرات الأداء العشرة ---- */}
      <section aria-label="مؤشرات الأداء" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {performance.map((kpi) => (
          <StatCard
            key={kpi.key}
            label={kpi.label}
            value={
              kpi.suffix === " د" ? formatDuration(kpi.value).replace("متأخر ", "") : formatNumber(kpi.value)
            }
            suffix={kpi.suffix === " د" ? "" : kpi.suffix}
            hint={kpi.hint}
            tone={kpi.tone}
          />
        ))}
      </section>

      {/* ---- تقرير SLA ---- */}
      <section className="mt-6 grid gap-3 lg:grid-cols-2">
        <Card>
          <SectionTitle hint="محسوبة لحظياً لكل أمر">تقرير SLA</SectionTitle>
          <Donut
            data={bySlaState(rows, nowMs)}
            centerLabel="أمر عمل"
            centerValue={formatNumber(rows.length)}
          />
          <ChartTable caption="تقرير SLA" data={bySlaState(rows, nowMs)} />
        </Card>

        <Card>
          <SectionTitle>توزيع أوامر العمل</SectionTitle>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <p className="mb-2 font-mono text-[11px] uppercase text-muted">حسب المنطقة</p>
              <BarList data={byRegion(rows)} />
            </div>
            <div>
              <p className="mb-2 font-mono text-[11px] uppercase text-muted">حسب الحالة</p>
              <BarList data={byStatus(rows)} />
            </div>
          </div>
        </Card>

        <Card>
          <SectionTitle hint="الأكثر تكراراً أولاً">حسب نوع العطل</SectionTitle>
          <BarList data={byType(rows)} />
          <ChartTable caption="حسب نوع العطل" data={byType(rows)} />
        </Card>

        <Card>
          <SectionTitle>حسب الأولوية</SectionTitle>
          <Donut data={byPriority(rows)} centerLabel="أمر" centerValue={formatNumber(rows.length)} />
          <ChartTable caption="حسب الأولوية" data={byPriority(rows)} />
        </Card>
      </section>

      {/* ---- أداء الفرق ---- */}
      <section className="mt-6">
        <SectionTitle hint="مرتّبة بنسبة الاستغلال">تقرير أداء الفرق</SectionTitle>
        <TableShell caption="أداء الفرق" minWidth={900}>
          <thead className="bg-inset">
            <tr className="border-b border-border">
              <th scope="col" className={TH}>الفريق</th>
              <th scope="col" className={TH}>الاستغلال</th>
              <th scope="col" className={TH}>مفتوح</th>
              <th scope="col" className={TH}>منجَز</th>
              <th scope="col" className={TH}>متجاوز</th>
              <th scope="col" className={TH}>متوسط الاستجابة</th>
              <th scope="col" className={TH}>نسبة الإغلاق</th>
              <th scope="col" className={TH}>الأداء التاريخي</th>
            </tr>
          </thead>
          <tbody>
            {[...loads]
              .sort((a, b) => b.utilization - a.utilization)
              .map((load) => (
                <tr key={load.code} className="border-b border-border last:border-0">
                  <td className={TD}>
                    <span className="font-mono text-xs font-medium text-text">{load.code}</span>
                    <span className="text-[11px] text-muted"> · {load.specialty}</span>
                  </td>
                  <td className={TD}>
                    <div className="min-w-28">
                      <Meter
                        percent={load.utilization}
                        tone={load.utilization > 100 ? "bad" : load.utilization >= 80 ? "warn" : "good"}
                        size="sm"
                      />
                      <span className="tabular text-[11px] text-muted">{load.utilization}%</span>
                    </div>
                  </td>
                  <td className={`${TD} tabular text-xs`}>{formatNumber(load.open)}</td>
                  <td className={`${TD} tabular text-xs`}>{formatNumber(load.completed)}</td>
                  <td className={`${TD} tabular text-xs`}>{formatNumber(load.breached)}</td>
                  <td className={`${TD} tabular text-xs`}>{formatDuration(load.avgResponse)}</td>
                  <td className={`${TD} tabular text-xs`}>{load.closeRate}%</td>
                  <td className={`${TD} tabular text-xs`}>{load.performance}%</td>
                </tr>
              ))}
          </tbody>
        </TableShell>
      </section>

      {/* ---- الأعطال المتكررة ---- */}
      <section className="mt-6 grid gap-3 lg:grid-cols-2">
        <Card>
          <SectionTitle hint="3 أوامر أو أكثر خلال أسبوع">تقرير الأعطال المتكررة</SectionTitle>
          {stats.filter((s) => s.repeated).length === 0 ? (
            <EmptyState title="لا محطات ذات أعطال متكررة في هذه الفترة." />
          ) : (
            <ul className="flex flex-col gap-1.5">
              {stats
                .filter((s) => s.repeated)
                .slice(0, 10)
                .map((stat) => (
                  <li key={stat.code} className="flex flex-wrap items-center gap-2 text-xs">
                    <Link
                      href={`/records?station_code=${stat.code}`}
                      className="font-mono font-medium text-accent hover:underline"
                    >
                      {stat.code}
                    </Link>
                    <span className="text-body">{stat.name}</span>
                    <Badge label={`${formatNumber(stat.total)} أمر`} tone="warn" />
                    {stat.breached > 0 ? (
                      <Badge label={`${formatNumber(stat.breached)} متجاوز`} tone="bad" />
                    ) : null}
                  </li>
                ))}
            </ul>
          )}
        </Card>

        <Card>
          <SectionTitle hint="من سجل الإسنادات">تقرير التوزيع وإعادة التوزيع</SectionTitle>
          <dl className="flex flex-col gap-2 text-xs">
            <div className="flex justify-between gap-2">
              <dt className="text-muted">إجمالي عمليات الإسناد</dt>
              <dd className="tabular font-medium text-text">{formatNumber(assignments.length)}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-muted">إعادة توزيع</dt>
              <dd className="tabular font-medium text-text">{formatNumber(reassignments)}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-muted">إسناد باعتماد اقتراح آلي</dt>
              <dd className="tabular font-medium text-text">
                {formatNumber(aiAssignments)}
                <span className="text-muted">
                  {" "}
                  ({assignments.length === 0 ? 0 : Math.round((aiAssignments / assignments.length) * 100)}%)
                </span>
              </dd>
            </div>
          </dl>
          <p className="mt-3 text-[11px] leading-relaxed text-muted">
            نسبة الإسناد الآلي المعتمد مؤشر على جودة محرك الاقتراح: إن كانت منخفضة جداً فالمحرك
            لا يُقنع الموزّعين، وإن كانت 100% فالمراجعة البشرية صارت شكلية. الرقم المفيد بينهما.
          </p>
        </Card>
      </section>

      {/* ---- أداء الفنيين ---- */}
      <section className="mt-6">
        <SectionTitle hint="أعلى إنجازاً أولاً">تقرير أداء الفنيين</SectionTitle>
        {techs.length === 0 ? (
          <EmptyState title="لا بيانات فنيين في هذه الفترة." />
        ) : (
          <TableShell caption="أداء الفنيين" minWidth={620}>
            <thead className="bg-inset">
              <tr className="border-b border-border">
                <th scope="col" className={TH}>الفني</th>
                <th scope="col" className={TH}>الفريق</th>
                <th scope="col" className={TH}>مفتوح</th>
                <th scope="col" className={TH}>منجَز</th>
                <th scope="col" className={TH}>متجاوز</th>
                <th scope="col" className={TH}>متوسط الاستجابة</th>
              </tr>
            </thead>
            <tbody>
              {techs.slice(0, 20).map((tech) => (
                <tr key={tech.code} className="border-b border-border last:border-0">
                  <td className={`${TD} text-xs`}>
                    {tech.name} <span className="font-mono text-[11px] text-muted">{tech.code}</span>
                  </td>
                  <td className={`${TD} font-mono text-xs`}>{tech.team_code}</td>
                  <td className={`${TD} tabular text-xs`}>{formatNumber(tech.open)}</td>
                  <td className={`${TD} tabular text-xs`}>{formatNumber(tech.completed)}</td>
                  <td className={`${TD} tabular text-xs`}>{formatNumber(tech.breached)}</td>
                  <td className={`${TD} tabular text-xs`}>{formatDuration(tech.avgResponse)}</td>
                </tr>
              ))}
            </tbody>
          </TableShell>
        )}
      </section>

      <p className="mt-6 text-xs text-muted no-print">
        لتصدير هذا التقرير PDF: استخدم طباعة المتصفح (Ctrl+P) واختر «حفظ كـ PDF» — الصفحة
        تحمل تنسيق طباعة يخفي عناصر التحكم.
      </p>
    </>
  );
}
