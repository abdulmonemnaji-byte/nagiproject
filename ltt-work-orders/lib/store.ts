// ============================================================================
// المخزن — الجزء الوحيد في التطبيق الذي يقرأ ويكتب البيانات
// ----------------------------------------------------------------------------
// ثلاثة أوضاع، يختار التطبيق بينها من متغيّرات البيئة وحدها. لا شيء يُعدَّل
// في الشيفرة عند الترقية من وضع إلى آخر:
//
//   memory    (الافتراضي، صفر إعداد) — في ذاكرة الخادم، تضيع عند إعادة التشغيل.
//   file      (محلي فقط) — ملف .data/db.json. لا يعمل على Vercel: نظام الملفات
//             هناك للقراءة فقط ويُعاد ضبطه مع كل نشر.
//   supabase  — قاعدة بيانات فعلية عبر واجهة REST المدمجة، بلا حزمة إضافية.
//             سكربت إنشاء الجداول في docs/SUPABASE.sql
//
// أمان: المفتاح الخادمي يُقرأ من process.env ولا يصل إلى المتصفح، لأن هذا
// الملف لا يُستورد إلا من الخادم (لا يحمل "use client" ولا يُستورد من مكوّن عميل).
// ============================================================================

import { promises as fs } from "node:fs";
import path from "node:path";
import type {
  AssignmentRow,
  AuditRow,
  NotificationRow,
  StatusHistoryRow,
  WorkOrder,
} from "@/lib/spec";
import { generateSeed, nextOrderId, type SeedData } from "@/lib/synthetic";

export type StorageMode = "memory" | "file" | "supabase";

export type TableName =
  | "work_orders"
  | "status_history"
  | "assignments"
  | "notifications"
  | "audit_logs";

const FILE_PATH = path.join(process.cwd(), ".data", "db.json");

function supabaseConfig() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key =
    process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  return { url: url.replace(/\/+$/, ""), key };
}

export function storageMode(): StorageMode {
  if (supabaseConfig()) return "supabase";
  if (process.env.DATA_FILE === "1") return "file";
  return "memory";
}

export function storageExplanation(): string {
  switch (storageMode()) {
    case "supabase":
      return "قاعدة بيانات Supabase — البيانات تبقى بعد إعادة التشغيل وبعد النشر.";
    case "file":
      return "ملف محلي .data/db.json — يبقى محلياً فقط، ولا يعمل على Vercel.";
    default:
      return "ذاكرة الخادم — البيانات تضيع عند إعادة تشغيل الخادم. هذا هو الوضع الافتراضي.";
  }
}

// ---------------------------------------------------------------------------
// وضع الذاكرة
// ---------------------------------------------------------------------------

// المخزن يعيش على globalThis لا في متغيّر وحدة (module). السبب ليس أناقة:
// Next.js يجمّع كل مسار في حزمة خادم مستقلة، فمتغيّر الوحدة يعطي *نسخة لكل
// مسار*. أثر ذلك أن أمراً يُنشأ في POST /api/records لا يجده
// GET /api/records/[id] فيرد 404 — وهو خطأ حقيقي اكتشفه scripts/smoke.mjs.
// وضع المخزن على globalThis يجعل النسخة واحدة داخل عملية الخادم، ويحفظه أيضاً
// من إعادة تحميل الوحدات (HMR) أثناء التطوير.
const memoryHost = globalThis as typeof globalThis & { __lttMemoryDb?: SeedData };

function memory(): SeedData {
  if (!memoryHost.__lttMemoryDb) {
    memoryHost.__lttMemoryDb = generateSeed(Date.now());
  }
  return memoryHost.__lttMemoryDb;
}

// ---------------------------------------------------------------------------
// وضع الملف
// ---------------------------------------------------------------------------

async function readFileDb(): Promise<SeedData> {
  try {
    const raw = await fs.readFile(FILE_PATH, "utf8");
    return JSON.parse(raw) as SeedData;
  } catch {
    // أول تشغيل: ننشئ الملف من البيانات الاصطناعية
    const seeded = generateSeed(Date.now());
    await writeFileDb(seeded);
    return seeded;
  }
}

async function writeFileDb(db: SeedData): Promise<void> {
  await fs.mkdir(path.dirname(FILE_PATH), { recursive: true });
  await fs.writeFile(FILE_PATH, JSON.stringify(db, null, 2), "utf8");
}

// ---------------------------------------------------------------------------
// وضع Supabase
// ---------------------------------------------------------------------------

async function supabase(pathAndQuery: string, init?: RequestInit) {
  const cfg = supabaseConfig();
  if (!cfg) throw new Error("supabase_not_configured");
  const res = await fetch(`${cfg.url}/rest/v1/${pathAndQuery}`, {
    ...init,
    headers: {
      apikey: cfg.key,
      Authorization: `Bearer ${cfg.key}`,
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`supabase_${res.status}`);
  return res;
}

// ---------------------------------------------------------------------------
// الواجهة الموحّدة على مستوى الجدول
// ---------------------------------------------------------------------------

export async function readTable<T>(name: TableName): Promise<T[]> {
  switch (storageMode()) {
    case "supabase": {
      const res = await supabase(`${name}?select=*`);
      return (await res.json()) as T[];
    }
    case "file": {
      const db = await readFileDb();
      return (db[name] ?? []) as unknown as T[];
    }
    default:
      return (memory()[name] ?? []) as unknown as T[];
  }
}

export async function insertRow<T extends { id: string }>(
  name: TableName,
  row: T,
): Promise<T> {
  switch (storageMode()) {
    case "supabase": {
      const res = await supabase(name, {
        method: "POST",
        headers: { Prefer: "return=representation" },
        body: JSON.stringify([row]),
      });
      const [saved] = (await res.json()) as T[];
      return saved ?? row;
    }
    case "file": {
      const db = await readFileDb();
      (db[name] as unknown as T[]).unshift(row);
      await writeFileDb(db);
      return row;
    }
    default: {
      (memory()[name] as unknown as T[]).unshift(row);
      return row;
    }
  }
}

export async function patchRow<T extends { id: string }>(
  name: TableName,
  id: string,
  patch: Record<string, unknown>,
): Promise<T | null> {
  switch (storageMode()) {
    case "supabase": {
      const res = await supabase(`${name}?id=eq.${encodeURIComponent(id)}`, {
        method: "PATCH",
        headers: { Prefer: "return=representation" },
        body: JSON.stringify(patch),
      });
      const [saved] = (await res.json()) as T[];
      return saved ?? null;
    }
    case "file": {
      const db = await readFileDb();
      const rows = db[name] as unknown as T[];
      const index = rows.findIndex((r) => String(r.id) === id);
      if (index === -1) return null;
      rows[index] = { ...rows[index], ...patch };
      await writeFileDb(db);
      return rows[index];
    }
    default: {
      const rows = memory()[name] as unknown as T[];
      const index = rows.findIndex((r) => String(r.id) === id);
      if (index === -1) return null;
      rows[index] = { ...rows[index], ...patch };
      return rows[index];
    }
  }
}

// ---------------------------------------------------------------------------
// دوال المجال — كل باقي التطبيق يستخدم هذه فقط
// ---------------------------------------------------------------------------

export async function listOrders(): Promise<WorkOrder[]> {
  const rows = await readTable<WorkOrder>("work_orders");
  return [...rows].sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
}

export async function getOrder(id: string): Promise<WorkOrder | null> {
  const rows = await readTable<WorkOrder>("work_orders");
  return rows.find((r) => String(r.id) === id) ?? null;
}

export async function createOrder(values: Record<string, unknown>): Promise<WorkOrder> {
  const now = new Date().toISOString();
  const existing = await readTable<WorkOrder>("work_orders");

  const row: WorkOrder = {
    // قيم افتراضية فارغة للحقول النظامية: تمنع ظهور undefined في الجدول
    // وفي ملف التصدير، وتجعل شكل السجل الجديد مطابقاً لشكل سجل مولّد.
    site: "",
    team_code: "",
    technician_code: "",
    delay_reason: "",
    notes: "",
    supervisor_notes: "",
    ...values,
    id: nextOrderId(existing),
    status: String(values.status ?? "new"),
    priority: String(values.priority ?? "medium"),
    created_at: now,
    updated_at: now,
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

  return insertRow<WorkOrder>("work_orders", row);
}

export async function updateOrder(
  id: string,
  patch: Record<string, unknown>,
): Promise<WorkOrder | null> {
  return patchRow<WorkOrder>("work_orders", id, {
    ...patch,
    updated_at: new Date().toISOString(),
  });
}

export async function listHistory(orderId?: string): Promise<StatusHistoryRow[]> {
  const rows = await readTable<StatusHistoryRow>("status_history");
  const filtered = orderId ? rows.filter((r) => r.work_order_id === orderId) : rows;
  return [...filtered].sort((a, b) => a.at.localeCompare(b.at));
}

export async function addHistory(row: StatusHistoryRow): Promise<StatusHistoryRow> {
  return insertRow("status_history", row);
}

export async function listAssignments(orderId?: string): Promise<AssignmentRow[]> {
  const rows = await readTable<AssignmentRow>("assignments");
  const filtered = orderId ? rows.filter((r) => r.work_order_id === orderId) : rows;
  return [...filtered].sort((a, b) => a.at.localeCompare(b.at));
}

export async function addAssignment(row: AssignmentRow): Promise<AssignmentRow> {
  return insertRow("assignments", row);
}

export async function listNotifications(): Promise<NotificationRow[]> {
  const rows = await readTable<NotificationRow>("notifications");
  return [...rows].sort((a, b) => b.at.localeCompare(a.at));
}

export async function addNotification(row: NotificationRow): Promise<NotificationRow> {
  return insertRow("notifications", row);
}

export async function listAudit(): Promise<AuditRow[]> {
  const rows = await readTable<AuditRow>("audit_logs");
  return [...rows].sort((a, b) => b.at.localeCompare(a.at));
}

export async function addAudit(row: AuditRow): Promise<AuditRow> {
  return insertRow("audit_logs", row);
}

/** عدّاد بسيط لتوليد معرّفات فرعية فريدة داخل نفس الجلسة */
export function newId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.floor(Math.random() * 1000)
    .toString(36)
    .padStart(2, "0")}`;
}
