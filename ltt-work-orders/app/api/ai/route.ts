// ============================================================================
// POST /api/ai — الميزات الذكية الخمس
// ----------------------------------------------------------------------------
// يعمل من الخادم فقط، لأن مفتاح المزوّد يجب ألا يصل إلى المتصفح أبداً.
//
// أربع حمايات مطبّقة هنا:
//   • صلاحية run_ai — المشاهد لا يستهلك نداءات نموذج.
//   • حد بسيط للمعدّل (في الذاكرة) — الحلقة اللانهائية أشهر فاتورة أولى.
//   • تنقيح المدخلات قبل الإرسال (داخل lib/ai.ts).
//   • فشل معلوم بدل انهيار: عند تعطّل المزوّد نعود إلى نتيجة القواعد.
//
// وقاعدة لا تقنية: هذا المسار *يقترح* فقط. لا يكتب على أمر العمل شيئاً.
// الاعتماد يحدث في PATCH /api/records/[id] أو POST /api/dispatch بعد نقرة.
// ============================================================================

import { NextResponse, type NextRequest } from "next/server";
import { spec } from "@/app.spec";
import { can } from "@/lib/rbac";
import { getSession } from "@/lib/session";
import { scopeRows } from "@/lib/query";
import { getOrder, listOrders } from "@/lib/store";
import { cleanId, cleanReason } from "@/lib/validate";
import { runAi } from "@/lib/ai";
import type { AiFeatureKey } from "@/lib/spec";

export const dynamic = "force-dynamic";

// حد معدّل بسيط: نافذة دقيقة واحدة لكل عنوان. كافٍ لتطبيق داخلي، وليس حلاً
// موزّعاً — على عدة نسخ من الخادم يحتاج مخزناً مشتركاً.
const WINDOW_MS = 60_000;
const MAX_CALLS = 30;
const calls = new Map<string, { count: number; resetAt: number }>();

function rateLimited(key: string): boolean {
  const now = Date.now();
  const entry = calls.get(key);
  if (!entry || now > entry.resetAt) {
    calls.set(key, { count: 1, resetAt: now + WINDOW_MS });
    return false;
  }
  entry.count += 1;
  return entry.count > MAX_CALLS;
}

const FEATURES = spec.ai.features.map((f) => f.key) as string[];

export async function POST(request: NextRequest) {
  const session = await getSession();
  if (!can(session.role, "run_ai")) {
    return NextResponse.json(
      { error: "forbidden", message: "دورك الحالي لا يسمح باستخدام الميزات الذكية." },
      { status: 403 },
    );
  }

  const client = request.headers.get("x-forwarded-for") ?? "local";
  if (rateLimited(client)) {
    return NextResponse.json(
      { error: "rate_limited", message: "طلبات كثيرة. انتظر دقيقة." },
      { status: 429 },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "invalid_json", message: "جسم الطلب ليس JSON صالحاً." },
      { status: 400 },
    );
  }

  const input = (body ?? {}) as Record<string, unknown>;
  const feature = cleanReason(input.feature, 40);

  if (!FEATURES.includes(feature)) {
    return NextResponse.json(
      { error: "unknown_feature", message: `ميزة غير معروفة. المتاح: ${FEATURES.join(", ")}` },
      { status: 400 },
    );
  }

  const nowMs = Date.now();
  const rows = scopeRows(await listOrders(), session);

  // أمر قائم إن أُرسل معرّفه، أو مسودة من النموذج قبل الحفظ
  const orderId = input.order_id ? cleanId(String(input.order_id)) : null;
  const order = orderId ? await getOrder(orderId) : null;

  if (orderId && !order) {
    return NextResponse.json(
      { error: "not_found", message: "أمر العمل غير موجود." },
      { status: 404 },
    );
  }

  const draft = {
    type: cleanReason(input.type, 40),
    description: cleanReason(input.description, 600),
    station_code: cleanReason(input.station_code, 20),
    equipment_type: cleanReason(input.equipment_type, 60),
  };

  const result = await runAi({
    feature: feature as AiFeatureKey,
    order,
    draft,
    rows,
    nowMs,
  });

  // سطر سجل واحد: بلا محتوى المدخلات، ومع ما يكفي للتشخيص وتتبّع التكلفة
  console.log(
    JSON.stringify({
      event: "ai_call",
      feature: result.feature,
      mode: result.mode,
      model: result.model,
      prompt_version: result.prompt_version,
      source: result.source,
      fallback: result.fallback,
      ok: result.ok,
      latency_ms: result.latency_ms,
      redactions: result.redactions,
      order_id: orderId,
      role: session.role,
    }),
  );

  // 200 حتى في الفشل المُعالَج: الواجهة تعرض السبب ولا تنهار
  return NextResponse.json(result, { status: result.ok ? 200 : 200 });
}
