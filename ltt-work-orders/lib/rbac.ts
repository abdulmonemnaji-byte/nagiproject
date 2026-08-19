// ============================================================================
// الصلاحيات (RBAC)
// ----------------------------------------------------------------------------
// قاعدتان لا تُخترقان في هذا الملف:
//
//   1) إخفاء زر ليس حماية. كل مسار API يستدعي requirePermission قبل أي كتابة،
//      والواجهة تخفي ما لا يُسمح به فقط لتقليل الضجيج.
//   2) الصلاحية وحدها لا تكفي — هناك نطاق (scope): قائد الفريق يرى أوامر
//      فريقه، والفني يرى أوامره هو. النطاق يُطبَّق في الخادم أيضاً.
//
// ملاحظة صريحة للتدريب: لا يوجد تسجيل دخول حقيقي في هذا الإصدار. الدور
// يُختار من شريط علوي ويُحفظ في كوكي. هذا كافٍ لإثبات منطق الصلاحيات
// وغير كافٍ للإنتاج — انظر SECURITY-SIGNOFF.md.
// ============================================================================

export type Role =
  | "admin"
  | "operations_manager"
  | "dispatcher"
  | "team_leader"
  | "technician"
  | "viewer";

export type Permission =
  | "view_dashboard"
  | "view_all_orders"
  | "create_order"
  | "dispatch_order"
  | "reassign_order"
  | "acknowledge_order"
  | "update_status"
  | "assign_technician"
  | "add_notes"
  | "add_attachment"
  | "supervisor_notes"
  | "complete_order"
  | "close_order"
  | "cancel_order"
  | "approve_escalation"
  | "manage_reference"
  | "manage_users"
  | "view_reports"
  | "export_data"
  | "view_audit"
  | "run_ai";

export interface RoleDefinition {
  role: Role;
  label: string;
  /** وصف قصير يظهر في مبدّل الأدوار */
  hint: string;
  permissions: readonly Permission[];
  /** نطاق الرؤية: كل الأوامر، أوامر الفريق، أو الأوامر المسندة للفني */
  scope: "all" | "team" | "own";
}

const ALL: readonly Permission[] = [
  "view_dashboard",
  "view_all_orders",
  "create_order",
  "dispatch_order",
  "reassign_order",
  "acknowledge_order",
  "update_status",
  "assign_technician",
  "add_notes",
  "add_attachment",
  "supervisor_notes",
  "complete_order",
  "close_order",
  "cancel_order",
  "approve_escalation",
  "manage_reference",
  "manage_users",
  "view_reports",
  "export_data",
  "view_audit",
  "run_ai",
];

export const ROLES: readonly RoleDefinition[] = [
  {
    role: "admin",
    label: "مدير النظام",
    hint: "كل الصلاحيات: المستخدمون، المناطق، المحطات، أنواع الأوامر، SLA.",
    permissions: ALL,
    scope: "all",
  },
  {
    role: "operations_manager",
    label: "مدير العمليات",
    hint: "يرى كل شيء، يعيد التوزيع، يعتمد التصعيدات، ويقرأ التقارير.",
    permissions: [
      "view_dashboard",
      "view_all_orders",
      "dispatch_order",
      "reassign_order",
      "supervisor_notes",
      "add_notes",
      "close_order",
      "cancel_order",
      "approve_escalation",
      "view_reports",
      "export_data",
      "view_audit",
      "run_ai",
    ],
    scope: "all",
  },
  {
    role: "dispatcher",
    label: "موزّع أوامر العمل",
    hint: "ينشئ الأوامر ويوزّعها ويعيد توزيعها ويتابع التنفيذ.",
    permissions: [
      "view_dashboard",
      "view_all_orders",
      "create_order",
      "dispatch_order",
      "reassign_order",
      "add_notes",
      "cancel_order",
      "view_reports",
      "export_data",
      "run_ai",
    ],
    scope: "all",
  },
  {
    role: "team_leader",
    label: "قائد فريق",
    hint: "يرى أوامر فريقه، يؤكد الاستلام، يعيّن فنياً، ويحدّث التنفيذ.",
    permissions: [
      "view_dashboard",
      "acknowledge_order",
      "update_status",
      "assign_technician",
      "add_notes",
      "add_attachment",
      "complete_order",
      "view_reports",
    ],
    scope: "team",
  },
  {
    role: "technician",
    label: "فني",
    hint: "يرى الأوامر المسندة إليه، يؤكد الاستلام، ينفّذ، ويغلق بعد الإنجاز.",
    permissions: [
      "view_dashboard",
      "acknowledge_order",
      "update_status",
      "add_notes",
      "add_attachment",
      "complete_order",
      "close_order",
    ],
    scope: "own",
  },
  {
    role: "viewer",
    label: "مشاهد",
    hint: "لوحات المعلومات والتقارير فقط، بلا أي تعديل.",
    permissions: ["view_dashboard", "view_reports"],
    scope: "all",
  },
];

const BY_ROLE = new Map(ROLES.map((r) => [r.role, r]));

export function isRole(value: unknown): value is Role {
  return typeof value === "string" && BY_ROLE.has(value as Role);
}

export function roleDefinition(role: Role): RoleDefinition {
  return BY_ROLE.get(role) ?? ROLES[ROLES.length - 1];
}

export function roleLabel(role: string): string {
  return isRole(role) ? roleDefinition(role).label : role;
}

export function can(role: Role, permission: Permission): boolean {
  return roleDefinition(role).permissions.includes(permission);
}

// ---------------------------------------------------------------------------
// الجلسة — من يتصرّف الآن، وبأي نطاق
// ---------------------------------------------------------------------------

export interface Session {
  role: Role;
  /** يخص قائد الفريق: أي فريق يقود */
  team_code: string | null;
  /** يخص الفني: أي فني هو */
  technician_code: string | null;
}

export const DEFAULT_SESSION: Session = {
  role: "dispatcher",
  team_code: null,
  technician_code: null,
};

/**
 * هل يستطيع صاحب هذه الجلسة رؤية هذا الأمر؟
 * تُستدعى في الخادم قبل إرجاع أي صف، لا في الواجهة فقط.
 */
export function canSeeOrder(
  session: Session,
  // نقبل أي سجل يحمل هذين الحقلين — لا نستورد نوع أمر العمل كاملاً حتى يبقى
  // ملف الصلاحيات مستقلاً عن نموذج البيانات.
  order: { [key: string]: unknown; team_code?: unknown; technician_code?: unknown },
): boolean {
  const scope = roleDefinition(session.role).scope;
  if (scope === "all") return true;
  if (scope === "team") {
    return !!session.team_code && String(order.team_code ?? "") === session.team_code;
  }
  return (
    !!session.technician_code &&
    String(order.technician_code ?? "") === session.technician_code
  );
}

/** رسالة رفض موحّدة — لا تُسرّب معلومة عن سبب الرفض الداخلي */
export function denial(permission: Permission): { error: string; message: string } {
  return {
    error: "forbidden",
    message: `لا تملك صلاحية «${permission}» بدورك الحالي.`,
  };
}
