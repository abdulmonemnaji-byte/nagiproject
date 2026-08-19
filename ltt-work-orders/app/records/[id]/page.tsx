// ============================================================================
// شاشة أمر عمل واحد — كل ما يخصّه في مكان واحد
// ----------------------------------------------------------------------------
// الترتيب مقصود: الحالة وSLA أولاً (ما يقلق المشرف)، ثم التوزيع (ما يفعله)،
// ثم الإجراءات، ثم المسار الزمني (ما حدث)، ثم البيانات الكاملة.
//
// params تصل كوعد (Promise) في هذه النسخة من Next.js — لذلك await.
// ============================================================================

import Link from "next/link";
import { notFound } from "next/navigation";
import { spec } from "@/app.spec";
import { getSession } from "@/lib/session";
import { can, canSeeOrder, roleLabel } from "@/lib/rbac";
import { getOrder, listAssignments, listHistory } from "@/lib/store";
import { cleanId } from "@/lib/validate";
import { slaStatus, slaTargets, STAGE_LABEL } from "@/lib/sla";
import { orderType, priorityValue, statusValue } from "@/lib/spec";
import { fieldOptions, optionLabel, station, stationStatus, team, technician, techniciansInTeam, teams, regionName } from "@/lib/reference";
import { formatDateTime, formatDuration, formatNumber } from "@/lib/format";
import { availableActions } from "@/lib/workflow";
import { Badge, Card, EmptyState, Meter, PageHeader, SectionTitle, TD, TH } from "@/components/ui";
import AiDispatchPanel from "@/components/AiDispatchPanel";
import OrderActions, { type ActionOption } from "@/components/OrderActions";
import Timeline from "@/components/Timeline";

export const dynamic = "force-dynamic";

export default async function OrderPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const session = await getSession();
  const order = await getOrder(cleanId(id));

  if (!order || !canSeeOrder(session, order)) notFound();

  const nowMs = Date.now();
  const sla = slaStatus(order, nowMs);
  const targets = slaTargets(order);
  const status = statusValue(spec, String(order.status));
  const priority = priorityValue(spec, String(order.priority));
  const type = orderType(spec, String(order.type));
  const st = station(String(order.station_code));

  const history = await listHistory(order.id);
  const assignments = await listAssignments(order.id);

  const actions: ActionOption[] = availableActions(order, session).map((value) => ({
    value,
    label: statusValue(spec, value).label,
    requiresDelayReason: ["waiting_parts", "waiting_third_party"].includes(value),
  }));

  const members = techniciansInTeam(String(order.team_code)).map((t) => ({
    code: t.code,
    label: `${t.name} · ${t.grade}`,
  }));

  const teamOptions = teams().map((t) => ({
    code: t.code,
    label: `${t.code} · ${t.name} · ${t.specialty}`,
  }));

  const attachments = Array.isArray(order.attachments) ? order.attachments : [];

  // مراحل SLA الثلاث: نعرضها كلها لأن التأخير قد يحدث في أي منها
  const stages = [
    {
      key: "dispatch",
      label: "التوزيع",
      target: targets.dispatch,
      actual: order.dispatched_at
        ? Math.round(
            (Date.parse(String(order.dispatched_at)) - Date.parse(String(order.created_at))) / 60000,
          )
        : null,
    },
    {
      key: "response",
      label: "الاستجابة (الاستلام)",
      target: targets.response,
      actual: order.acknowledged_at
        ? Math.round(
            (Date.parse(String(order.acknowledged_at)) - Date.parse(String(order.created_at))) /
              60000,
          )
        : null,
    },
    {
      key: "resolve",
      label: "الإنجاز",
      target: targets.resolve,
      actual: order.completed_at
        ? Math.round(
            (Date.parse(String(order.completed_at)) - Date.parse(String(order.created_at))) / 60000,
          )
        : null,
    },
  ];

  return (
    <>
      <PageHeader
        title={`${spec.record.label} ${order.id}`}
        subtitle={`${st?.name ?? order.station_code} · ${regionName(String(order.region))} · ${type?.label ?? order.type}`}
        action={
          <Link
            href="/records"
            className="inline-flex h-9 items-center rounded-md border border-border bg-surface px-3 text-sm font-medium text-text hover:bg-inset"
          >
            رجوع للقائمة
          </Link>
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Badge label={status.label} tone={status.tone} />
        <Badge label={`أولوية ${priority.label}`} tone={priority.tone} />
        <Badge label={sla.label} tone={sla.tone} title={STAGE_LABEL[sla.stage]} />
        {order.escalated ? <Badge label="مصعَّد" tone="bad" /> : null}
        {order.reassign_count ? (
          <Badge label={`أُعيد توزيعه ${formatNumber(Number(order.reassign_count))} مرة`} tone="warn" />
        ) : null}
        <span className="text-xs text-muted">
          دورك: {roleLabel(session.role)}
        </span>
      </div>

      <div className="grid gap-3 lg:grid-cols-3">
        {/* ---- SLA ---- */}
        <Card className="lg:col-span-2">
          <SectionTitle
            hint={`الأهداف = أولوية ${priority.label} × معامل النوع ${targets.factor}`}
          >
            حالة SLA — {STAGE_LABEL[sla.stage]}
          </SectionTitle>

          <div className="mb-4">
            <Meter percent={sla.percent} tone={sla.tone} />
            <p className="tabular mt-1.5 text-xs text-body">
              استُهلك <span className="font-semibold text-text">{sla.percent}%</span> من{" "}
              {formatDuration(sla.target)} ·{" "}
              {sla.remaining >= 0 ? (
                <>
                  يتبقى <span className="font-semibold text-text">{formatDuration(sla.remaining)}</span>
                </>
              ) : (
                <span className="font-semibold text-bad">{formatDuration(sla.remaining)}</span>
              )}
              {sla.deadline ? ` · الموعد النهائي ${formatDateTime(sla.deadline)}` : ""}
            </p>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            {stages.map((stage) => {
              const met = stage.actual !== null && stage.actual <= stage.target;
              return (
                <div key={stage.key} className="rounded-md border border-border p-2.5">
                  <p className="font-mono text-[11px] uppercase text-muted">{stage.label}</p>
                  <p className="tabular mt-1 text-sm font-semibold text-text">
                    {stage.actual === null ? "—" : formatDuration(stage.actual)}
                    <span className="text-xs font-normal text-muted">
                      {" "}
                      / {formatDuration(stage.target)}
                    </span>
                  </p>
                  <p className="mt-0.5 text-[11px]">
                    {stage.actual === null ? (
                      <span className="text-muted">لم تحدث بعد</span>
                    ) : met ? (
                      <span className="text-good">داخل الهدف</span>
                    ) : (
                      <span className="text-bad">تجاوز الهدف</span>
                    )}
                  </p>
                </div>
              );
            })}
          </div>
        </Card>

        {/* ---- الطوابع ---- */}
        <Card>
          <SectionTitle>الطوابع الزمنية</SectionTitle>
          <dl className="flex flex-col gap-1.5 text-xs">
            {[
              ["الإنشاء", order.created_at],
              ["التوزيع", order.dispatched_at],
              ["الاستلام", order.acknowledged_at],
              ["بدء التنفيذ", order.started_at],
              ["الإنجاز", order.completed_at],
              ["الإغلاق", order.closed_at],
              ["آخر تحديث", order.updated_at],
            ].map(([label, value]) => (
              <div key={String(label)} className="flex justify-between gap-2">
                <dt className="text-muted">{String(label)}</dt>
                <dd className="text-body">{formatDateTime(value as string | null)}</dd>
              </div>
            ))}
          </dl>
        </Card>
      </div>

      {/* ---- التوزيع الذكي ---- */}
      <div className="mt-3 grid gap-3 lg:grid-cols-2">
        <AiDispatchPanel
          orderId={order.id}
          currentTeam={String(order.team_code ?? "")}
          teams={teamOptions}
          canRunAi={can(session.role, "run_ai")}
          canDispatch={
            order.team_code
              ? can(session.role, "reassign_order")
              : can(session.role, "dispatch_order")
          }
          isReassignment={!!order.team_code}
        />

        <OrderActions
          orderId={order.id}
          actions={actions}
          delayReasons={spec.delayReasons}
          members={members}
          currentTechnician={String(order.technician_code ?? "")}
          canAssignTechnician={can(session.role, "assign_technician") && !!order.team_code}
          canAddNote={can(session.role, "add_notes")}
          canSupervisorNote={can(session.role, "supervisor_notes")}
          canAttach={can(session.role, "add_attachment")}
          canEscalate={can(session.role, "approve_escalation") || can(session.role, "dispatch_order")}
        />
      </div>

      {/* ---- الاقتراح الآلي المسجّل ---- */}
      {order.ai ? (
        <div className="mt-3">
          <Card>
            <SectionTitle hint="محفوظ على الأمر مع قرار المستخدم">آخر اقتراح آلي</SectionTitle>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <Badge label={order.ai.feature} tone="info" />
              <span className="font-medium text-text">{order.ai.label || order.ai.value}</span>
              <span className="tabular text-muted">
                ثقة {Math.round(order.ai.confidence * 100)}%
              </span>
              <Badge
                label={
                  order.ai.accepted === true
                    ? "اعتُمد"
                    : order.ai.accepted === false
                      ? "رُفض"
                      : "بلا قرار"
                }
                tone={
                  order.ai.accepted === true ? "good" : order.ai.accepted === false ? "bad" : "muted"
                }
              />
              <span className="text-muted">{formatDateTime(order.ai.at)}</span>
            </div>
            <p className="mt-1.5 text-xs text-body">{order.ai.reason}</p>
          </Card>
        </div>
      ) : null}

      {/* ---- المسار الزمني والبيانات ---- */}
      <div className="mt-3 grid gap-3 lg:grid-cols-2">
        <Card>
          <Timeline history={history} assignments={assignments} />
        </Card>

        <Card>
          <SectionTitle>بيانات أمر العمل</SectionTitle>
          <table className="w-full text-xs">
            <caption className="sr-only">حقول أمر العمل</caption>
            <tbody>
              {spec.fields.map((field) => {
                const raw = order[field.name];
                const value =
                  field.type === "enum" && fieldOptions(field.name).length > 0
                    ? optionLabel(field.name, raw)
                    : raw === null || raw === undefined || raw === ""
                      ? "—"
                      : String(raw);
                return (
                  <tr key={field.name} className="border-b border-border last:border-0">
                    <th scope="row" className={`${TH} w-40`}>
                      {field.label}
                    </th>
                    <td className={TD}>{value}</td>
                  </tr>
                );
              })}
              <tr className="border-b border-border last:border-0">
                <th scope="row" className={`${TH} w-40`}>
                  حالة المحطة
                </th>
                <td className={TD}>
                  {st ? (
                    <Badge label={stationStatus(st.status).label} tone={stationStatus(st.status).tone} />
                  ) : (
                    "—"
                  )}
                </td>
              </tr>
              <tr>
                <th scope="row" className={`${TH} w-40`}>
                  الفريق / الفني
                </th>
                <td className={TD}>
                  {order.team_code ? team(String(order.team_code))?.name : "بلا فريق"}
                  {order.technician_code
                    ? ` · ${technician(String(order.technician_code))?.name ?? order.technician_code}`
                    : ""}
                </td>
              </tr>
            </tbody>
          </table>
        </Card>
      </div>

      {/* ---- المرفقات ---- */}
      <div className="mt-3">
        <Card>
          <SectionTitle hint="بيانات وصفية فقط في هذا الإصدار">المرفقات</SectionTitle>
          {attachments.length === 0 ? (
            <EmptyState
              title="لا مرفقات"
              hint="أضف صورة قبل/بعد الإصلاح أو تقرير قياسات من لوحة الإجراءات."
            />
          ) : (
            <ul className="flex flex-wrap gap-2">
              {attachments.map((attachment, index) => (
                <li
                  key={`${attachment.name}-${index}`}
                  className="rounded-md border border-border px-2.5 py-2 text-xs"
                >
                  <p className="font-mono text-[11px] text-text">{attachment.name}</p>
                  <p className="text-muted">{attachment.kind}</p>
                  <p className="text-muted">
                    {attachment.added_by} · {formatDateTime(attachment.at)}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}
