// ============================================================================
// مولّد أوامر العمل الاصطناعية
// ----------------------------------------------------------------------------
// كل أمر عمل في هذا التطبيق مُختلق. لا بيانات مشتركين، ولا أرقام هواتف،
// ولا أسماء محطات حقيقية، ولا سجلات أعطال من أي نظام إنتاجي.
//
// المولّد حتمي بالنسبة للبذرة، ونسبي بالنسبة للزمن: نأخذ «الآن» عند أول
// تشغيل ونبني كل الطوابع الزمنية إلى الوراء منه. السبب عملي — لوحة عمليات
// تُظهر «الوقت المتبقي لـ SLA»، وبيانات مثبّتة على تاريخ قديم تجعل كل أمر
// متجاوزاً وتقتل قيمة العرض.
//
// التوزيع مقصود: ~12% بلا توزيع (مدخل مركز التوزيع)، ~25% منها متجاوزة SLA،
// وأربع محطات تتكرّر أعطالها أكثر من غيرها (لتقرير الأعطال المتكررة).
// ============================================================================

import { spec } from "@/app.spec";
import type {
  AssignmentRow,
  AuditRow,
  Attachment,
  NotificationRow,
  StatusHistoryRow,
  WorkOrder,
} from "@/lib/spec";
import { mulberry32, pick, stations, teams, techniciansInTeam } from "@/lib/reference";
import { slaTargets } from "@/lib/sla";

export interface SeedData {
  work_orders: WorkOrder[];
  status_history: StatusHistoryRow[];
  assignments: AssignmentRow[];
  notifications: NotificationRow[];
  audit_logs: AuditRow[];
}

// ---------------------------------------------------------------------------
// بنوك نصية اصطناعية، مرتبطة بنوع أمر العمل
// ---------------------------------------------------------------------------

const DESCRIPTIONS: Record<string, string[]> = {
  network_fault: [
    "خروج القطاع الثاني عن الخدمة مع إنذار فقد إشارة متكرر",
    "تدهور جودة الإشارة في القطاع الأول بعد العاصفة",
    "إنذار فقد اتصال بوحدة الراديو ولا يعود بعد إعادة التشغيل",
    "انخفاض حاد في معدل النجاح مع ارتفاع نسبة الانقطاع",
  ],
  power_outage: [
    "انقطاع التيار العام والمولد لا يعمل تلقائياً",
    "البطاريات لا تشحن والاحتياطي أقل من ساعتين",
    "المولد يتوقف بعد عشر دقائق من التشغيل",
    "لوحة التوزيع تُصدر إنذار حماية متكرر",
  ],
  transmission_fault: [
    "رابط الميكروويف يفقد التزامن بشكل متكرر",
    "ارتفاع معدل الأخطاء على الرابط الرئيسي",
    "الرابط الاحتياطي غير جاهز والحمل كامل على الرئيسي",
    "انحراف في اتجاه الهوائي بعد أعمال قريبة",
  ],
  fiber_cut: [
    "قطع في كابل الألياف قرب أعمال حفر بالطريق",
    "فقد إشارة ضوئية كاملة على المسار الغربي",
    "ارتفاع خسارة الوصلة عن الحد المسموح",
    "وصلة لحام سابقة بدأت تُظهر تدهوراً",
  ],
  switch_fault: [
    "إعادة تشغيل متكررة لبطاقة المقسم",
    "منفذ خارج الخدمة يؤثر على مجموعة مشتركين",
    "ارتفاع حرارة الرف مع إنذار تبريد",
    "فقد إعدادات بعد انقطاع التيار",
  ],
  preventive: [
    "صيانة دورية ربع سنوية: تنظيف وفحص وقياسات",
    "فحص مستوى الوقود وتغيير الزيت للمولد",
    "فحص أرضية الحماية وقياس المقاومة",
    "تنظيف مرشحات التكييف وفحص الغاز",
  ],
  installation: [
    "تركيب وحدة راديو إضافية لتوسعة القطاع الثالث",
    "تمديد كابل تغذية جديد وتثبيت المسارات",
    "تركيب لوحة توزيع إضافية للتوسعة",
    "تجهيز الموقع لاستقبال معدات جديدة",
  ],
  measurement: [
    "قياسات مستوى الإشارة والتحقق من التغطية المعلنة",
    "معايرة قدرة الإرسال بعد الاستبدال",
    "قياس خسارة الوصلة الضوئية وتوثيق النتائج",
    "التحقق من زوايا الميل بعد الشكاوى",
  ],
  equipment_swap: [
    "استبدال وحدة راديو معطوبة بأخرى من المستودع",
    "استبدال بطاريات منتهية الصلاحية",
    "استبدال مكيف متوقف عن العمل",
    "استبدال بطاقة مقسم متكررة الأعطال",
  ],
};

const SITE_NOTES = [
  "تم الوصول للموقع وبدء الفحص",
  "تم استبدال الجزء المعطوب والتأكد من عودة الخدمة",
  "الخدمة عادت جزئياً وتحتاج متابعة غداً",
  "تم توثيق القياسات قبل وبعد الإصلاح",
  "يحتاج زيارة ثانية لإكمال التثبيت النهائي",
];

const ATTACHMENT_KINDS = ["صورة قبل الإصلاح", "صورة بعد الإصلاح", "تقرير قياسات", "إذن دخول"];

// ---------------------------------------------------------------------------
// أدوات
// ---------------------------------------------------------------------------

function rndRange(rnd: () => number, min: number, max: number): number {
  return min + rnd() * (max - min);
}

function iso(ms: number): string {
  return new Date(Math.round(ms)).toISOString();
}

/** توزيع منحاز نحو الأولويات الأدنى، مع نسبة معقولة من الحرج */
function pickPriority(rnd: () => number): string {
  const roll = rnd();
  if (roll < 0.12) return "critical";
  if (roll < 0.35) return "high";
  if (roll < 0.75) return "medium";
  return "low";
}

/**
 * نقطة «الآن» التي تُبنى منها كل الطوابع الزمنية إلى الوراء.
 *
 * كانت مثبّتة على بداية الساعة بحجّة الاستقرار، وكان ذلك خطأً واضحاً في
 * لوحة SLA: مهلة توزيع أمر حرج عشر دقائق، فإذا وُلّدت البيانات في الدقيقة 35
 * من الساعة أضاف التثبيت 35 دقيقة عمراً وهمياً لكل أمر — فظهر 23 من 25 أمراً
 * في الطابور «متجاوزاً» بعمر 38–45 دقيقة بلا سبب.
 *
 * الاستقرار الذي نحتاجه يأتي من بذرة المولّد لا من تدوير الوقت: نفس البذرة
 * تعطي نفس الصفوف بنفس الأعمار النسبية، والزمن المطلق يتحرّك كما يجب.
 */
export function seedAnchor(nowMs: number): number {
  return nowMs;
}

// ---------------------------------------------------------------------------
// المولّد
// ---------------------------------------------------------------------------

export function generateSeed(nowMs: number): SeedData {
  const rnd = mulberry32(spec.seed.randomSeed);
  const anchor = seedAnchor(nowMs);
  const allStations = stations();
  const allTeams = teams();

  // أربع محطات «مزعجة»: أعطالها تتكرر، فيصبح تقرير الأعطال المتكررة ذا معنى
  const hotStations = allStations.filter((_, i) => i % 7 === 0).slice(0, 4);

  const work_orders: WorkOrder[] = [];
  const status_history: StatusHistoryRow[] = [];
  const assignments: AssignmentRow[] = [];
  const notifications: NotificationRow[] = [];
  const audit_logs: AuditRow[] = [];

  let historySeq = 0;
  let assignSeq = 0;
  let notifySeq = 0;
  let auditSeq = 0;

  function addHistory(orderId: string, from: string | null, to: string, at: number, role: string, note: string) {
    historySeq += 1;
    status_history.push({
      id: `H-${historySeq}`,
      work_order_id: orderId,
      from_status: from,
      to_status: to,
      at: iso(at),
      actor_role: role,
      note,
    });
  }

  function addAudit(action: string, entityId: string, at: number, role: string, summary: string) {
    auditSeq += 1;
    audit_logs.push({
      id: `A-${auditSeq}`,
      at: iso(at),
      actor_role: role,
      action,
      entity: "work_order",
      entity_id: entityId,
      summary,
    });
  }

  for (let i = 0; i < spec.seed.workOrders; i++) {
    const id = `${spec.record.idPrefix}-${1001 + i}`;

    // 1) الموقع: مع انحياز للمحطات المتكررة الأعطال
    const station =
      rnd() < 0.28 && hotStations.length > 0 ? pick(rnd, hotStations) : pick(rnd, allStations);

    const type = pick(rnd, spec.orderTypes);
    const priority = pickPriority(rnd);
    const descriptions = DESCRIPTIONS[type.value] ?? DESCRIPTIONS.network_fault;

    // مسودة يحتاجها محرك SLA لحساب الأهداف قبل بناء الطوابع
    const draft = { priority, type: type.value } as unknown as WorkOrder;
    const targets = slaTargets(draft);

    // 2) المرحلة التي وصل إليها الأمر
    //
    // النسب معايَرة على قيدين حقيقيين، لا مختارة عشوائياً:
    //   • مجموع الطاقة الاستيعابية للفرق العشرة ≈ 45 أمراً مفتوحاً.
    //     لو جعلنا 45% من الأوامر مفتوحة (≈90) لظهر كل فريق فوق طاقته،
    //     ولفقد عمود «الحمل» معناه تماماً.
    //   • لوحة يكون ثلثها أحمر يُدرّب المشرف على تجاهل الأحمر.
    //
    // فالنتيجة المستهدفة: ~24 أمراً بانتظار التوزيع (طابور حقيقي للعرض)،
    // ~36 أمراً محمولاً على الفرق (استغلال ~80% بتفاوت طبيعي)، والباقي منتهٍ.
    const roll = rnd();
    const stage =
      roll < 0.12
        ? "undispatched"
        : roll < 0.17
          ? "dispatched"
          : roll < 0.21
            ? "acknowledged"
            : roll < 0.3
              ? "working"
              : roll < 0.45
                ? "completed"
                : roll < 0.95
                  ? "closed"
                  : "cancelled";

    // 3) مُدد المراحل — نسبة من هدف SLA، ما يجعل بعضها يتجاوز طبيعياً.
    //    مدى الإنجاز 0.25–1.05 يعني أن ~6% من الأوامر المنتهية تجاوزت مهلتها،
    //    وهو رقم يشبه مركز عمليات يعمل تحت ضغط لا مركزاً منهاراً.
    const dispatchAfter = targets.dispatch * rndRange(rnd, 0.2, 1.5);
    const ackAfter = targets.response * rndRange(rnd, 0.25, 1.4);
    const completeAfter = targets.resolve * rndRange(rnd, 0.25, 1.05);
    const closeAfter = rndRange(rnd, 10, 180);

    // 4) الزمن المنقضي في المرحلة الحالية — يحدّد حالة SLA للأوامر المفتوحة
    const stress = rnd();
    const stressFactor = stress < 0.55 ? rndRange(rnd, 0, 0.7) : stress < 0.75 ? rndRange(rnd, 0.75, 1) : rndRange(rnd, 1.05, 2.2);

    // مهم: كل مهل SLA تُقاس من لحظة الإنشاء لا من بداية المرحلة. لذلك نضبط
    // العمر الكلي للأمر ليساوي stressFactor من هدف مرحلته الحالية، ونستخدم
    // max لا الجمع. الجمع كان يضيف زمن التوزيع فوق مهلة الاستجابة فيرفع نسبة
    // التجاوز إلى 47% بلا قصد — وهو ما أظهرته اللوحة قبل هذا الإصلاح.
    let createdAgo: number;
    if (stage === "undispatched") {
      createdAgo = targets.dispatch * stressFactor;
    } else if (stage === "dispatched") {
      createdAgo = Math.max(dispatchAfter, targets.response * stressFactor);
    } else if (stage === "acknowledged" || stage === "working") {
      createdAgo = Math.max(dispatchAfter + ackAfter, targets.resolve * stressFactor);
    } else if (stage === "completed") {
      createdAgo = dispatchAfter + ackAfter + completeAfter + rndRange(rnd, 5, 240);
    } else if (stage === "closed") {
      createdAgo = dispatchAfter + ackAfter + completeAfter + closeAfter + rndRange(rnd, 5, 4000);
    } else {
      createdAgo = rndRange(rnd, 30, 5000);
    }

    // سقف أسبوعين: لوحة العمليات تهتم بالحاضر لا بالأرشيف
    createdAgo = Math.min(createdAgo, 20160);
    const createdMs = anchor - createdAgo * 60000;

    // 5) الفريق: الأغلبية بالمنطقة والتخصص الصحيحين، وأقلية خاطئة عن قصد
    //    (لتُظهر ميزتا موازنة الأحمال واقتراح الفريق الأنسب قيمتهما)
    const regionTeams = allTeams.filter((t) => t.region === station.region);
    const matched = regionTeams.filter((t) => t.specialty === type.specialty);
    const teamPool = rnd() < 0.82 && matched.length > 0 ? matched : regionTeams.length > 0 ? regionTeams : allTeams;
    const assignedTeam = pick(rnd, teamPool);
    const teamTechs = techniciansInTeam(assignedTeam.code);
    const assignedTech = teamTechs.length > 0 ? pick(rnd, teamTechs) : null;

    const row: WorkOrder = {
      id,
      status: "new",
      priority,
      type: type.value,
      source: pick(rnd, spec.sources),
      station_code: station.code,
      region: station.region,
      site: pick(rnd, ["البوابة الرئيسية", "غرفة المعدات", "سطح المبنى", "قاعدة البرج", "الغرفة الخارجية"]),
      equipment_type: pick(rnd, station.equipment.length > 0 ? station.equipment : spec.equipmentTypes),
      description: pick(rnd, descriptions),
      team_code: "",
      technician_code: "",
      delay_reason: "",
      notes: "",
      supervisor_notes: "",
      created_at: iso(createdMs),
      updated_at: iso(createdMs),
      dispatched_at: null,
      acknowledged_at: null,
      started_at: null,
      completed_at: null,
      closed_at: null,
      reassign_count: 0,
      escalated: false,
      attachments: [],
      ai: null,
    };

    addHistory(id, null, "new", createdMs, row.source === "نظام المراقبة NMS" ? "system" : "dispatcher", "إنشاء أمر العمل");
    addAudit("create", id, createdMs, "dispatcher", `إنشاء أمر عمل ${id} للمحطة ${station.code}`);

    if (stage === "cancelled") {
      const at = createdMs + rndRange(rnd, 20, 600) * 60000;
      row.status = "cancelled";
      row.updated_at = iso(at);
      addHistory(id, "new", "cancelled", at, "dispatcher", "إلغاء: تكرار لأمر آخر على نفس المحطة");
      addAudit("cancel", id, at, "dispatcher", `إلغاء أمر العمل ${id}`);
      work_orders.push(row);
      continue;
    }

    if (stage === "undispatched") {
      // نصفها انتقل إلى «بانتظار التوزيع» ونصفها ما زال «جديد»
      if (rnd() < 0.5) {
        const at = createdMs + rndRange(rnd, 1, 8) * 60000;
        row.status = "pending_dispatch";
        row.updated_at = iso(at);
        addHistory(id, "new", "pending_dispatch", at, "dispatcher", "أُضيف إلى قائمة الانتظار");
      }
      work_orders.push(row);
      continue;
    }

    // --- التوزيع ---
    const dispatchedMs = createdMs + dispatchAfter * 60000;
    row.status = "dispatched";
    row.team_code = assignedTeam.code;
    row.dispatched_at = iso(dispatchedMs);
    row.updated_at = iso(dispatchedMs);
    addHistory(id, "new", "dispatched", dispatchedMs, "dispatcher", `توزيع على ${assignedTeam.name}`);

    assignSeq += 1;
    const fromAi = rnd() < 0.35;
    assignments.push({
      id: `AS-${assignSeq}`,
      work_order_id: id,
      team_code: assignedTeam.code,
      technician_code: null,
      at: iso(dispatchedMs),
      actor_role: "dispatcher",
      reason: fromAi ? "اعتماد اقتراح الذكاء الاصطناعي" : "توزيع يدوي حسب المنطقة والتخصص",
      is_reassignment: false,
      from_ai_suggestion: fromAi,
    });
    addAudit("dispatch", id, dispatchedMs, "dispatcher", `توزيع ${id} على ${assignedTeam.code}`);

    // إعادة توزيع لبعض الأوامر — تُسجَّل دائماً بسببها
    if (rnd() < 0.14) {
      const other = pick(rnd, allTeams.filter((t) => t.code !== assignedTeam.code));
      const at = dispatchedMs + rndRange(rnd, 5, 90) * 60000;
      row.reassign_count = 1;
      row.team_code = other.code;
      row.updated_at = iso(at);
      assignSeq += 1;
      assignments.push({
        id: `AS-${assignSeq}`,
        work_order_id: id,
        team_code: other.code,
        technician_code: null,
        at: iso(at),
        actor_role: "operations_manager",
        reason: pick(rnd, ["الفريق الأول مشغول بعطل حرج", "أقرب فريق للموقع", "تخصص أنسب للعطل"]),
        is_reassignment: true,
        from_ai_suggestion: false,
      });
      addAudit("reassign", id, at, "operations_manager", `إعادة توزيع ${id} إلى ${other.code}`);
    }

    if (stage === "dispatched") {
      work_orders.push(row);
      continue;
    }

    // --- الاستلام ---
    const ackMs = dispatchedMs + ackAfter * 60000;
    row.status = "acknowledged";
    row.acknowledged_at = iso(ackMs);
    row.technician_code = assignedTech?.code ?? "";
    row.updated_at = iso(ackMs);
    addHistory(id, "dispatched", "acknowledged", ackMs, "team_leader", `تأكيد الاستلام وتعيين ${assignedTech?.name ?? "فني"}`);

    if (assignedTech) {
      assignSeq += 1;
      assignments.push({
        id: `AS-${assignSeq}`,
        work_order_id: id,
        team_code: String(row.team_code),
        technician_code: assignedTech.code,
        at: iso(ackMs),
        actor_role: "team_leader",
        reason: "تعيين فني من داخل الفريق",
        is_reassignment: false,
        from_ai_suggestion: false,
      });
    }

    if (stage === "acknowledged") {
      work_orders.push(row);
      continue;
    }

    // --- التنفيذ ---
    const startMs = ackMs + rndRange(rnd, 10, 120) * 60000;
    row.started_at = iso(startMs);
    const workingStatus = pick(rnd, ["en_route", "in_progress", "in_progress", "waiting_parts", "waiting_third_party"]);
    row.status = stage === "working" ? workingStatus : "in_progress";
    row.updated_at = iso(startMs);
    addHistory(id, "acknowledged", String(row.status), startMs, "technician", "بدء التنفيذ");

    if (row.status === "waiting_parts") row.delay_reason = "بانتظار قطع غيار";
    if (row.status === "waiting_third_party") row.delay_reason = "بانتظار جهة أخرى";

    if (stage === "working") {
      if (rnd() < 0.5) row.notes = pick(rnd, SITE_NOTES);
      work_orders.push(row);
      continue;
    }

    // --- الإنجاز ---
    const completedMs = createdMs + completeAfter * 60000;
    row.status = "completed";
    row.completed_at = iso(Math.max(completedMs, startMs + 15 * 60000));
    row.updated_at = row.completed_at;
    row.notes = pick(rnd, SITE_NOTES);
    addHistory(id, "in_progress", "completed", Date.parse(row.completed_at), "technician", "الانتهاء من التنفيذ");

    const attachmentCount = 1 + Math.floor(rnd() * 3);
    const attachments: Attachment[] = [];
    for (let a = 0; a < attachmentCount; a++) {
      const kind = ATTACHMENT_KINDS[(a + i) % ATTACHMENT_KINDS.length];
      attachments.push({
        name: `${id}-${a + 1}.jpg`,
        kind,
        added_by: assignedTech?.code ?? "TC-000",
        at: row.completed_at,
      });
    }
    row.attachments = attachments;

    if (stage === "completed") {
      work_orders.push(row);
      continue;
    }

    // --- الإغلاق ---
    const closedMs = Date.parse(row.completed_at) + closeAfter * 60000;
    row.status = "closed";
    row.closed_at = iso(closedMs);
    row.updated_at = row.closed_at;
    if (rnd() < 0.4) row.supervisor_notes = pick(rnd, ["تمت المراجعة، العمل مطابق", "يرجى إرفاق قياسات أوضح مستقبلاً", "أُغلق بعد التأكد من عودة الخدمة"]);
    addHistory(id, "completed", "closed", closedMs, "operations_manager", "مراجعة المشرف والإغلاق");
    addAudit("close", id, closedMs, "operations_manager", `إغلاق أمر العمل ${id}`);

    work_orders.push(row);
  }

  // -------------------------------------------------------------------------
  // إشعارات: تُبنى من الأوامر نفسها لا عشوائياً، فتبدو متسقة مع الجدول
  // -------------------------------------------------------------------------
  const openOrders = work_orders.filter((r) => !["closed", "cancelled"].includes(String(r.status)));

  for (const order of openOrders.slice(0, 60)) {
    const createdMs = Date.parse(String(order.created_at));

    if (order.priority === "critical") {
      notifySeq += 1;
      notifications.push({
        id: `N-${notifySeq}`,
        at: iso(createdMs),
        event: "أمر حرج",
        title: `أمر حرج على المحطة ${order.station_code}`,
        body: String(order.description).slice(0, 120),
        tone: "bad",
        work_order_id: order.id,
        audience: ["dispatcher", "operations_manager", "admin"],
        read: false,
      });
    }

    if (!order.team_code) {
      notifySeq += 1;
      notifications.push({
        id: `N-${notifySeq}`,
        at: iso(createdMs + 60000),
        event: "بانتظار التوزيع",
        title: `${order.id} لم يُوزَّع بعد`,
        body: "الأمر في قائمة الانتظار ويستهلك مهلة التوزيع.",
        tone: "warn",
        work_order_id: order.id,
        audience: ["dispatcher", "operations_manager"],
        read: false,
      });
    } else if (!order.acknowledged_at) {
      notifySeq += 1;
      notifications.push({
        id: `N-${notifySeq}`,
        at: iso(Date.parse(String(order.dispatched_at)) + 60000),
        event: "عدم استلام",
        title: `${order.id} موزّع ولم يُستلم`,
        body: `الفريق ${order.team_code} لم يؤكد الاستلام بعد.`,
        tone: "warn",
        work_order_id: order.id,
        audience: ["dispatcher", "operations_manager", "team_leader"],
        read: false,
      });
    }
  }

  notifications.sort((a, b) => b.at.localeCompare(a.at));
  audit_logs.sort((a, b) => b.at.localeCompare(a.at));
  status_history.sort((a, b) => a.at.localeCompare(b.at));

  // الأحدث أولاً — نفس ترتيب الجدول الافتراضي
  work_orders.sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));

  return {
    work_orders,
    status_history,
    assignments,
    notifications: notifications.slice(0, 80),
    audit_logs,
  };
}

/** معرّف جديد لأمر عمل يُنشئه المستخدم أثناء العرض */
export function nextOrderId(existing: WorkOrder[]): string {
  const numbers = existing
    .map((r) => Number.parseInt(String(r.id).split("-")[1] ?? "", 10))
    .filter((n) => Number.isFinite(n));
  const max = numbers.length > 0 ? Math.max(...numbers) : 1000;
  return `${spec.record.idPrefix}-${max + 1}`;
}
