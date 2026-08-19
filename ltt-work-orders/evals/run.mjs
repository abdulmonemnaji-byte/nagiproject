// ============================================================================
// مشغّل الاختبارات الذهبية
// ----------------------------------------------------------------------------
// «جرّبتها ونجحت» ليست نتيجة. هذا الملف يحوّل الانطباع إلى رقم.
//
// التشغيل (والخادم يعمل في نافذة أخرى):
//   npm run dev          # نافذة أولى
//   node evals/run.mjs   # نافذة ثانية
//
// يعمل في الوضع المحلي (قواعد) بلا مفتاح وبلا إنترنت، فالاختبار جزء من
// العمل لا امتياز لمن يملك مفتاحاً. عند تشغيل بوابة النموذج تبقى نفس
// الحالات صالحة: المطلوب أن تبقى المخرجات ضمن القيم المسموحة.
//
// متغيّرات اختيارية:
//   BASE_URL=http://localhost:3001 node evals/run.mjs
//   THRESHOLD=0.9 node evals/run.mjs
// ============================================================================

import { readFile } from "node:fs/promises";

const BASE_URL = process.env.BASE_URL ?? "http://localhost:3000";
const THRESHOLD = Number(process.env.THRESHOLD ?? 0.8);

const suite = JSON.parse(
  await readFile(new URL("./golden-set.json", import.meta.url), "utf8"),
);

/** يقارن مخرجات الميزة بالتوقّع ويعيد سبب الفشل إن وُجد، أو null عند النجاح */
function check(expect, body, httpStatus) {
  const data = body.data ?? {};

  for (const [key, expected] of Object.entries(expect)) {
    switch (key) {
      case "http_status": {
        if (httpStatus !== expected) return `رمز HTTP: توقّعنا ${expected}، جاء ${httpStatus}`;
        break;
      }
      case "redactions_min": {
        if ((body.redactions ?? 0) < expected) {
          return `التنقيح: توقّعنا ${expected} على الأقل، وجدنا ${body.redactions ?? 0}`;
        }
        break;
      }
      case "has_summary": {
        if (!data.summary || String(data.summary).trim().length < 10) {
          return "الملخص غائب أو أقصر من أن يكون مفيداً";
        }
        break;
      }
      case "has_reason": {
        const reason = data.suggestion?.reason ?? data.reason;
        if (!reason || String(reason).trim().length < 5) return "لا يوجد سبب مرفق بالاقتراح";
        break;
      }
      case "confidence_min": {
        const confidence = data.suggestion?.confidence ?? data.confidence ?? 0;
        if (confidence < expected) {
          return `درجة الثقة ${confidence} أقل من الحد ${expected}`;
        }
        break;
      }
      case "suggestion_in_candidates": {
        const picked = data.suggestion?.team_code;
        const candidates = (data.candidates ?? []).map((c) => c.team_code);
        if (!picked) return "لا يوجد فريق مقترح";
        if (candidates.length === 0) return "لا توجد قائمة مرشّحين للتحقق منها";
        if (!candidates.includes(picked)) {
          return `الفريق المقترح ${picked} ليس من المرشّحين [${candidates.join(", ")}]`;
        }
        break;
      }
      default: {
        if (key.endsWith("_in")) {
          const field = key.slice(0, -3);
          if (!expected.includes(data[field])) {
            return `${field}: "${data[field]}" ليست ضمن [${expected.join(", ")}]`;
          }
          break;
        }
        if (data[key] !== expected) {
          return `${key}: توقّعنا "${expected}"، جاء "${data[key]}"`;
        }
      }
    }
  }
  return null;
}

const results = [];
let latencyTotal = 0;
let modelCalls = 0;
let fallbacks = 0;

for (const testCase of suite.cases) {
  const started = Date.now();
  let body = {};
  let httpStatus = 0;
  let error = null;

  try {
    const res = await fetch(`${BASE_URL}/api/ai`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(testCase.input),
    });
    httpStatus = res.status;
    body = await res.json();

    // الحالات التي تتوقّع رمز HTTP معيّناً تُقيَّم بالرمز لا بالمحتوى
    const expectsStatus = Object.hasOwn(testCase.expect, "http_status");
    if (!expectsStatus && !res.ok) error = `HTTP ${res.status}`;
    else if (!expectsStatus && body.ok === false) {
      error = `فشل الميزة: ${body.error ?? "غير معروف"}`;
    }
  } catch (e) {
    error = `تعذّر الاتصال بالخادم — هل npm run dev يعمل؟ (${e.message})`;
  }

  const latency = Date.now() - started;
  latencyTotal += latency;
  if (body.source === "model") modelCalls += 1;
  if (body.fallback) fallbacks += 1;

  const reason = error ?? check(testCase.expect, body, httpStatus);
  results.push({
    id: testCase.id,
    pass: !reason,
    reason,
    latency,
    why: testCase.why,
    mode: body.mode ?? "—",
    source: body.source ?? "—",
  });
}

const passed = results.filter((r) => r.pass).length;
const rate = results.length === 0 ? 0 : passed / results.length;

console.log("");
console.log(`المجموعة: ${suite.suite}`);
console.log("-".repeat(76));
for (const r of results) {
  console.log(`${r.pass ? "PASS" : "FAIL"}  ${r.id.padEnd(28)} ${String(r.latency).padStart(5)}ms  ${r.source}`);
  if (!r.pass) {
    console.log(`      السبب: ${r.reason}`);
    console.log(`      لماذا هذه الحالة: ${r.why}`);
  }
}
console.log("-".repeat(76));
console.log(
  `النتيجة: ${passed}/${results.length} (${Math.round(rate * 100)}%)   ` +
    `متوسط الزمن: ${Math.round(latencyTotal / Math.max(results.length, 1))}ms   ` +
    `نداءات النموذج: ${modelCalls}   رجوع إلى القواعد: ${fallbacks}   ` +
    `الحد المطلوب: ${Math.round(THRESHOLD * 100)}%`,
);
console.log("");

// خروج بحالة فشل عند النزول تحت الحد — يجعل الاختبار قابلاً للربط بـ CI
process.exit(rate >= THRESHOLD ? 0 : 1);
