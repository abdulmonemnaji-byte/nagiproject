# nagiproject

نظام **توزيع أوامر العمل ومراقبة التشغيل** لفرق المحطات والراديو في LTT.

> بُني بمهارة `ltt-ai-webapp-builder` (من إعداد د. أحمد حلوب للتدريب في LTT).

## المحتويات

| المسار | الوصف |
|---|---|
| [`ltt-work-orders/`](ltt-work-orders) | التطبيق الكامل: Next.js 15 · TypeScript · Tailwind v4 · عربي RTL |

## التشغيل السريع

```bash
cd ltt-work-orders
```

```bash
npm install
```

```bash
npm run dev
```

ثم افتح <http://localhost:3000>. لا قاعدة بيانات ولا مفتاح ولا إعداد: التطبيق
يولّد 5 مناطق و30 محطة و10 فرق و50 فنياً و200 أمر عمل عند أول تشغيل.

## حالة التحقق

| الفحص | الأمر | النتيجة |
|---|---|---|
| الأنواع | `npx tsc --noEmit` | ✅ بلا أخطاء |
| التدقيق | `npm run lint` | ✅ بلا أخطاء |
| البناء | `npm run build` | ✅ 21 مساراً |
| اختبار الدخان | `node scripts/smoke.mjs` | ✅ 63/63 |
| الاختبارات الذهبية | `node evals/run.mjs` | ✅ 10/10 |

## تنبيه مهم

كل البيانات في هذا المستودع **اصطناعية ومولّدة برمجياً**: لا مشترك حقيقي، ولا
محطة حقيقية، ولا موظف حقيقي. لا يوجد تسجيل دخول حقيقي (مبدّل أدوار تدريبي)،
والتطبيق **غير معتمد للاستخدام على بيانات تشغيل حقيقية** — الشروط المطلوبة قبل
أي نشر داخلي مذكورة في
[`ltt-work-orders/SECURITY-SIGNOFF.md`](ltt-work-orders/SECURITY-SIGNOFF.md).

## الوثائق

- [`PROJECT.md`](ltt-work-orders/PROJECT.md) — دستور المشروع وما لم يُنفَّذ بعد
- [`APP-SPEC.md`](ltt-work-orders/APP-SPEC.md) — المواصفة بلغة العمل
- [`AI-RULES.md`](ltt-work-orders/AI-RULES.md) — قواعد الذكاء الاصطناعي
- [`TEST-CHECKLIST.md`](ltt-work-orders/TEST-CHECKLIST.md) — قائمة الفحص والأدلة
- [`SECURITY-SIGNOFF.md`](ltt-work-orders/SECURITY-SIGNOFF.md) — الإقرار الأمني
- [`DEMO-SCRIPT.md`](ltt-work-orders/DEMO-SCRIPT.md) — عرض ثلاث دقائق
