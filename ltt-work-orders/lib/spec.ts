// ============================================================================
// عقد المواصفة (App Spec)
// ----------------------------------------------------------------------------
// هذا الملف يعرّف *شكل* المواصفة فقط، ولا يحتوي بيانات مشروع معيّن.
// القرارات التشغيلية كلها في app.spec.ts، وكل شيء آخر يقرأ منه:
// الجدول، النموذج، الفلاتر، التحقق، البيانات الاصطناعية، المؤشرات، محرك SLA.
//
// الملف نقي (pure): لا قراءة ملفات ولا متغيّرات بيئة، حتى يصلح للاستيراد
// في مكوّنات الخادم والعميل معاً.
// ============================================================================

export type FieldType = "text" | "longtext" | "enum" | "number" | "date" | "boolean";

/** ألوان الحالة — أسماء دلالية لا ألوان مباشرة، فتتغيّر الهوية من مكان واحد */
export type Tone = "info" | "warn" | "good" | "bad" | "muted";

/** مصادر القيم المرجعية: قوائم تُولَّد في lib/reference.ts لا تُكتب في المواصفة */
export type RefSource = "stations" | "teams" | "technicians" | "regions";

/** قوائم ثابتة معرّفة داخل المواصفة نفسها */
export type OptionsSource =
  | "sources"
  | "orderTypes"
  | "equipmentTypes"
  | "delayReasons"
  | "stationTypes"
  | "specialties";

export interface FieldSpec {
  /** اسم الحقل في البيانات وفي الـ API — إنجليزي، snake_case */
  name: string;
  type: FieldType;
  /** التسمية الظاهرة للمستخدم */
  label: string;
  /** قيم مكتوبة مباشرة (نادر — الأفضل optionsFrom أو refSource) */
  options?: readonly string[];
  /** القيم تأتي من قائمة ثابتة في المواصفة */
  optionsFrom?: OptionsSource;
  /** القيم تأتي من البيانات المرجعية المولّدة */
  refSource?: RefSource;
  required?: boolean;
  maxLength?: number;
  min?: number;
  max?: number;
  /** يظهر كعمود في جدول أوامر العمل */
  inTable?: boolean;
  /** يظهر كفلتر متقدّم */
  filter?: boolean;
  /** يُعرض كشارة ملوّنة بدل نص عادي */
  badge?: boolean;
  /** لا يظهر في نموذج الإنشاء — تضبطه إجراءات سير العمل */
  system?: boolean;
  /** يحسبه الخادم ولا يُقبل من المتصفح */
  derived?: boolean;
  /** نص مساعدة أسفل الحقل */
  help?: string;
}

export interface StatusValue {
  value: string;
  label: string;
  tone: Tone;
  /** حالة يحسبها النظام (مثل «متأخر») ولا يختارها مستخدم */
  derived?: boolean;
}

export interface StatusSpec {
  label: string;
  values: readonly StatusValue[];
  /** الحالة التي يبدأ بها أي أمر جديد */
  initial: string;
  /** الانتقالات المسموحة: من حالة => الحالات التي يجوز الانتقال إليها */
  flow: Record<string, readonly string[]>;
}

export interface PriorityValue {
  value: string;
  label: string;
  tone: Tone;
  /** ثقل الأولوية في ترتيب قائمة التوزيع */
  weight: number;
  /** أهداف SLA بالدقائق من لحظة الإنشاء */
  dispatch: number;
  response: number;
  resolve: number;
}

export interface PrioritySpec {
  label: string;
  values: readonly PriorityValue[];
  initial: string;
  /** عتبات التنبيه كنسبة مئوية من زمن SLA المستهلك */
  thresholds: { warning: number; critical: number };
}

export interface OrderTypeSpec {
  value: string;
  label: string;
  /** معامل توسيع أزمنة SLA لهذا النوع */
  slaFactor: number;
  /** التخصص المطلوب — يستخدمه محرك اقتراح الفريق */
  specialty: string;
}

export interface RegionSpec {
  code: string;
  name: string;
  lat: number;
  lng: number;
}

export type MetricKind = "count" | "sum" | "avg" | "percent" | "duration_avg";

export interface MetricSpec {
  key: string;
  label: string;
  kind: MetricKind;
  /** مطلوب مع sum و avg */
  field?: string;
  /** مطلوبان مع duration_avg — طرفا الفترة الزمنية */
  from?: string;
  to?: string;
  /**
   * شرط المطابقة: اسم الحقل => القيم المقبولة.
   * يفهم أيضاً حقولاً اصطناعية: sla و open و created و assigned.
   */
  where?: Record<string, readonly string[] | undefined>;
  suffix?: string;
}

export type AiFeatureKey =
  | "smart_dispatch"
  | "priority_prediction"
  | "delay_prediction"
  | "workload_balancing"
  | "operations_summary";

export interface AiFeatureSpec {
  key: AiFeatureKey;
  label: string;
}

export interface AiSpec {
  /** لا إسناد آلي بلا تأكيد بشري — مطبّقة في lib/workflow.ts */
  confirmationRequired: boolean;
  showReason: boolean;
  showConfidence: boolean;
  features: readonly AiFeatureSpec[];
}

export interface AppSpec {
  app: {
    name: string;
    nameEn: string;
    org: string;
    locale: string;
    dir: "rtl" | "ltr";
  };
  record: {
    key: string;
    label: string;
    labelPlural: string;
    idPrefix: string;
  };
  regions: readonly RegionSpec[];
  stationTypes: readonly string[];
  specialties: readonly string[];
  orderTypes: readonly OrderTypeSpec[];
  equipmentTypes: readonly string[];
  sources: readonly string[];
  delayReasons: readonly string[];
  fields: readonly FieldSpec[];
  status: StatusSpec;
  priority: PrioritySpec;
  metrics: readonly MetricSpec[];
  ai: AiSpec;
  seed: {
    stations: number;
    teams: number;
    technicians: number;
    workOrders: number;
    randomSeed: number;
  };
}

// ---------------------------------------------------------------------------
// شكل أمر العمل الواحد
// ---------------------------------------------------------------------------

/** مرفق: نسجّل البيانات الوصفية فقط. رفع الملفات الفعلي يحتاج تخزين كائنات. */
export interface Attachment {
  name: string;
  kind: string;
  note?: string;
  added_by: string;
  at: string;
}

/** اقتراح ذكاء اصطناعي مرفق بأمر عمل — مع السبب ودرجة الثقة دائماً */
export interface AiSuggestion {
  feature: string;
  value: string;
  label: string;
  reason: string;
  confidence: number;
  mode: string;
  at: string;
  /** null = لم يُراجع بعد، true = اعتُمد، false = رُفض */
  accepted: boolean | null;
}

export interface WorkOrder {
  id: string;
  status: string;
  priority: string;
  created_at: string;
  updated_at: string;
  /** طوابع دورة الحياة — null حتى تحدث الخطوة فعلياً */
  dispatched_at: string | null;
  acknowledged_at: string | null;
  started_at: string | null;
  completed_at: string | null;
  closed_at: string | null;
  /** عدد مرات إعادة التوزيع — مؤشر أداء بحد ذاته */
  reassign_count: number;
  /** صُعّد بسبب تجاوز SLA */
  escalated: boolean;
  attachments: Attachment[];
  ai: AiSuggestion | null;
  [field: string]: unknown;
}

/** سطر في سجل تغيّر الحالة — أساس الـ Timeline */
export interface StatusHistoryRow {
  id: string;
  work_order_id: string;
  from_status: string | null;
  to_status: string;
  at: string;
  actor_role: string;
  note: string;
}

/** سطر إسناد — يوثّق كل توزيع وإعادة توزيع مع سببها */
export interface AssignmentRow {
  id: string;
  work_order_id: string;
  team_code: string;
  technician_code: string | null;
  at: string;
  actor_role: string;
  reason: string;
  /** true إذا كان هذا إسناداً بديلاً لإسناد سابق */
  is_reassignment: boolean;
  /** هل جاء الإسناد من اقتراح ذكاء اصطناعي اعتمده مستخدم؟ */
  from_ai_suggestion: boolean;
}

export interface AuditRow {
  id: string;
  at: string;
  actor_role: string;
  action: string;
  entity: string;
  entity_id: string;
  summary: string;
}

export interface NotificationRow {
  id: string;
  at: string;
  event: string;
  title: string;
  body: string;
  tone: Tone;
  work_order_id: string | null;
  /** الأدوار التي يخصّها هذا الإشعار */
  audience: string[];
  read: boolean;
}

// ---------------------------------------------------------------------------
// دوال مساعدة يستخدمها باقي التطبيق
// ---------------------------------------------------------------------------

export function fieldByName(spec: AppSpec, name: string): FieldSpec | undefined {
  return spec.fields.find((f) => f.name === name);
}

/** أعمدة الجدول بالترتيب المعرّف في المواصفة */
export function tableFields(spec: AppSpec): FieldSpec[] {
  return spec.fields.filter((f) => f.inTable);
}

/** الحقول التي تُبنى منها الفلاتر المتقدمة */
export function filterFields(spec: AppSpec): FieldSpec[] {
  return spec.fields.filter((f) => f.filter && f.type === "enum");
}

/** حقول نموذج الإنشاء: بلا الحقول النظامية ولا المشتقة */
export function formFields(spec: AppSpec): FieldSpec[] {
  return spec.fields.filter((f) => !f.system && !f.derived);
}

/** الحالات القابلة للاختيار — نستبعد المشتقة مثل «متأخر» */
export function realStatuses(spec: AppSpec): StatusValue[] {
  return spec.status.values.filter((s) => !s.derived);
}

export function statusValue(spec: AppSpec, value: string): StatusValue {
  return (
    spec.status.values.find((s) => s.value === value) ?? {
      value,
      label: value,
      tone: "muted",
    }
  );
}

export function priorityValue(spec: AppSpec, value: string): PriorityValue {
  return (
    spec.priority.values.find((p) => p.value === value) ??
    spec.priority.values[spec.priority.values.length - 1]
  );
}

export function orderType(spec: AppSpec, value: string): OrderTypeSpec | undefined {
  return spec.orderTypes.find((t) => t.value === value);
}

export function regionByCode(spec: AppSpec, code: string): RegionSpec | undefined {
  return spec.regions.find((r) => r.code === code || r.name === code);
}

/** الانتقالات المسموحة من حالة معيّنة — مصدر الحقيقة الوحيد لأزرار الإجراءات */
export function allowedTransitions(spec: AppSpec, from: string): string[] {
  return [...(spec.status.flow[from] ?? [])];
}

/** هل أمر العمل مفتوح؟ (لم يُغلق ولم يُلغَ ولم يُنجَز) */
export function isOpen(status: string): boolean {
  return !["completed", "closed", "cancelled"].includes(status);
}

/** هل الأمر بانتظار التوزيع؟ — مدخل مركز التوزيع */
export function isUndispatched(row: WorkOrder): boolean {
  return (
    !row.team_code &&
    ["new", "pending_dispatch"].includes(row.status)
  );
}

/** تحويل النغمة الدلالية إلى أصناف Tailwind — مكان واحد لتغيير الألوان */
export function toneClasses(tone: Tone): string {
  switch (tone) {
    case "good":
      return "bg-good/10 text-good border-good/30";
    case "warn":
      return "bg-warn/10 text-warn border-warn/30";
    case "bad":
      return "bg-bad/10 text-bad border-bad/30";
    case "info":
      return "bg-accent/10 text-accent border-accent/30";
    default:
      return "bg-inset text-muted border-border";
  }
}

/** لون خط/خلفية صريح للرسوم البيانية — SVG لا يفهم أصناف Tailwind الشرطية */
export function toneVar(tone: Tone): string {
  switch (tone) {
    case "good":
      return "var(--good)";
    case "warn":
      return "var(--warn)";
    case "bad":
      return "var(--bad)";
    case "info":
      return "var(--accent)";
    default:
      return "var(--mute)";
  }
}
