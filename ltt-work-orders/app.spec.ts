// ============================================================================
// ★ ملف المواصفة — القرارات التشغيلية كلها هنا ★
// ----------------------------------------------------------------------------
// هذا هو الملف الوحيد الذي يحتاج مسؤول التشغيل إلى تعديله:
// الحقول، الحالات، الأولويات، أزمنة SLA، المناطق، وأنواع أوامر العمل.
//
// كل ما بعده يتبع تلقائياً: الجدول، النموذج، الفلاتر، التحقق الخادمي،
// البيانات الاصطناعية، مؤشرات اللوحة، محرك SLA، واقتراحات الذكاء الاصطناعي.
//
// بعد أي تعديل:  npx tsc --noEmit   ثم   npm run dev
// ============================================================================

import type { AppSpec } from "@/lib/spec";

export const spec = {
  app: {
    name: "توزيع أوامر العمل ومراقبة التشغيل",
    nameEn: "LTT Work Order Distribution & Operations Monitoring",
    org: "LTT",
    locale: "ar",
    dir: "rtl",
  },

  record: {
    key: "work_order",
    label: "أمر عمل",
    labelPlural: "أوامر العمل",
    idPrefix: "WO",
  },

  // --- المناطق: أساس التوزيع الجغرافي وربط المحطات بالفرق -------------------
  // الإحداثيات تقريبية وتُستخدم للخريطة التخطيطية فقط.
  regions: [
    { code: "TRP", name: "طرابلس", lat: 32.887, lng: 13.191 },
    { code: "BEN", name: "بنغازي", lat: 32.119, lng: 20.087 },
    { code: "MIS", name: "مصراتة", lat: 32.377, lng: 15.092 },
    { code: "SEB", name: "سبها", lat: 27.038, lng: 14.427 },
    { code: "ZAW", name: "الزاوية", lat: 32.757, lng: 12.727 },
  ],

  stationTypes: ["محطة راديو", "مقسم", "موقع ميكروويف", "موقع بعيد", "برج مشترك"],

  // تخصصات الفرق — تُطابَق مع نوع أمر العمل في محرك الاقتراح
  specialties: ["راديو", "نقل وميكروويف", "طاقة وتكييف", "مقاسم", "ألياف بصرية"],

  // --- أنواع أوامر العمل ----------------------------------------------------
  // slaFactor يوسّع أزمنة SLA المشتقة من الأولوية: العطل يبقى 1، والصيانة
  // المجدولة تحصل على مهلة أوسع لأنها ليست انقطاع خدمة.
  orderTypes: [
    { value: "network_fault", label: "عطل شبكة", slaFactor: 1, specialty: "راديو" },
    { value: "power_outage", label: "انقطاع كهرباء", slaFactor: 1, specialty: "طاقة وتكييف" },
    { value: "transmission_fault", label: "عطل نقل", slaFactor: 1, specialty: "نقل وميكروويف" },
    { value: "fiber_cut", label: "قطع ألياف", slaFactor: 1, specialty: "ألياف بصرية" },
    { value: "switch_fault", label: "عطل مقسم", slaFactor: 1, specialty: "مقاسم" },
    { value: "preventive", label: "صيانة دورية", slaFactor: 3, specialty: "طاقة وتكييف" },
    { value: "installation", label: "تركيب أو توسعة", slaFactor: 2.5, specialty: "راديو" },
    { value: "measurement", label: "قياسات ومعايرة", slaFactor: 2, specialty: "نقل وميكروويف" },
    { value: "equipment_swap", label: "استبدال معدة", slaFactor: 1.5, specialty: "راديو" },
  ],

  equipmentTypes: [
    "وحدة راديو RRU",
    "وحدة نطاق أساس BBU",
    "هوائي",
    "رابط ميكروويف",
    "مولد كهربائي",
    "بطاريات",
    "مكيف",
    "مقسم/سويتش",
    "كابل ألياف",
    "نظام إنذار",
  ],

  sources: [
    "مركز الاتصال",
    "نظام المراقبة NMS",
    "إبلاغ ميداني",
    "صيانة مجدولة",
    "تصعيد إداري",
  ],

  delayReasons: [
    "بانتظار قطع غيار",
    "تعذّر الوصول للموقع",
    "بانتظار تصريح أمني",
    "بانتظار جهة أخرى",
    "ظروف جوية",
    "نقص في الطاقم",
  ],

  // --- الحقول ---------------------------------------------------------------
  // system: true  => لا يظهر في نموذج الإنشاء، تضبطه إجراءات سير العمل.
  // derived: true => يحسبه الخادم ولا يُقبل من المتصفح (المنطقة من المحطة).
  // refSource     => قائمة القيم تأتي من البيانات المرجعية لا من نص ثابت.
  fields: [
    {
      name: "source",
      type: "enum",
      label: "مصدر الطلب",
      optionsFrom: "sources",
      required: true,
      filter: true,
    },
    {
      name: "type",
      type: "enum",
      label: "نوع أمر العمل",
      optionsFrom: "orderTypes",
      required: true,
      inTable: true,
      filter: true,
    },
    {
      name: "station_code",
      type: "enum",
      label: "المحطة",
      refSource: "stations",
      required: true,
      inTable: true,
      filter: true,
    },
    {
      name: "region",
      type: "enum",
      label: "المنطقة",
      refSource: "regions",
      inTable: true,
      filter: true,
      derived: true,
      help: "تُحسب تلقائياً من المحطة المختارة.",
    },
    {
      name: "site",
      type: "text",
      label: "الموقع / نقطة الدخول",
      maxLength: 80,
    },
    {
      name: "equipment_type",
      type: "enum",
      label: "نوع المعدة",
      optionsFrom: "equipmentTypes",
      required: true,
      filter: true,
    },
    {
      name: "description",
      type: "longtext",
      label: "وصف المشكلة",
      required: true,
      maxLength: 600,
      help: "بيانات اصطناعية فقط — لا أسماء مشتركين ولا أرقام هواتف حقيقية.",
    },
    {
      name: "team_code",
      type: "enum",
      label: "الفريق المكلف",
      refSource: "teams",
      inTable: true,
      filter: true,
      system: true,
    },
    {
      name: "technician_code",
      type: "enum",
      label: "الفني المكلف",
      refSource: "technicians",
      filter: true,
      system: true,
    },
    {
      name: "delay_reason",
      type: "enum",
      label: "سبب التأخير",
      optionsFrom: "delayReasons",
      filter: true,
      system: true,
    },
    {
      name: "notes",
      type: "longtext",
      label: "ملاحظات التنفيذ",
      maxLength: 500,
      system: true,
    },
    {
      name: "supervisor_notes",
      type: "longtext",
      label: "ملاحظات المشرف",
      maxLength: 500,
      system: true,
    },
  ],

  // --- دورة حياة أمر العمل --------------------------------------------------
  // flow يحدّد الانتقالات المسموحة. الخادم يرفض أي انتقال غير مذكور هنا،
  // فلا يمكن مثلاً إغلاق أمر لم يُنجَز بعد.
  status: {
    label: "حالة الأمر",
    initial: "new",
    values: [
      { value: "new", label: "جديد", tone: "info" },
      { value: "pending_dispatch", label: "بانتظار التوزيع", tone: "info" },
      { value: "dispatched", label: "تم التوزيع", tone: "warn" },
      { value: "acknowledged", label: "تم الاستلام", tone: "warn" },
      { value: "en_route", label: "في الطريق", tone: "warn" },
      { value: "in_progress", label: "قيد التنفيذ", tone: "warn" },
      { value: "waiting_parts", label: "بانتظار قطع غيار", tone: "bad" },
      { value: "waiting_third_party", label: "بانتظار جهة أخرى", tone: "bad" },
      { value: "completed", label: "مكتمل", tone: "good" },
      { value: "closed", label: "مغلق", tone: "muted" },
      { value: "cancelled", label: "ملغي", tone: "muted" },
      // حالة مشتقة: يحسبها محرك SLA، ولا تُحفظ ولا تُختار يدوياً.
      { value: "overdue", label: "متأخر", tone: "bad", derived: true },
    ],
    flow: {
      new: ["pending_dispatch", "dispatched", "cancelled"],
      pending_dispatch: ["dispatched", "cancelled"],
      dispatched: ["acknowledged", "pending_dispatch", "cancelled"],
      acknowledged: [
        "en_route",
        "in_progress",
        "waiting_parts",
        "waiting_third_party",
        "cancelled",
      ],
      en_route: ["in_progress", "waiting_parts", "waiting_third_party", "cancelled"],
      in_progress: ["completed", "waiting_parts", "waiting_third_party", "cancelled"],
      waiting_parts: ["in_progress", "cancelled"],
      waiting_third_party: ["in_progress", "cancelled"],
      completed: ["closed", "in_progress"],
      closed: [],
      cancelled: [],
      overdue: [],
    },
  },

  // --- الأولويات ومحرك SLA --------------------------------------------------
  // كل أولوية تحمل ثلاثة أهداف بالدقائق:
  //   dispatch  = من الإنشاء إلى التوزيع
  //   response  = من الإنشاء إلى استلام الفريق
  //   resolve   = من الإنشاء إلى الإنجاز
  // الزمن الفعلي = الهدف × slaFactor لنوع أمر العمل.
  priority: {
    label: "الأولوية",
    initial: "medium",
    values: [
      {
        value: "critical",
        label: "حرج",
        tone: "bad",
        weight: 4,
        dispatch: 10,
        response: 30,
        resolve: 240,
      },
      {
        value: "high",
        label: "عالي",
        tone: "warn",
        weight: 3,
        dispatch: 15,
        response: 60,
        resolve: 480,
      },
      {
        value: "medium",
        label: "متوسط",
        tone: "info",
        weight: 2,
        dispatch: 30,
        response: 120,
        resolve: 1440,
      },
      {
        value: "low",
        label: "منخفض",
        tone: "muted",
        weight: 1,
        dispatch: 60,
        response: 480,
        resolve: 2880,
      },
    ],
    // عتبات التنبيه كنسبة مستهلكة من زمن SLA
    thresholds: { warning: 75, critical: 90 },
  },

  // --- مؤشرات اللوحة -------------------------------------------------------
  // sla و open و created حقول اصطناعية يفهمها محرك المؤشرات (lib/ops.ts).
  metrics: [
    { key: "today", label: "أوامر اليوم", kind: "count", where: { created: ["today"] } },
    {
      key: "new",
      label: "جديدة وبانتظار التوزيع",
      kind: "count",
      where: { status: ["new", "pending_dispatch"] },
    },
    {
      key: "dispatched",
      label: "موزّعة",
      kind: "count",
      where: { status: ["dispatched", "acknowledged"] },
    },
    {
      key: "in_progress",
      label: "قيد التنفيذ",
      kind: "count",
      where: { status: ["en_route", "in_progress", "waiting_parts", "waiting_third_party"] },
    },
    {
      key: "completed",
      label: "مكتملة ومغلقة",
      kind: "count",
      where: { status: ["completed", "closed"] },
    },
    {
      key: "critical_open",
      label: "حرجة مفتوحة",
      kind: "count",
      where: { priority: ["critical"], open: ["yes"] },
    },
    { key: "breached", label: "تجاوزت SLA", kind: "count", where: { sla: ["breached"] } },
    {
      key: "at_risk",
      label: "قريبة من تجاوز SLA",
      kind: "count",
      where: { sla: ["warning", "critical"] },
    },
    {
      key: "completion_rate",
      label: "نسبة الإنجاز",
      kind: "percent",
      where: { status: ["completed", "closed"] },
    },
    {
      key: "sla_compliance",
      // «الالتزام» = كل أمر لم يتجاوز مهلته: مفتوح داخل مهلته، أو أُنجِز في
      // الوقت. سرد الحالات يدوياً كان ينسى الأوامر المنجَزة ويعطي رقماً كارثياً.
      label: "الالتزام بـ SLA",
      kind: "percent",
      where: { sla: ["not_breached"] },
    },
    {
      key: "avg_response",
      label: "متوسط زمن الاستجابة",
      kind: "duration_avg",
      from: "created_at",
      to: "acknowledged_at",
      suffix: " د",
    },
    {
      key: "avg_close",
      label: "متوسط زمن الإغلاق",
      kind: "duration_avg",
      from: "created_at",
      to: "closed_at",
      suffix: " د",
    },
  ],

  // --- ميزات الذكاء الاصطناعي ----------------------------------------------
  // القاعدة المطبّقة في الشيفرة نفسها: لا إسناد آلي بلا تأكيد بشري.
  // كل اقتراح يعرض السبب ودرجة الثقة، ويمكن تجاوزه يدوياً دائماً.
  ai: {
    confirmationRequired: true,
    showReason: true,
    showConfidence: true,
    features: [
      { key: "smart_dispatch", label: "اقتراح الفريق الأنسب" },
      { key: "priority_prediction", label: "اقتراح الأولوية" },
      { key: "delay_prediction", label: "التنبؤ بالتأخير" },
      { key: "workload_balancing", label: "موازنة الأحمال" },
      { key: "operations_summary", label: "الملخص التشغيلي" },
    ],
  },

  // --- البيانات الاصطناعية -------------------------------------------------
  // نفس البذرة ⇒ نفس المحطات والفرق والفنيين على كل جهاز.
  seed: {
    stations: 30,
    teams: 10,
    technicians: 50,
    workOrders: 200,
    randomSeed: 42,
  },
} satisfies AppSpec;

export default spec;
