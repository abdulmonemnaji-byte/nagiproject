// ============================================================================
// محرك المؤشرات التشغيلية
// ----------------------------------------------------------------------------
// كل رقم في التطبيق يُحسب هنا: بطاقات اللوحة، الرسوم البيانية، أحمال الفرق،
// مؤشرات الأداء، وتنبيهات المراقبة اللحظية.
//
// السبب في تجميعها في ملف واحد: الرقم الذي يراه المشرف على الشاشة يجب أن
// يكون نفس الرقم الذي يعيده الـ API ونفس الرقم في التقرير المصدَّر. حساب
// واحد ⇒ لا خلاف على الأرقام في اجتماع.
// ============================================================================

import { spec } from "@/app.spec";
import {
  isOpen,
  priorityValue,
  statusValue,
  type MetricSpec,
  type Tone,
  type WorkOrder,
} from "@/lib/spec";
import { slaStatus, type SlaState } from "@/lib/sla";
import {
  regionName,
  station,
  stations,
  team as teamByCode,
  teamStatus,
  teams,
  technician,
  techniciansInTeam,
} from "@/lib/reference";

// ---------------------------------------------------------------------------
// المطابقة — تفهم حقولاً اصطناعية لا وجود لها في البيانات
// ---------------------------------------------------------------------------

function startOfToday(nowMs: number): number {
  const d = new Date(nowMs);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

function matchesWhere(
  row: WorkOrder,
  where: Record<string, readonly string[] | undefined> | undefined,
  nowMs: number,
): boolean {
  if (!where) return true;

  return Object.entries(where).every(([field, allowed]) => {
    if (!allowed || allowed.length === 0) return true;

    switch (field) {
      case "sla": {
        const state = slaStatus(row, nowMs).state;
        // قيمة اصطناعية: «كل ما لم يتجاوز مهلته» — تشمل الأوامر المفتوحة داخل
        // مهلتها والأوامر التي أُنجزت في الوقت (met). بدونها كان مؤشر الالتزام
        // يتجاهل كل أمر منجَز فيقرأ 17% بينما التجاوز الفعلي 20%.
        if (allowed.includes("not_breached")) return state !== "breached";
        return allowed.includes(state);
      }
      case "open":
        return allowed.includes(isOpen(String(row.status)) ? "yes" : "no");
      case "assigned":
        return allowed.includes(row.team_code ? "yes" : "no");
      case "created":
        // «today» فقط حالياً — كل ما أُنشئ منذ منتصف الليل
        return allowed.includes("today")
          ? Date.parse(String(row.created_at)) >= startOfToday(nowMs)
          : true;
      default:
        return allowed.includes(String(row[field] ?? ""));
    }
  });
}

// ---------------------------------------------------------------------------
// المؤشرات المعرّفة في المواصفة
// ---------------------------------------------------------------------------

export interface MetricResult {
  key: string;
  label: string;
  value: number;
  suffix: string;
  /** عدد السجلات التي شاركت في الحساب — يجعل الرقم قابلاً للتفسير */
  basis: number;
  total: number;
}

function durationAverage(rows: WorkOrder[], m: MetricSpec): { value: number; basis: number } {
  const from = m.from ?? "created_at";
  const to = m.to ?? "closed_at";
  const durations: number[] = [];

  for (const row of rows) {
    const a = row[from];
    const b = row[to];
    if (typeof a !== "string" || typeof b !== "string") continue;
    const start = Date.parse(a);
    const end = Date.parse(b);
    if (Number.isNaN(start) || Number.isNaN(end) || end < start) continue;
    durations.push((end - start) / 60000);
  }

  if (durations.length === 0) return { value: 0, basis: 0 };
  const total = durations.reduce((x, y) => x + y, 0);
  return { value: Math.round(total / durations.length), basis: durations.length };
}

export function computeMetrics(rows: WorkOrder[], nowMs: number): MetricResult[] {
  // التصريح بالنوع مقصود: `satisfies` يُبقي الأنواع الحرفية في app.spec.ts،
  // فلو قرأنا المصفوفة كما هي لظنّ TypeScript أن مفاتيح مثل field غير موجودة
  // لمجرد أن مؤشرات مشروعنا الحالي لا تستخدمها.
  const definitions: readonly MetricSpec[] = spec.metrics;

  return definitions.map((m) => {
    const matching = rows.filter((r) => matchesWhere(r, m.where, nowMs));
    let value = 0;
    let suffix = m.suffix ?? "";
    let basis = matching.length;

    if (m.kind === "count") {
      value = matching.length;
    } else if (m.kind === "percent") {
      value = rows.length === 0 ? 0 : Math.round((matching.length / rows.length) * 100);
      suffix = suffix || "%";
    } else if (m.kind === "duration_avg") {
      const result = durationAverage(matching, m);
      value = result.value;
      basis = result.basis;
    } else if (m.field) {
      const numbers = matching
        .map((r) => Number(r[m.field as string]))
        .filter((n) => Number.isFinite(n));
      const total = numbers.reduce((a, b) => a + b, 0);
      value =
        m.kind === "sum"
          ? total
          : numbers.length === 0
            ? 0
            : Math.round((total / numbers.length) * 10) / 10;
    }

    return { key: m.key, label: m.label, value, suffix, basis, total: rows.length };
  });
}

/** بطاقة مؤشر واحدة بالمفتاح — تستخدمها اللوحة لترتيب البطاقات يدوياً */
export function metric(metrics: MetricResult[], key: string): MetricResult {
  return (
    metrics.find((m) => m.key === key) ?? {
      key,
      label: key,
      value: 0,
      suffix: "",
      basis: 0,
      total: 0,
    }
  );
}

// ---------------------------------------------------------------------------
// التوزيعات — مدخلات الرسوم البيانية
// ---------------------------------------------------------------------------

export interface Slice {
  key: string;
  label: string;
  value: number;
  tone: Tone;
}

export function byStatus(rows: WorkOrder[]): Slice[] {
  return spec.status.values
    .filter((s) => !s.derived)
    .map((s) => ({
      key: s.value,
      label: s.label,
      value: rows.filter((r) => String(r.status) === s.value).length,
      tone: s.tone,
    }))
    .filter((slice) => slice.value > 0);
}

export function byPriority(rows: WorkOrder[]): Slice[] {
  return spec.priority.values.map((p) => ({
    key: p.value,
    label: p.label,
    value: rows.filter((r) => String(r.priority) === p.value).length,
    tone: p.tone,
  }));
}

export function byRegion(rows: WorkOrder[]): Slice[] {
  return spec.regions.map((r) => ({
    key: r.code,
    label: r.name,
    value: rows.filter((row) => String(row.region) === r.code).length,
    tone: "info" as Tone,
  }));
}

export function byType(rows: WorkOrder[]): Slice[] {
  return spec.orderTypes
    .map((t) => ({
      key: t.value,
      label: t.label,
      value: rows.filter((row) => String(row.type) === t.value).length,
      tone: "info" as Tone,
    }))
    .sort((a, b) => b.value - a.value);
}

export function bySlaState(rows: WorkOrder[], nowMs: number): Slice[] {
  const buckets: { key: SlaState; label: string; tone: Tone }[] = [
    { key: "ok", label: "داخل SLA", tone: "good" },
    { key: "warning", label: "تحذير ≥75%", tone: "warn" },
    { key: "critical", label: "حرج ≥90%", tone: "warn" },
    { key: "breached", label: "متجاوز", tone: "bad" },
    { key: "met", label: "أُنجِز داخل SLA", tone: "good" },
    { key: "none", label: "ملغي", tone: "muted" },
  ];
  return buckets
    .map((b) => ({
      key: b.key,
      label: b.label,
      tone: b.tone,
      value: rows.filter((r) => slaStatus(r, nowMs).state === b.key).length,
    }))
    .filter((s) => s.value > 0);
}

/** أوامر العمل لكل ساعة خلال الـ 24 ساعة الماضية — لرسم النبض التشغيلي */
export function byHour(rows: WorkOrder[], nowMs: number): Slice[] {
  const out: Slice[] = [];
  for (let h = 23; h >= 0; h--) {
    const end = nowMs - h * 3600000;
    const start = end - 3600000;
    const value = rows.filter((r) => {
      const at = Date.parse(String(r.created_at));
      return at >= start && at < end;
    }).length;
    out.push({
      key: String(h),
      label: `${new Date(end).getHours()}:00`,
      value,
      tone: "info",
    });
  }
  return out;
}

// ---------------------------------------------------------------------------
// أحمال الفرق — قلب مركز التوزيع
// ---------------------------------------------------------------------------

export interface TeamLoad {
  code: string;
  name: string;
  region: string;
  regionLabel: string;
  specialty: string;
  status: string;
  statusLabel: string;
  statusTone: Tone;
  capacity: number;
  /** أوامر مفتوحة محمولة الآن */
  open: number;
  /** نسبة الاستغلال 0-200 */
  utilization: number;
  completed: number;
  breached: number;
  atRisk: number;
  members: number;
  performance: number;
  /** متوسط زمن الاستجابة بالدقائق للأوامر التي استُلمت */
  avgResponse: number;
  /** نسبة الإغلاق: مغلق ÷ (مغلق + مفتوح) */
  closeRate: number;
}

export function teamLoads(rows: WorkOrder[], nowMs: number): TeamLoad[] {
  return teams().map((t) => {
    const mine = rows.filter((r) => String(r.team_code) === t.code);
    const open = mine.filter((r) => isOpen(String(r.status)));
    const closed = mine.filter((r) => ["closed", "completed"].includes(String(r.status)));

    const responseTimes = mine
      .filter((r) => typeof r.acknowledged_at === "string")
      .map((r) => (Date.parse(String(r.acknowledged_at)) - Date.parse(String(r.created_at))) / 60000)
      .filter((n) => Number.isFinite(n) && n >= 0);

    const status = teamStatus(t.status);
    const breached = open.filter((r) => slaStatus(r, nowMs).state === "breached").length;
    const atRisk = open.filter((r) =>
      ["warning", "critical"].includes(slaStatus(r, nowMs).state),
    ).length;

    return {
      code: t.code,
      name: t.name,
      region: t.region,
      regionLabel: regionName(t.region),
      specialty: t.specialty,
      status: t.status,
      statusLabel: status.label,
      statusTone: status.tone,
      capacity: t.capacity,
      open: open.length,
      utilization: t.capacity === 0 ? 0 : Math.round((open.length / t.capacity) * 100),
      completed: closed.length,
      breached,
      atRisk,
      members: techniciansInTeam(t.code).length,
      performance: t.performance,
      avgResponse:
        responseTimes.length === 0
          ? 0
          : Math.round(responseTimes.reduce((a, b) => a + b, 0) / responseTimes.length),
      closeRate: mine.length === 0 ? 0 : Math.round((closed.length / mine.length) * 100),
    };
  });
}

export interface TechnicianLoad {
  code: string;
  name: string;
  team_code: string;
  open: number;
  completed: number;
  breached: number;
  avgResponse: number;
}

export function technicianLoads(rows: WorkOrder[], nowMs: number): TechnicianLoad[] {
  const map = new Map<string, WorkOrder[]>();
  for (const row of rows) {
    const code = String(row.technician_code ?? "");
    if (!code) continue;
    const list = map.get(code) ?? [];
    list.push(row);
    map.set(code, list);
  }

  return [...map.entries()]
    .map(([code, mine]) => {
      const tech = technician(code);
      const responseTimes = mine
        .filter((r) => typeof r.acknowledged_at === "string")
        .map((r) => (Date.parse(String(r.acknowledged_at)) - Date.parse(String(r.created_at))) / 60000)
        .filter((n) => Number.isFinite(n) && n >= 0);

      return {
        code,
        name: tech?.name ?? code,
        team_code: tech?.team_code ?? "—",
        open: mine.filter((r) => isOpen(String(r.status))).length,
        completed: mine.filter((r) => ["completed", "closed"].includes(String(r.status))).length,
        breached: mine.filter((r) => slaStatus(r, nowMs).state === "breached").length,
        avgResponse:
          responseTimes.length === 0
            ? 0
            : Math.round(responseTimes.reduce((a, b) => a + b, 0) / responseTimes.length),
      };
    })
    .sort((a, b) => b.completed - a.completed);
}

// ---------------------------------------------------------------------------
// إحصاءات المحطات — أساس تقرير الأعطال المتكررة
// ---------------------------------------------------------------------------

export interface StationStat {
  code: string;
  name: string;
  region: string;
  regionLabel: string;
  type: string;
  status: string;
  total: number;
  open: number;
  breached: number;
  lastOrderAt: string | null;
  /** أعطال متكررة: 3 أوامر أو أكثر خلال آخر 7 أيام */
  repeated: boolean;
}

export function stationStats(rows: WorkOrder[], nowMs: number): StationStat[] {
  const weekAgo = nowMs - 7 * 86400000;

  return stations()
    .map((s) => {
      const mine = rows.filter((r) => String(r.station_code) === s.code);
      const recent = mine.filter((r) => Date.parse(String(r.created_at)) >= weekAgo);
      const sorted = [...mine].sort((a, b) =>
        String(b.created_at).localeCompare(String(a.created_at)),
      );

      return {
        code: s.code,
        name: s.name,
        region: s.region,
        regionLabel: regionName(s.region),
        type: s.type,
        status: s.status,
        total: mine.length,
        open: mine.filter((r) => isOpen(String(r.status))).length,
        breached: mine.filter((r) => slaStatus(r, nowMs).state === "breached").length,
        lastOrderAt: sorted[0] ? String(sorted[0].created_at) : null,
        // أعطال متكررة: 3 أوامر أو أكثر على نفس المحطة خلال أسبوع
        repeated: recent.length >= 3,
      };
    })
    .sort((a, b) => b.total - a.total);
}

// ---------------------------------------------------------------------------
// مؤشرات الأداء (KPI) — أرقام الاتفاقية لا أرقام الشاشة
// ---------------------------------------------------------------------------

export interface Kpi {
  key: string;
  label: string;
  value: number;
  suffix: string;
  hint: string;
  tone: Tone;
}

function percent(part: number, whole: number): number {
  return whole === 0 ? 0 : Math.round((part / whole) * 100);
}

function average(values: number[]): number {
  if (values.length === 0) return 0;
  return Math.round(values.reduce((a, b) => a + b, 0) / values.length);
}

function toneForRate(value: number, good = 90, warn = 75): Tone {
  if (value >= good) return "good";
  if (value >= warn) return "warn";
  return "bad";
}

export function kpis(rows: WorkOrder[], nowMs: number): Kpi[] {
  const dispatched = rows.filter((r) => typeof r.dispatched_at === "string");
  const acknowledged = rows.filter((r) => typeof r.acknowledged_at === "string");
  const closed = rows.filter((r) => ["completed", "closed"].includes(String(r.status)));

  const dispatchMinutes = dispatched.map(
    (r) => (Date.parse(String(r.dispatched_at)) - Date.parse(String(r.created_at))) / 60000,
  );
  const responseMinutes = acknowledged.map(
    (r) => (Date.parse(String(r.acknowledged_at)) - Date.parse(String(r.created_at))) / 60000,
  );
  const repairMinutes = closed
    .filter((r) => typeof r.completed_at === "string" && typeof r.started_at === "string")
    .map((r) => (Date.parse(String(r.completed_at)) - Date.parse(String(r.started_at))) / 60000);

  const within15 = dispatchMinutes.filter((m) => m <= 15).length;
  const onTimeAck = acknowledged.filter((r) => {
    const sla = slaStatus(r, nowMs);
    return (
      Date.parse(String(r.acknowledged_at)) - Date.parse(String(r.created_at)) <=
      sla.target * 60000
    );
  }).length;

  const breached = rows.filter((r) => slaStatus(r, nowMs).state === "breached").length;
  const reassigned = rows.filter((r) => Number(r.reassign_count ?? 0) > 0).length;
  const compliance = percent(rows.length - breached, rows.length);
  const activeTeams = teams().length;

  return [
    {
      key: "dispatch_15",
      label: "موزّعة خلال 15 دقيقة",
      value: percent(within15, dispatchMinutes.length),
      suffix: "%",
      hint: `${within15} من ${dispatchMinutes.length} أمر موزّع`,
      tone: toneForRate(percent(within15, dispatchMinutes.length), 80, 60),
    },
    {
      key: "ack_on_time",
      label: "استُلمت في الوقت",
      value: percent(onTimeAck, acknowledged.length),
      suffix: "%",
      hint: `${onTimeAck} من ${acknowledged.length} أمر مستلَم`,
      tone: toneForRate(percent(onTimeAck, acknowledged.length), 85, 70),
    },
    {
      key: "sla_compliance",
      label: "الالتزام بـ SLA",
      value: compliance,
      suffix: "%",
      hint: `${breached} أمر تجاوز المهلة`,
      tone: toneForRate(compliance),
    },
    {
      key: "avg_dispatch",
      label: "متوسط زمن التوزيع",
      value: average(dispatchMinutes),
      suffix: " د",
      hint: `على ${dispatchMinutes.length} أمر`,
      tone: "info",
    },
    {
      key: "avg_response",
      label: "متوسط زمن الاستجابة",
      value: average(responseMinutes),
      suffix: " د",
      hint: `على ${responseMinutes.length} أمر`,
      tone: "info",
    },
    {
      key: "avg_repair",
      label: "متوسط زمن الإصلاح",
      value: average(repairMinutes),
      suffix: " د",
      hint: `على ${repairMinutes.length} أمر منجَز`,
      tone: "info",
    },
    {
      key: "overdue_rate",
      label: "نسبة الأوامر المتأخرة",
      value: percent(breached, rows.length),
      suffix: "%",
      hint: `${breached} من ${rows.length}`,
      tone: percent(breached, rows.length) <= 10 ? "good" : percent(breached, rows.length) <= 25 ? "warn" : "bad",
    },
    {
      key: "reassign_rate",
      label: "نسبة إعادة التوزيع",
      value: percent(reassigned, rows.length),
      suffix: "%",
      hint: `${reassigned} أمر أُعيد توزيعه`,
      tone: percent(reassigned, rows.length) <= 15 ? "good" : "warn",
    },
    {
      key: "team_productivity",
      label: "إنتاجية الفريق",
      value: activeTeams === 0 ? 0 : Math.round(closed.length / activeTeams),
      suffix: " أمر",
      hint: `${closed.length} أمر منجَز على ${activeTeams} فريق`,
      tone: "info",
    },
    {
      key: "closure_rate",
      label: "معدل إغلاق الأوامر",
      value: percent(closed.length, rows.length),
      suffix: "%",
      hint: `${closed.length} من ${rows.length}`,
      tone: toneForRate(percent(closed.length, rows.length), 70, 50),
    },
  ];
}

// ---------------------------------------------------------------------------
// التنبيهات — ما يجب أن يراه المشرف الآن
// ---------------------------------------------------------------------------

export interface Alert {
  id: string;
  tone: Tone;
  event: string;
  title: string;
  body: string;
  order_id: string;
  at: string;
  /** ترتيب الإلحاح: الأصغر أولاً */
  rank: number;
}

export function alerts(rows: WorkOrder[], nowMs: number): Alert[] {
  const out: Alert[] = [];

  for (const row of rows) {
    if (!isOpen(String(row.status))) continue;
    const sla = slaStatus(row, nowMs);
    const st = station(String(row.station_code));
    const where = st ? `${st.name}` : String(row.station_code);
    const priority = priorityValue(spec, String(row.priority));

    if (sla.state === "breached") {
      out.push({
        id: `${row.id}-breach`,
        tone: "bad",
        event: "تجاوز SLA",
        title: `${row.id} تجاوز ${sla.stage === "dispatch" ? "مهلة التوزيع" : sla.stage === "response" ? "مهلة الاستجابة" : "مهلة الإنجاز"}`,
        body: `${where} — أولوية ${priority.label}`,
        order_id: row.id,
        at: String(row.created_at),
        rank: 0,
      });
      continue;
    }

    if (sla.state === "critical") {
      out.push({
        id: `${row.id}-critical`,
        tone: "warn",
        event: "اقتراب SLA",
        title: `${row.id} استهلك ${sla.percent}% من مهلته`,
        body: `${where} — يتبقى ${Math.max(sla.remaining, 0)} دقيقة`,
        order_id: row.id,
        at: String(row.created_at),
        rank: 1,
      });
      continue;
    }

    if (row.priority === "critical" && !row.team_code) {
      out.push({
        id: `${row.id}-undispatched`,
        tone: "bad",
        event: "حرج بلا توزيع",
        title: `${row.id} حرج ولم يُوزَّع`,
        body: `${where} — ${String(row.description).slice(0, 80)}`,
        order_id: row.id,
        at: String(row.created_at),
        rank: 0,
      });
      continue;
    }

    if (row.dispatched_at && !row.acknowledged_at && sla.state === "warning") {
      out.push({
        id: `${row.id}-noack`,
        tone: "warn",
        event: "لم يُستلم",
        title: `${row.id} موزّع ولم يُستلم`,
        body: `الفريق ${teamByCode(String(row.team_code))?.name ?? row.team_code}`,
        order_id: row.id,
        at: String(row.dispatched_at),
        rank: 2,
      });
    }
  }

  return out.sort((a, b) => a.rank - b.rank || a.at.localeCompare(b.at));
}

/** ملخص رقمي مختصر للمراقبة اللحظية والـ API */
export interface LiveSnapshot {
  generated_at: string;
  total: number;
  open: number;
  undispatched: number;
  breached: number;
  at_risk: number;
  critical_open: number;
  alerts: number;
}

export function liveSnapshot(rows: WorkOrder[], nowMs: number): LiveSnapshot {
  const open = rows.filter((r) => isOpen(String(r.status)));
  return {
    generated_at: new Date(nowMs).toISOString(),
    total: rows.length,
    open: open.length,
    undispatched: open.filter((r) => !r.team_code).length,
    breached: open.filter((r) => slaStatus(r, nowMs).state === "breached").length,
    at_risk: open.filter((r) => ["warning", "critical"].includes(slaStatus(r, nowMs).state)).length,
    critical_open: open.filter((r) => r.priority === "critical").length,
    alerts: alerts(rows, nowMs).length,
  };
}

/** تسمية الحالة — يستخدمها التصدير والملخص النصي */
export function statusLabel(value: string): string {
  return statusValue(spec, value).label;
}
