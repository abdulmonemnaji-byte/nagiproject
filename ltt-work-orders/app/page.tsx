// ============================================================================
// اللوحة التشغيلية — أول شاشة يفتحها مدير العمليات صباحاً
// ----------------------------------------------------------------------------
// مكوّن خادم: يقرأ من المخزن مباشرة بلا نداء HTTP إلى تطبيقنا نفسه.
// (نداء التطبيق لنفسه عبر الشبكة تكلفة بلا فائدة — الـ API موجود للمتصفح
//  ولأي نظام خارجي، لا لصفحاتنا الخادمية.)
//
// ترتيب الشاشة مقصود: الأرقام التي تستدعي قراراً أولاً (متأخر، حرج، بانتظار
// توزيع)، ثم الحجم، ثم التوزيعات، ثم التفاصيل.
// ============================================================================

import Link from "next/link";
import { spec } from "@/app.spec";
import { getSession } from "@/lib/session";
import { listOrders, storageExplanation, storageMode } from "@/lib/store";
import { scopeRows } from "@/lib/query";
import { can } from "@/lib/rbac";
import { isOpen, priorityValue, statusValue } from "@/lib/spec";
import { slaStatus } from "@/lib/sla";
import { station } from "@/lib/reference";
import { formatDuration, formatNumber, formatRelative } from "@/lib/format";
import {
  byHour,
  byPriority,
  byRegion,
  bySlaState,
  byType,
  computeMetrics,
  metric,
  teamLoads,
} from "@/lib/ops";
import { Badge, Card, EmptyState, LinkButton, Meter, PageHeader, SectionTitle, StatCard, TH, TD, TableShell } from "@/components/ui";
import { BarList, ChartTable, Columns, Donut } from "@/components/Charts";
import AiInsightPanel from "@/components/AiInsightPanel";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const session = await getSession();
  const nowMs = Date.now();
  const rows = scopeRows(await listOrders(), session);

  const metrics = computeMetrics(rows, nowMs);
  const loads = teamLoads(rows, nowMs);
  const openRows = rows.filter((r) => isOpen(String(r.status)));

  // أهم ما يستدعي قراراً الآن: متجاوز أو حرج بلا توزيع، مرتّب بالأقرب للتجاوز
  const attention = openRows
    .map((row) => ({ row, sla: slaStatus(row, nowMs) }))
    .filter(
      ({ row, sla }) =>
        sla.state === "breached" ||
        sla.state === "critical" ||
        (row.priority === "critical" && !row.team_code),
    )
    .sort((a, b) => a.sla.remaining - b.sla.remaining)
    .slice(0, 8);

  const undispatched = openRows.filter((r) => !r.team_code).length;

  return (
    <>
      <PageHeader
        title="اللوحة التشغيلية"
        subtitle={`${formatNumber(rows.length)} أمر عمل في النطاق · ${formatNumber(openRows.length)} مفتوح · بيانات اصطناعية`}
        action={
          <>
            <LinkButton href="/live">المراقبة اللحظية</LinkButton>
            {can(session.role, "dispatch_order") ? (
              <LinkButton href="/dispatch" variant="primary">
                مركز التوزيع ({formatNumber(undispatched)})
              </LinkButton>
            ) : null}
          </>
        }
      />

      {/* ---- الصف الأول: ما يستدعي قراراً ---- */}
      <section aria-label="مؤشرات الإلحاح" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="تجاوزت SLA"
          value={formatNumber(metric(metrics, "breached").value)}
          tone="bad"
          hint="تحتاج تصعيداً أو إعادة توزيع"
          href="/records?sla=breached"
        />
        <StatCard
          label="قريبة من تجاوز SLA"
          value={formatNumber(metric(metrics, "at_risk").value)}
          tone="warn"
          hint="استهلكت 75% أو أكثر من مهلتها"
          href="/records?sla=critical"
        />
        <StatCard
          label="حرجة مفتوحة"
          value={formatNumber(metric(metrics, "critical_open").value)}
          tone="bad"
          hint="أولوية حرجة ولم تُغلق"
          href="/records?priority=critical&assigned=no"
        />
        {/* الرابط يذهب إلى مركز التوزيع لا إلى فلتر assigned=no: الفلتر يطابق
            أيضاً الأوامر الملغاة (لا فريق لها ولا تحتاج توزيعاً)، فيعطي رقماً
            أكبر من الرقم المعروض على البطاقة. */}
        <StatCard
          label="بانتظار التوزيع"
          value={formatNumber(undispatched)}
          tone="warn"
          hint="أوامر مفتوحة بلا فريق مكلّف"
          href={can(session.role, "dispatch_order") ? "/dispatch" : "/records?assigned=no"}
        />
      </section>

      {/* ---- الصف الثاني: الحجم ودورة الحياة ---- */}
      <section aria-label="حجم العمل" className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <StatCard label="أوامر اليوم" value={formatNumber(metric(metrics, "today").value)} hint="منذ منتصف الليل" />
        <StatCard label="جديدة" value={formatNumber(metric(metrics, "new").value)} href="/records?status=new" />
        <StatCard label="موزّعة" value={formatNumber(metric(metrics, "dispatched").value)} href="/records?status=dispatched" />
        <StatCard label="قيد التنفيذ" value={formatNumber(metric(metrics, "in_progress").value)} href="/records?status=in_progress" />
        <StatCard label="مكتملة ومغلقة" value={formatNumber(metric(metrics, "completed").value)} tone="good" href="/records?status=closed" />
      </section>

      {/* ---- الصف الثالث: الجودة والزمن ---- */}
      <section aria-label="مؤشرات الأداء" className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="نسبة الإنجاز"
          value={formatNumber(metric(metrics, "completion_rate").value)}
          suffix="%"
          tone={metric(metrics, "completion_rate").value >= 60 ? "good" : "warn"}
        />
        <StatCard
          label="الالتزام بـ SLA"
          value={formatNumber(metric(metrics, "sla_compliance").value)}
          suffix="%"
          tone={metric(metrics, "sla_compliance").value >= 90 ? "good" : metric(metrics, "sla_compliance").value >= 75 ? "warn" : "bad"}
        />
        <StatCard
          label="متوسط زمن الاستجابة"
          value={formatDuration(metric(metrics, "avg_response").value)}
          hint={`على ${formatNumber(metric(metrics, "avg_response").basis)} أمر مستلَم`}
        />
        <StatCard
          label="متوسط زمن الإغلاق"
          value={formatDuration(metric(metrics, "avg_close").value)}
          hint={`على ${formatNumber(metric(metrics, "avg_close").basis)} أمر مغلق`}
        />
      </section>

      {/* ---- ما يحتاج قراراً الآن ---- */}
      <section className="mt-6">
        <SectionTitle hint="مرتّبة بالأقرب إلى تجاوز المهلة">يحتاج قراراً الآن</SectionTitle>
        {attention.length === 0 ? (
          <EmptyState
            title="لا شيء متأخر ولا حرج بلا توزيع."
            hint="كل الأوامر المفتوحة داخل مهلها. هذه هي الحالة التي نريدها."
          />
        ) : (
          <TableShell caption="أوامر تحتاج قراراً" minWidth={760}>
            <thead className="bg-inset">
              <tr className="border-b border-border">
                <th scope="col" className={TH}>الأمر</th>
                <th scope="col" className={TH}>المحطة</th>
                <th scope="col" className={TH}>الأولوية</th>
                <th scope="col" className={TH}>الحالة</th>
                <th scope="col" className={TH}>الفريق</th>
                <th scope="col" className={TH}>SLA</th>
              </tr>
            </thead>
            <tbody>
              {attention.map(({ row, sla }) => {
                const st = statusValue(spec, String(row.status));
                const p = priorityValue(spec, String(row.priority));
                return (
                  <tr key={row.id} className="border-b border-border last:border-0">
                    <td className={TD}>
                      <Link href={`/records/${row.id}`} className="font-mono text-xs text-accent hover:underline">
                        {row.id}
                      </Link>
                    </td>
                    <td className={TD}>
                      <span className="text-xs">
                        {station(String(row.station_code))?.name ?? String(row.station_code)}
                      </span>
                    </td>
                    <td className={TD}>
                      <Badge label={p.label} tone={p.tone} />
                    </td>
                    <td className={TD}>
                      <Badge label={st.label} tone={st.tone} />
                    </td>
                    <td className={`${TD} text-xs`}>
                      {row.team_code ? String(row.team_code) : "— بلا فريق"}
                    </td>
                    <td className={TD}>
                      <div className="min-w-32">
                        <Meter percent={sla.percent} tone={sla.tone} size="sm" />
                        <span className="tabular text-[11px] text-muted">
                          {sla.percent}% · {formatDuration(sla.remaining)}
                        </span>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </TableShell>
        )}
      </section>

      {/* ---- التوزيعات ---- */}
      <section className="mt-6 grid gap-3 lg:grid-cols-2">
        <Card>
          <SectionTitle hint="كل الأوامر في النطاق">التوزيع حسب المنطقة</SectionTitle>
          <BarList data={byRegion(rows)} />
          <ChartTable caption="التوزيع حسب المنطقة" data={byRegion(rows)} />
        </Card>

        <Card>
          <SectionTitle hint="الأكثر تكراراً أولاً">التوزيع حسب نوع العطل</SectionTitle>
          <BarList data={byType(rows).slice(0, 7)} />
          <ChartTable caption="التوزيع حسب نوع العطل" data={byType(rows)} />
        </Card>

        <Card>
          <SectionTitle>التوزيع حسب الأولوية</SectionTitle>
          <Donut data={byPriority(rows)} centerLabel="أمر عمل" centerValue={formatNumber(rows.length)} />
          <ChartTable caption="التوزيع حسب الأولوية" data={byPriority(rows)} />
        </Card>

        <Card>
          <SectionTitle hint="محسوبة لحظياً من محرك SLA">حالة SLA</SectionTitle>
          <Donut
            data={bySlaState(rows, nowMs)}
            centerLabel="متجاوز"
            centerValue={formatNumber(metric(metrics, "breached").value)}
          />
          <ChartTable caption="حالة SLA" data={bySlaState(rows, nowMs)} />
        </Card>
      </section>

      {/* ---- النبض الزمني ---- */}
      <section className="mt-3">
        <Card>
          <SectionTitle hint="آخر 24 ساعة">نبض الإنشاء</SectionTitle>
          <Columns data={byHour(rows, nowMs)} />
        </Card>
      </section>

      {/* ---- حالة الفرق ---- */}
      <section className="mt-3">
        <Card>
          <SectionTitle
            hint="الحمل مقابل الطاقة الاستيعابية"
            action={
              <Link href="/teams" className="text-xs font-medium text-accent hover:underline">
                كل التفاصيل
              </Link>
            }
          >
            حالة الفرق الآن
          </SectionTitle>

          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {loads.map((load) => (
              <div key={load.code} className="rounded-md border border-border p-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-xs font-medium text-text" title={load.name}>
                    {load.code} · {load.specialty}
                  </span>
                  <Badge label={load.statusLabel} tone={load.statusTone} />
                </div>
                <p className="mt-1 text-[11px] text-muted">
                  {load.regionLabel} · {formatNumber(load.members)} فني
                </p>
                <div className="mt-2">
                  <Meter
                    percent={load.utilization}
                    tone={load.utilization > 100 ? "bad" : load.utilization >= 80 ? "warn" : "good"}
                    size="sm"
                  />
                  <p className="tabular mt-1 text-[11px] text-muted">
                    {formatNumber(load.open)}/{formatNumber(load.capacity)} مفتوح ·{" "}
                    {load.breached > 0 ? (
                      <span className="text-bad">{formatNumber(load.breached)} متجاوز</span>
                    ) : (
                      "لا تجاوزات"
                    )}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </Card>
      </section>

      {/* ---- الذكاء الاصطناعي ---- */}
      {can(session.role, "run_ai") ? (
        <section className="mt-6 grid gap-3 lg:grid-cols-2">
          <AiInsightPanel
            feature="operations_summary"
            title="الملخص التشغيلي الذكي"
            cta="أنشئ ملخص اليوم"
            hint="يقرأ الأرقام والتنبيهات ويقترح قرارات"
          />
          <AiInsightPanel
            feature="delay_prediction"
            title="التنبؤ بالتأخير"
            cta="اكشف الأوامر المعرّضة للتأخير"
            hint="قبل تجاوز SLA لا بعده"
          />
        </section>
      ) : null}

      {/* ---- شريط شفافية ---- */}
      <p className="mt-6 text-xs text-muted">
        وضع التخزين: <span className="font-medium">{storageMode()}</span> — {storageExplanation()} · آخر
        حساب: {formatRelative(new Date(nowMs).toISOString(), nowMs)}
      </p>
    </>
  );
}
