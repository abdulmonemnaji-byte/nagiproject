// ============================================================================
// محرك التقييم الشفّاف — أساس كل اقتراح في التطبيق
// ----------------------------------------------------------------------------
// قرار هندسي مقصود: القواعد أولاً، النموذج ثانياً.
//
// كل اقتراح (الفريق الأنسب، الأولوية، خطر التأخير، إعادة التوازن) يُحسب هنا
// بقواعد مكتوبة يستطيع مدير العمليات قراءتها والاعتراض عليها. النموذج اللغوي
// — عند تشغيله — يعمل *فوق* هذه القواعد: يصوغ الشرح ويرتّب المرشّحين، ولا
// يخترع فريقاً غير موجود في القائمة، لأن الخادم يتحقّق من إجابته مقابلها.
//
// السبب: قاعدة تستطيع الدفاع عنها أمام مشرف أفضل من نموذج لا تستطيع تفسيره،
// والاثنان معاً أفضل من كل واحد وحده.
// ============================================================================

import { spec } from "@/app.spec";
import { isOpen, orderType, priorityValue, type WorkOrder } from "@/lib/spec";
import { slaStatus } from "@/lib/sla";
import { isDispatchable, station, teamStatus, teams, teamsInRegion, regionName } from "@/lib/reference";
import { teamLoads, type TeamLoad } from "@/lib/ops";

// ---------------------------------------------------------------------------
// 1) اقتراح الفريق الأنسب
// ---------------------------------------------------------------------------

export interface Candidate {
  team_code: string;
  team_name: string;
  score: number;
  /** أسباب مقروءة — تُعرض كما هي للمستخدم */
  reasons: string[];
  /** موانع تمنع الإسناد إلا بتجاوز صريح */
  blockers: string[];
  open: number;
  capacity: number;
  utilization: number;
  specialty: string;
  region: string;
  statusLabel: string;
}

const WEIGHTS = {
  region: 35,
  specialty: 25,
  availability: 20,
  load: 15,
  performance: 10,
} as const;

/** خصم الفريق غير القابل للإسناد بحالته، وخصم أخفّ لمن تجاوز طاقته */
const PENALTY = { unavailable: 25, overCapacity: 8 } as const;

/**
 * التخصص المطلوب: من نوع أمر العمل أولاً، ويُصحّح بنوع المعدة عند الحاجة.
 *
 * السبب من الواقع: «استبدال معدة» نوع عام، والمعدة قد تكون مكيفاً أو مولداً
 * (طاقة وتكييف) أو كابل ألياف (ألياف بصرية). الاعتماد على النوع وحده كان
 * يرسل فريق راديو لتبديل مكيف.
 */
export function requiredSpecialtyFor(order: {
  [key: string]: unknown;
  type?: unknown;
  equipment_type?: unknown;
}): string {
  const fromType = orderType(spec, String(order.type ?? ""))?.specialty ?? "";
  const equipment = String(order.equipment_type ?? "");

  const fromEquipment =
    /مكيف|مولد|بطاريات|كهرب/.test(equipment)
      ? "طاقة وتكييف"
      : /ألياف/.test(equipment)
        ? "ألياف بصرية"
        : /مقسم|سويتش/.test(equipment)
          ? "مقاسم"
          : /ميكروويف/.test(equipment)
            ? "نقل وميكروويف"
            : /RRU|BBU|هوائي/.test(equipment)
              ? "راديو"
              : "";

  // نوع المعدة يفوز عندما يكون النوع عاماً (استبدال، صيانة، تركيب، قياسات)
  const genericTypes = ["equipment_swap", "preventive", "installation", "measurement"];
  if (fromEquipment && genericTypes.includes(String(order.type ?? ""))) {
    return fromEquipment;
  }
  return fromType || fromEquipment;
}

export function scoreTeams(
  order: WorkOrder,
  rows: WorkOrder[],
  nowMs: number,
): Candidate[] {
  const loads = teamLoads(rows, nowMs);
  const requiredSpecialty = requiredSpecialtyFor(order);
  const orderRegion = String(order.region ?? "");

  const candidates = loads.map((load) => {
    const reasons: string[] = [];
    const blockers: string[] = [];
    let score = 0;

    // المنطقة: أهم عامل — الفريق البعيد يعني زمن وصول أطول
    if (load.region === orderRegion) {
      score += WEIGHTS.region;
      reasons.push(`نفس منطقة المحطة (${load.regionLabel})`);
    } else {
      reasons.push(`منطقة مختلفة (${load.regionLabel} مقابل ${regionName(orderRegion)})`);
    }

    // التخصص
    if (requiredSpecialty && load.specialty === requiredSpecialty) {
      score += WEIGHTS.specialty;
      reasons.push(`تخصص مطابق لنوع العطل (${load.specialty})`);
    } else if (requiredSpecialty) {
      reasons.push(`تخصص غير مطابق (${load.specialty} بدل ${requiredSpecialty})`);
    }

    // التوفر
    if (load.status === "available") {
      score += WEIGHTS.availability;
      reasons.push("الفريق متاح الآن");
    } else if (load.status === "on_task") {
      score += WEIGHTS.availability * 0.5;
      reasons.push("الفريق في مهمة ويمكن إضافته للطابور");
    } else if (load.status === "busy") {
      score += WEIGHTS.availability * 0.25;
      reasons.push("الفريق مشغول");
    }
    if (!isDispatchable(load.status)) {
      blockers.push(`حالة الفريق: ${load.statusLabel}`);
      score -= PENALTY.unavailable;
    }

    // الحمل الحالي مقابل الطاقة الاستيعابية
    const headroom = load.capacity === 0 ? 0 : (load.capacity - load.open) / load.capacity;
    score += Math.max(-WEIGHTS.load, Math.min(WEIGHTS.load, headroom * WEIGHTS.load));
    if (load.open >= load.capacity) {
      blockers.push(`الحمل ${load.open} من ${load.capacity} — تجاوز الطاقة`);
      score -= PENALTY.overCapacity;
    } else {
      reasons.push(`الحمل ${load.open} من ${load.capacity} (${load.utilization}%)`);
    }

    // سجل الأداء التاريخي
    score += (load.performance / 100) * WEIGHTS.performance;
    reasons.push(`سجل أداء ${load.performance}%`);

    // متأخرات الفريق تخفض ترجيحه
    if (load.breached > 0) {
      score -= Math.min(10, load.breached * 4);
      reasons.push(`لديه ${load.breached} أمر متجاوز لـ SLA`);
    }

    return {
      team_code: load.code,
      team_name: load.name,
      score: Math.max(0, Math.min(100, Math.round(score))),
      reasons,
      blockers,
      open: load.open,
      capacity: load.capacity,
      utilization: load.utilization,
      specialty: load.specialty,
      region: load.regionLabel,
      statusLabel: load.statusLabel,
    };
  });

  // الترتيب بالدرجة وحدها. الموانع تُخصم من الدرجة ولا تُقصي المرشّح إقصاءً
  // مطلقاً — وإلا فاز فريق ألياف بصرية في الزاوية على فريق راديو في طرابلس
  // لمجرد أن الثاني يحمل أمراً واحداً فوق طاقته. (خطأ حقيقي ظهر في الشاشة.)
  return candidates.sort((a, b) => b.score - a.score);
}

/** درجة الثقة: تعتمد على قوة المرشّح الأول والفارق بينه وبين الثاني */
export function dispatchConfidence(candidates: Candidate[]): number {
  if (candidates.length === 0) return 0;
  const top = candidates[0];
  const second = candidates[1];
  const gap = second ? Math.max(0, top.score - second.score) : 20;
  const base = top.score / 100;
  const separation = Math.min(gap / 25, 1);
  const penalty = top.blockers.length > 0 ? 0.5 : 1;
  return Math.round(Math.min(0.97, (base * 0.7 + separation * 0.3) * penalty) * 100) / 100;
}

/** سبب مختصر بجملة واحدة — ما يظهر في بطاقة الاقتراح */
export function dispatchReason(candidate: Candidate): string {
  return candidate.reasons.slice(0, 3).join(" · ");
}

// ---------------------------------------------------------------------------
// 2) اقتراح الأولوية
// ---------------------------------------------------------------------------

const CRITICAL_WORDS = ["متوقف", "انقطاع", "كلياً", "خارج الخدمة", "لا يعمل", "فقد"];
const HIGH_WORDS = ["تدهور", "متكرر", "ارتفاع", "احتياطي", "حرارة"];
const LOW_WORDS = ["صيانة", "قياسات", "فحص", "تنظيف", "معايرة", "توثيق"];

export interface PrioritySuggestion {
  priority: string;
  label: string;
  reason: string;
  confidence: number;
  factors: string[];
}

/**
 * أولوية مقترحة من أثر العطل على الخدمة، لا من رأي المُبلِّغ.
 * القواعد مرتّبة: نوع الأمر يضع الأساس، ثم حالة المحطة، ثم لغة الوصف.
 */
export function suggestPriority(input: {
  type: string;
  description: string;
  station_code: string;
  equipment_type?: string;
}): PrioritySuggestion {
  const factors: string[] = [];
  let level = 2; // 1=low 2=medium 3=high 4=critical

  const type = orderType(spec, input.type);
  if (type) {
    if (["power_outage", "fiber_cut", "switch_fault"].includes(type.value)) {
      level = 4;
      factors.push(`نوع الأمر «${type.label}» يوقف الخدمة عادةً`);
    } else if (["network_fault", "transmission_fault"].includes(type.value)) {
      level = 3;
      factors.push(`نوع الأمر «${type.label}» يؤثر على جودة الخدمة`);
    } else if (["preventive", "measurement"].includes(type.value)) {
      level = 1;
      factors.push(`نوع الأمر «${type.label}» عمل مجدول لا انقطاع`);
    } else {
      factors.push(`نوع الأمر «${type.label}» بأثر متوسط`);
    }
  }

  const st = station(input.station_code);
  if (st) {
    if (st.status === "down") {
      level = Math.min(4, level + 1);
      factors.push("المحطة متوقفة حالياً");
    } else if (st.status === "degraded") {
      factors.push("المحطة تعمل بقدرة محدودة");
    }
    if (st.type === "مقسم") {
      level = Math.min(4, level + 1);
      factors.push("المحطة مقسم — أثرها يشمل مواقع أخرى");
    }
  }

  const text = String(input.description ?? "");
  if (CRITICAL_WORDS.some((w) => text.includes(w))) {
    level = Math.min(4, level + 1);
    factors.push("الوصف يشير إلى توقف كامل");
  } else if (HIGH_WORDS.some((w) => text.includes(w))) {
    factors.push("الوصف يشير إلى تدهور متكرر");
  } else if (LOW_WORDS.some((w) => text.includes(w))) {
    level = Math.max(1, level - 1);
    factors.push("الوصف يشير إلى عمل صيانة روتيني");
  }

  const map: Record<number, string> = { 1: "low", 2: "medium", 3: "high", 4: "critical" };
  const value = map[level] ?? "medium";
  const p = priorityValue(spec, value);

  return {
    priority: value,
    label: p.label,
    reason: factors.slice(0, 3).join(" · ") || "لا مؤشرات قوية — الأولوية المتوسطة هي الافتراضي",
    // الثقة تنخفض إن لم نجد إلا عاملاً واحداً
    confidence: Math.min(0.95, 0.45 + factors.length * 0.15),
    factors,
  };
}

// ---------------------------------------------------------------------------
// 3) التنبؤ بالتأخير
// ---------------------------------------------------------------------------

export interface DelayRisk {
  order_id: string;
  score: number;
  level: "منخفض" | "متوسط" | "مرتفع" | "شبه مؤكد";
  reasons: string[];
  remaining: number;
  percent: number;
}

export function delayRisk(order: WorkOrder, loads: TeamLoad[], nowMs: number): DelayRisk {
  const sla = slaStatus(order, nowMs);
  const reasons: string[] = [];
  let score = 0;

  // العامل الأول والأقوى: كم استُهلك من المهلة
  score += Math.min(55, Math.round(sla.percent * 0.55));
  reasons.push(`استُهلك ${sla.percent}% من ${sla.stage === "dispatch" ? "مهلة التوزيع" : sla.stage === "response" ? "مهلة الاستجابة" : "مهلة الإنجاز"}`);

  if (!order.team_code) {
    score += 15;
    reasons.push("لم يُوزَّع على أي فريق بعد");
  } else {
    const load = loads.find((l) => l.code === order.team_code);
    if (load) {
      if (load.open > load.capacity) {
        score += 15;
        reasons.push(`الفريق ${load.code} فوق طاقته (${load.open}/${load.capacity})`);
      } else if (load.utilization >= 80) {
        score += 8;
        reasons.push(`حمل الفريق مرتفع (${load.utilization}%)`);
      }
      if (!isDispatchable(load.status)) {
        score += 10;
        reasons.push(`حالة الفريق: ${load.statusLabel}`);
      }
    }
  }

  if (["waiting_parts", "waiting_third_party"].includes(String(order.status))) {
    score += 12;
    reasons.push(`متوقف: ${order.delay_reason || "بانتظار طرف آخر"}`);
  }

  if (Number(order.reassign_count ?? 0) > 0) {
    score += 6;
    reasons.push(`أُعيد توزيعه ${order.reassign_count} مرة`);
  }

  if (order.priority === "critical") {
    score += 4;
    reasons.push("أولوية حرجة — المهلة ضيقة أصلاً");
  }

  const finalScore = Math.max(0, Math.min(100, score));
  const level =
    finalScore >= 85 ? "شبه مؤكد" : finalScore >= 65 ? "مرتفع" : finalScore >= 40 ? "متوسط" : "منخفض";

  return {
    order_id: order.id,
    score: finalScore,
    level,
    reasons,
    remaining: sla.remaining,
    percent: sla.percent,
  };
}

/** الأوامر المعرّضة للتأخير قبل التجاوز — مرتّبة بالأخطر */
export function atRiskOrders(rows: WorkOrder[], nowMs: number, limit = 12): DelayRisk[] {
  const loads = teamLoads(rows, nowMs);
  return rows
    .filter((r) => isOpen(String(r.status)))
    .filter((r) => slaStatus(r, nowMs).state !== "breached")
    .map((r) => delayRisk(r, loads, nowMs))
    .filter((r) => r.score >= 40)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}

// ---------------------------------------------------------------------------
// 4) موازنة الأحمال
// ---------------------------------------------------------------------------

export interface RebalanceMove {
  order_id: string;
  order_priority: string;
  from_team: string;
  from_team_name: string;
  to_team: string;
  to_team_name: string;
  reason: string;
  /** انخفاض متوقع في نسبة استغلال الفريق المصدر */
  gain: number;
}

/**
 * يقترح نقل أوامر لم تُستلم بعد من فريق فوق طاقته إلى فريق في نفس المنطقة
 * لديه سعة. لا ينقل أمراً بدأ تنفيذه: نقل عمل جارٍ يخسر أكثر مما يوفّر.
 */
export function rebalancePlan(rows: WorkOrder[], nowMs: number): RebalanceMove[] {
  const loads = teamLoads(rows, nowMs);
  const moves: RebalanceMove[] = [];

  const overloaded = loads.filter((l) => l.open > l.capacity).sort((a, b) => b.utilization - a.utilization);
  const spare = loads.filter((l) => l.open < l.capacity && isDispatchable(l.status));

  // نسخة قابلة للتعديل من الأحمال حتى لا نقترح نقل أمرين إلى نفس المكان الممتلئ
  const projected = new Map(loads.map((l) => [l.code, l.open]));

  for (const source of overloaded) {
    const movable = rows
      .filter((r) => String(r.team_code) === source.code)
      .filter((r) => isOpen(String(r.status)) && !r.acknowledged_at)
      .sort((a, b) => priorityValue(spec, String(a.priority)).weight - priorityValue(spec, String(b.priority)).weight);

    for (const order of movable) {
      const currentOpen = projected.get(source.code) ?? source.open;
      if (currentOpen <= source.capacity) break;

      const target = spare
        .filter((t) => t.region === source.region && t.code !== source.code)
        .filter((t) => (projected.get(t.code) ?? t.open) < t.capacity)
        .sort((a, b) => (projected.get(a.code) ?? a.open) - (projected.get(b.code) ?? b.open))[0];

      if (!target) break;

      projected.set(source.code, currentOpen - 1);
      projected.set(target.code, (projected.get(target.code) ?? target.open) + 1);

      moves.push({
        order_id: order.id,
        order_priority: priorityValue(spec, String(order.priority)).label,
        from_team: source.code,
        from_team_name: source.name,
        to_team: target.code,
        to_team_name: target.name,
        reason: `${source.code} فوق طاقته (${source.open}/${source.capacity}) و${target.code} لديه سعة (${target.open}/${target.capacity}) في نفس المنطقة، والأمر لم يُستلم بعد.`,
        gain: source.capacity === 0 ? 0 : Math.round((1 / source.capacity) * 100),
      });
    }
  }

  return moves.slice(0, 10);
}

/** ملخص أحمال مختصر للفرق — يستخدمه الملخص التشغيلي والنموذج اللغوي */
export function loadSummary(rows: WorkOrder[], nowMs: number): string {
  const loads = teamLoads(rows, nowMs);
  return loads
    .map(
      (l) =>
        `${l.code} (${l.regionLabel}/${l.specialty}): ${l.open}/${l.capacity} مفتوح، ${l.breached} متجاوز، حالة ${l.statusLabel}`,
    )
    .join("\n");
}

/** الفرق المتاحة في منطقة أمر معيّن — يستخدمها مركز التوزيع للعرض */
export function teamsForOrder(order: WorkOrder): string[] {
  const inRegion = teamsInRegion(String(order.region)).map((t) => t.code);
  if (inRegion.length > 0) return inRegion;
  return teams()
    .filter((t) => isDispatchable(teamStatus(t.status).value))
    .map((t) => t.code);
}
