// ============================================================================
// اختبار دخان (Smoke Test) على واجهة الـ API
// ----------------------------------------------------------------------------
// الغرض: تحويل «يبدو أنه يعمل» إلى مخرَج يمكن لصقه في تقرير.
//
// التشغيل (والخادم يعمل في نافذة أخرى):
//   npm run dev            # نافذة أولى
//   node scripts/smoke.mjs # نافذة ثانية
//
// يفحص أربعة أشياء لا يكفي فيها النظر إلى الشاشة:
//   1) المسار السعيد: قائمة، إنشاء، توزيع، انتقال حالة.
//   2) المسار السالب: مدخلات ناقصة، انتقال غير مسموح، سبب تأخير مفقود.
//   3) الصلاحيات: نفس الطلب بدور «مشاهد» يجب أن يُرفض بـ 403.
//   4) الأثر: هل ظهرت العملية في سجل التدقيق فعلاً؟
//
// ملاحظة: التنفيذ يكتب بيانات جديدة على مخزن التطوير. هذا مقصود — الاختبار
// يجب أن يمرّ على نفس المسارات التي يستخدمها المتصفح، لا على مسار خاص به.
// ============================================================================

const BASE = process.env.BASE_URL ?? "http://localhost:3000";

const DISPATCHER = encodeURIComponent(
  JSON.stringify({ role: "dispatcher", team_code: null, technician_code: null }),
);
const VIEWER = encodeURIComponent(
  JSON.stringify({ role: "viewer", team_code: null, technician_code: null }),
);
const MANAGER = encodeURIComponent(
  JSON.stringify({ role: "operations_manager", team_code: null, technician_code: null }),
);
const LEADER_ROLE = (teamCode) =>
  encodeURIComponent(JSON.stringify({ role: "team_leader", team_code: teamCode, technician_code: null }));

let passed = 0;
let failed = 0;
const failures = [];

function ok(name, condition, detail = "") {
  if (condition) {
    passed += 1;
    console.log(`PASS  ${name}`);
  } else {
    failed += 1;
    failures.push(`${name}${detail ? ` — ${detail}` : ""}`);
    console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ""}`);
  }
}

async function call(path, { method = "GET", body, session = DISPATCHER } = {}) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      "Content-Type": "application/json",
      Cookie: `ltt_session=${session}`,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    /* ليست JSON — التصدير مثلاً */
  }
  return { status: res.status, json, text, headers: res.headers };
}

console.log(`\nاختبار الدخان على ${BASE}\n${"-".repeat(70)}`);

// ---------------------------------------------------------------------------
// 1) القراءة
// ---------------------------------------------------------------------------
const summary = await call("/api/summary");
ok("GET /api/summary يعيد 200", summary.status === 200, `status=${summary.status}`);
ok(
  "المؤشرات محسوبة وغير فارغة",
  Array.isArray(summary.json?.metrics) && summary.json.metrics.length > 0,
);
ok(
  "البيانات الاصطناعية مُحمَّلة (200 أمر عمل)",
  summary.json?.total >= 190,
  `total=${summary.json?.total}`,
);

const list = await call("/api/records?pageSize=5");
ok("GET /api/records يعيد 200", list.status === 200);
ok("الصفحة تعيد 5 صفوف", list.json?.rows?.length === 5, `rows=${list.json?.rows?.length}`);
ok(
  "كل صف يحمل حالة SLA محسوبة",
  list.json?.rows?.every((r) => r.sla && typeof r.sla.percent === "number"),
);

const slaFilter = await call("/api/records?sla=breached&pageSize=200");
ok("فلتر SLA=breached يقلّل العدد", slaFilter.json?.total <= list.json?.total);
ok(
  "كل نتيجة في فلتر breached متجاوزة فعلاً",
  (slaFilter.json?.rows ?? []).every((r) => r.sla.state === "breached"),
);

// ---------------------------------------------------------------------------
// 2) التحقق من المدخلات (المسار السالب أولاً)
// ---------------------------------------------------------------------------
const empty = await call("/api/records", { method: "POST", body: {} });
ok("POST /api/records بجسم فارغ يُرفض 400", empty.status === 400, `status=${empty.status}`);
ok(
  "الرفض يذكر الحقول المطلوبة بالاسم",
  !!empty.json?.errors?.description && !!empty.json?.errors?.station_code,
  JSON.stringify(empty.json?.errors ?? {}),
);

const badEnum = await call("/api/records", {
  method: "POST",
  body: {
    source: "مركز الاتصال",
    type: "not_a_real_type",
    station_code: "STN-TRP-01",
    equipment_type: "هوائي",
    description: "اختبار قيمة غير مسموحة في حقل قائمة",
    priority: "medium",
  },
});
ok("قيمة enum غير مسموحة تُرفض 400", badEnum.status === 400);
ok("الرفض يشير إلى حقل النوع", !!badEnum.json?.errors?.type);

const badPriority = await call("/api/records", {
  method: "POST",
  body: {
    source: "مركز الاتصال",
    type: "network_fault",
    station_code: "STN-TRP-01",
    equipment_type: "هوائي",
    description: "اختبار أولوية غير موجودة",
    priority: "super_urgent",
  },
});
ok("أولوية غير موجودة تُرفض 400", badPriority.status === 400);

// ---------------------------------------------------------------------------
// 3) المسار السعيد: إنشاء ← توزيع ← استلام
// ---------------------------------------------------------------------------
const created = await call("/api/records", {
  method: "POST",
  body: {
    source: "نظام المراقبة NMS",
    type: "power_outage",
    station_code: "STN-BEN-02",
    // المنطقة تُرسل خطأً عن قصد: يجب أن يتجاهلها الخادم ويشتقّها من المحطة
    region: "TRP",
    site: "غرفة المعدات",
    equipment_type: "مولد كهربائي",
    description: "اختبار دخان: انقطاع التيار والمولد لا يعمل تلقائياً",
    priority: "critical",
  },
});
ok("POST /api/records صالح يعيد 201", created.status === 201, `status=${created.status}`);
const newId = created.json?.id;
ok("الأمر الجديد له معرّف", typeof newId === "string" && newId.startsWith("WO-"), String(newId));
ok(
  "المنطقة مشتقة من المحطة لا من المتصفح (BEN لا TRP)",
  created.json?.region === "BEN",
  `region=${created.json?.region}`,
);
ok("الأمر يبدأ بحالة جديد", created.json?.status === "new", `status=${created.json?.status}`);
ok("مهلة التوزيع الحرجة قصيرة (< 60 د)", (created.json?.sla?.target ?? 999) <= 60);

const badTeam = await call("/api/dispatch", {
  method: "POST",
  body: { order_id: newId, team_code: "TM-99" },
});
ok("التوزيع على فريق غير موجود يُرفض 400", badTeam.status === 400, `status=${badTeam.status}`);

// نختار فريقاً من نفس المنطقة عبر اقتراح المحرك
const suggestion = await call("/api/ai", {
  method: "POST",
  body: { feature: "smart_dispatch", order_id: newId },
});
ok("اقتراح الفريق يعمل بلا مفتاح نموذج", suggestion.json?.ok === true);
const suggestedTeam = suggestion.json?.data?.suggestion?.team_code;
ok("الاقتراح يحمل كود فريق", typeof suggestedTeam === "string", String(suggestedTeam));
ok(
  "الاقتراح يحمل سبباً ودرجة ثقة",
  !!suggestion.json?.data?.suggestion?.reason &&
    typeof suggestion.json?.data?.suggestion?.confidence === "number",
);
ok(
  "الفريق المقترح من قائمة المرشّحين",
  (suggestion.json?.data?.candidates ?? []).some((c) => c.team_code === suggestedTeam),
);
const beforeDispatch = await call(`/api/records/${newId}`);
ok("قراءة الأمر الجديد بمعرّفه تنجح", beforeDispatch.status === 200, `status=${beforeDispatch.status}`);
ok(
  "الاقتراح وحده لم يُسند الأمر (لا إسناد آلي)",
  beforeDispatch.status === 200 && !beforeDispatch.json?.order?.team_code,
);

const dispatched = await call("/api/dispatch", {
  method: "POST",
  body: {
    order_id: newId,
    team_code: suggestedTeam,
    reason: "اعتماد اقتراح المحرك في اختبار الدخان",
    from_ai_suggestion: true,
    override: true,
  },
});
ok("التوزيع ينجح 200", dispatched.status === 200, dispatched.json?.message ?? "");
ok("الحالة صارت «تم التوزيع»", dispatched.json?.order?.status === "dispatched");
ok("طابع وقت التوزيع مكتوب", !!dispatched.json?.order?.dispatched_at);

// فصل الأدوار: الموزّع يوزّع، ولا يؤكد الاستلام نيابة عن الفريق.
// هذا ليس تفصيلاً شكلياً — لو استطاع الموزّع تأكيد الاستلام لصار «متوسط زمن
// الاستجابة» رقماً يقيس نشاط الموزّع لا وصول الفريق إلى الموقع.
const dispatcherAck = await call(`/api/records/${newId}`, {
  method: "PATCH",
  body: { action: "status", status: "acknowledged" },
});
ok(
  "الموزّع لا يؤكد الاستلام نيابة عن الفريق (403)",
  dispatcherAck.status === 403,
  `status=${dispatcherAck.status}`,
);

// بقية دورة الحياة بدور قائد الفريق المكلّف
const leader = LEADER_ROLE(suggestedTeam);

const ack = await call(`/api/records/${newId}`, {
  method: "PATCH",
  session: leader,
  body: { action: "status", status: "acknowledged", note: "اختبار دخان: تأكيد الاستلام" },
});
ok("قائد الفريق يؤكد الاستلام (200)", ack.status === 200, ack.json?.message ?? "");
ok("طابع وقت الاستلام مكتوب", !!ack.json?.order?.acknowledged_at);

// ---------------------------------------------------------------------------
// 4) قواعد سير العمل
// ---------------------------------------------------------------------------
const illegal = await call(`/api/records/${newId}`, {
  method: "PATCH",
  session: MANAGER,
  body: { action: "status", status: "closed" },
});
ok(
  "الإغلاق من «تم الاستلام» مرفوض 409 (انتقال غير مسموح)",
  illegal.status === 409,
  `status=${illegal.status}`,
);

const noReason = await call(`/api/records/${newId}`, {
  method: "PATCH",
  session: leader,
  body: { action: "status", status: "waiting_parts" },
});
ok(
  "التوقّف بانتظار قطع غيار بلا سبب مرفوض 400",
  noReason.status === 400,
  `status=${noReason.status} · ${noReason.json?.message ?? ""}`,
);

const withReason = await call(`/api/records/${newId}`, {
  method: "PATCH",
  session: leader,
  body: { action: "status", status: "waiting_parts", delay_reason: "بانتظار قطع غيار" },
});
ok("التوقّف مع سبب من القائمة ينجح", withReason.status === 200, withReason.json?.message ?? "");
ok("سبب التأخير محفوظ على الأمر", withReason.json?.order?.delay_reason === "بانتظار قطع غيار");

const resumed = await call(`/api/records/${newId}`, {
  method: "PATCH",
  session: leader,
  body: { action: "status", status: "in_progress", note: "وصلت القطعة، استئناف التنفيذ" },
});
ok("الاستئناف إلى «قيد التنفيذ» ينجح", resumed.status === 200);
ok("سبب التأخير يُمسح عند الاستئناف", resumed.json?.order?.delay_reason === "");

const completed = await call(`/api/records/${newId}`, {
  method: "PATCH",
  session: leader,
  body: { action: "status", status: "completed", note: "تم الإصلاح" },
});
ok("الانتقال إلى «مكتمل» ينجح", completed.status === 200, completed.json?.message ?? "");
ok("طابع وقت الإنجاز مكتوب", !!completed.json?.order?.completed_at);

const leaderClose = await call(`/api/records/${newId}`, {
  method: "PATCH",
  session: leader,
  body: { action: "status", status: "closed" },
});
ok(
  "قائد الفريق لا يغلق الأمر (المراجعة للمشرف) — 403",
  leaderClose.status === 403,
  `status=${leaderClose.status}`,
);

const closed = await call(`/api/records/${newId}`, {
  method: "PATCH",
  session: MANAGER,
  body: { action: "status", status: "closed" },
});
ok("المشرف يغلق الأمر بعد الإنجاز (200)", closed.status === 200, closed.json?.message ?? "");
ok("طابع وقت الإغلاق مكتوب", !!closed.json?.order?.closed_at);

// ---------------------------------------------------------------------------
// 5) الصلاحيات — نفس الطلب بأدوار مختلفة
// ---------------------------------------------------------------------------
const viewerCreate = await call("/api/records", {
  method: "POST",
  session: VIEWER,
  body: {
    source: "مركز الاتصال",
    type: "network_fault",
    station_code: "STN-TRP-01",
    equipment_type: "هوائي",
    description: "محاولة إنشاء بدور مشاهد",
    priority: "low",
  },
});
ok("«مشاهد» لا يستطيع الإنشاء (403)", viewerCreate.status === 403, `status=${viewerCreate.status}`);

const viewerDispatch = await call("/api/dispatch", {
  method: "POST",
  session: VIEWER,
  body: { order_id: "WO-1001", team_code: "TM-01", reason: "محاولة توزيع بدور مشاهد" },
});
ok("«مشاهد» لا يستطيع التوزيع (403)", viewerDispatch.status === 403);

const viewerAi = await call("/api/ai", {
  method: "POST",
  session: VIEWER,
  body: { feature: "operations_summary" },
});
ok("«مشاهد» لا يستهلك نداءات النموذج (403)", viewerAi.status === 403);

const viewerAudit = await call("/api/audit", { session: VIEWER });
ok("«مشاهد» لا يرى سجل التدقيق (403)", viewerAudit.status === 403);

const managerAudit = await call("/api/audit", { session: MANAGER });
ok("«مدير العمليات» يرى سجل التدقيق (200)", managerAudit.status === 200);

// النطاق: قائد فريق يرى أوامر فريقه فقط
const teamsResponse = await call("/api/teams");
const someTeam = teamsResponse.json?.teams?.[0]?.code;
const leaderList = await call("/api/records?pageSize=200", { session: LEADER_ROLE(someTeam) });
ok(
  "قائد الفريق يرى أوامر فريقه فقط",
  (leaderList.json?.rows ?? []).every((r) => r.team_code === someTeam),
  `team=${someTeam} rows=${leaderList.json?.rows?.length}`,
);
ok(
  "نطاق قائد الفريق أضيق من نطاق الموزّع",
  (leaderList.json?.total ?? 0) < (list.json?.total ?? 0),
  `leader=${leaderList.json?.total} dispatcher=${list.json?.total}`,
);

// ---------------------------------------------------------------------------
// 6) الأثر: سجل التدقيق والمسار الزمني
// ---------------------------------------------------------------------------
const detail = await call(`/api/records/${newId}`);
ok("المسار الزمني يحتوي كل الانتقالات", (detail.json?.history?.length ?? 0) >= 4, `history=${detail.json?.history?.length}`);
ok("سجل الإسنادات يحتوي التوزيع", (detail.json?.assignments?.length ?? 0) >= 1);

const audit = await call(`/api/audit?search=${encodeURIComponent(newId)}`, { session: MANAGER });
ok("سجل التدقيق يحتوي عمليات الأمر الجديد", (audit.json?.rows?.length ?? 0) >= 3, `rows=${audit.json?.rows?.length}`);
ok(
  "التدقيق يوسم الإسناد القادم من اقتراح آلي",
  (audit.json?.rows ?? []).some((r) => r.summary.includes("اقتراح آلي")),
);

// ---------------------------------------------------------------------------
// 7) الذكاء الاصطناعي: الحدود والتنقيح
// ---------------------------------------------------------------------------
const unknownFeature = await call("/api/ai", {
  method: "POST",
  body: { feature: "drop_database" },
});
ok("ميزة غير معروفة تُرفض 400", unknownFeature.status === 400);

const redacted = await call("/api/ai", {
  method: "POST",
  body: {
    feature: "priority_prediction",
    type: "network_fault",
    station_code: "STN-TRP-01",
    equipment_type: "هوائي",
    description: "اتصلوا بي على 0912345678 والخدمة مقطوعة",
  },
});
ok("التنقيح يُخفي الرقم قبل أي نداء", (redacted.json?.redactions ?? 0) >= 1, `redactions=${redacted.json?.redactions}`);
ok("اقتراح الأولوية يعيد قيمة مسموحة", ["low", "medium", "high", "critical"].includes(redacted.json?.data?.priority));

// ---------------------------------------------------------------------------
// 8) المراقبة والتصدير
// ---------------------------------------------------------------------------
const live = await call("/api/live");
ok("GET /api/live يعيد لقطة", live.status === 200 && typeof live.json?.snapshot?.open === "number");
ok("التنبيهات مصفوفة", Array.isArray(live.json?.alerts));

const exported = await call("/api/export?days=7");
ok("GET /api/export يعيد 200", exported.status === 200);

// نفحص البايتات لا النص: Response.text() يحذف علامة BOM أثناء فك الترميز،
// فالفحص على النص يفشل دائماً حتى لو كانت العلامة موجودة في الملف فعلاً.
const exportedBytes = new Uint8Array(
  await (
    await fetch(`${BASE}/api/export?days=7`, { headers: { Cookie: `ltt_session=${DISPATCHER}` } })
  ).arrayBuffer(),
);
ok(
  "الملف CSV يبدأ بعلامة BOM (يفتحه Excel بالعربية)",
  exportedBytes[0] === 0xef && exportedBytes[1] === 0xbb && exportedBytes[2] === 0xbf,
  `bytes=${exportedBytes.slice(0, 3).join(",")}`,
);
ok("العنوان يحمل اسم ملف تنزيل", (exported.headers.get("content-disposition") ?? "").includes(".csv"));
ok("التصدير يحتوي رؤوس أعمدة عربية", exported.text.includes("رقم أمر العمل"));

const viewerExport = await call("/api/export", { session: VIEWER });
ok("«مشاهد» لا يصدّر البيانات (403)", viewerExport.status === 403);

// ---------------------------------------------------------------------------
console.log("-".repeat(70));
console.log(`النتيجة: ${passed} ناجح · ${failed} فاشل`);
if (failures.length > 0) {
  console.log("\nالفاشل:");
  for (const failure of failures) console.log(`  • ${failure}`);
}
console.log("");
process.exit(failed === 0 ? 0 : 1);
