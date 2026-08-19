// ============================================================================
// التنقيح قبل الإرسال إلى النموذج
// ----------------------------------------------------------------------------
// كل نص يغادر التطبيق نحو مزوّد ذكاء اصطناعي يمر من هنا أولاً.
// الهدف ليس الكمال — بيانات هذا التطبيق اصطناعية أصلاً — بل ترسيخ العادة:
// «ما الذي أرسله للنموذج، ومن يستطيع رؤيته لاحقاً؟»
//
// في نظام حقيقي داخل LTT، هذه الدالة تُراجع أمنياً وتُختبر قبل أي استخدام
// على بيانات فعلية، ويُضاف إليها ما يخص أرقام المشتركين وأسماء العقد.
// ============================================================================

export interface RedactionResult {
  text: string;
  /** عدد المطابقات التي أُخفيت — يُسجَّل كإشارة إنذار مبكر */
  hits: number;
  kinds: string[];
}

const PATTERNS: { kind: string; pattern: RegExp; token: string }[] = [
  { kind: "email", pattern: /[\w.+-]+@[\w-]+\.[\w.-]+/g, token: "[EMAIL]" },
  // أرقام هاتف ليبية بصيغها الشائعة
  {
    kind: "msisdn",
    pattern: /(?:\+?218|00218)?[\s-]?9[1-6]\d[\s-]?\d{3}[\s-]?\d{4}/g,
    token: "[MSISDN]",
  },
  // أي تسلسل رقمي طويل: رقم مشترك، حساب، هوية
  { kind: "long_number", pattern: /\b\d{9,}\b/g, token: "[NUMBER]" },
  { kind: "ipv4", pattern: /\b\d{1,3}(?:\.\d{1,3}){3}\b/g, token: "[IP]" },
  { kind: "iban", pattern: /\b[A-Z]{2}\d{2}[A-Z0-9]{10,30}\b/g, token: "[IBAN]" },
  // أشكال مفاتيح شائعة — لو ظهر مفتاح في نص، لا يُرسل أبداً
  {
    kind: "secret",
    pattern: /\b(?:sk|pk|ghp|gho|xox[baprs])[-_][A-Za-z0-9_-]{16,}\b/g,
    token: "[SECRET]",
  },
];

export function redact(input: string): RedactionResult {
  let text = input;
  let hits = 0;
  const kinds: string[] = [];

  for (const { kind, pattern, token } of PATTERNS) {
    const matches = text.match(pattern);
    if (matches && matches.length > 0) {
      hits += matches.length;
      kinds.push(kind);
      text = text.replace(pattern, token);
    }
  }

  return { text, hits, kinds };
}

/** ينقّح كائن مدخلات كاملاً ويعيد العدد الإجمالي للمطابقات */
export function redactFields(values: Record<string, string>): {
  values: Record<string, string>;
  hits: number;
  kinds: string[];
} {
  const out: Record<string, string> = {};
  let hits = 0;
  const kinds = new Set<string>();

  for (const [key, value] of Object.entries(values)) {
    const result = redact(String(value ?? ""));
    out[key] = result.text;
    hits += result.hits;
    result.kinds.forEach((k) => kinds.add(k));
  }

  return { values: out, hits, kinds: [...kinds] };
}
