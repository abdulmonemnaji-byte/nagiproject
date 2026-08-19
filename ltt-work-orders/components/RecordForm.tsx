"use client";

// ============================================================================
// نموذج إنشاء أمر عمل
// ----------------------------------------------------------------------------
// الحقول تُبنى من app.spec.ts، والأخطاء تأتي من الخادم لا من المتصفح.
// هذا مقصود: إخفاء زر أو تعطيل حقل في الواجهة ليس حماية، والتحقق الحقيقي
// يحدث في lib/validate.ts. جرّب curl على /api/records بجسم فارغ وسترى
// نفس الرسائل التي تراها هنا.
//
// زر «اقترح الأولوية» يستدعي محرك القواعد (ومعه النموذج إن وُجد مفتاح)،
// ويعرض السبب ودرجة الثقة، ولا يغيّر شيئاً حتى تضغط «استخدم هذا الاقتراح».
// ============================================================================

import { useState } from "react";
import { useRouter } from "next/navigation";
import { spec } from "@/app.spec";
import { formFields } from "@/lib/spec";
import { fieldOptions } from "@/lib/reference";
import {
  Badge,
  Button,
  Confidence,
  Field,
  Notice,
  areaClass,
  inputClass,
  selectClass,
} from "@/components/ui";

type Errors = Record<string, string>;

interface PrioritySuggestionResponse {
  ok: boolean;
  source: "rules" | "model";
  fallback: boolean;
  mode: string;
  data: {
    priority: string;
    label: string;
    reason: string;
    confidence: number;
    factors: string[];
  } | null;
}

export default function RecordForm() {
  const router = useRouter();
  const fields = formFields(spec);

  const [errors, setErrors] = useState<Errors>({});
  const [state, setState] = useState<"idle" | "sending" | "done" | "failed">("idle");
  const [createdId, setCreatedId] = useState<string | null>(null);

  // مسودة الحقول التي تحتاجها ميزة اقتراح الأولوية قبل الحفظ
  const [draft, setDraft] = useState({
    type: "",
    description: "",
    station_code: "",
    equipment_type: "",
  });
  const [priority, setPriority] = useState<string>(spec.priority.initial);
  const [suggestion, setSuggestion] = useState<PrioritySuggestionResponse | null>(null);
  const [suggesting, setSuggesting] = useState(false);

  async function suggestPriority() {
    setSuggesting(true);
    setSuggestion(null);
    try {
      const res = await fetch("/api/ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ feature: "priority_prediction", ...draft }),
      });
      const body = (await res.json()) as PrioritySuggestionResponse;
      setSuggestion(body);
    } finally {
      setSuggesting(false);
    }
  }

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setState("sending");
    setErrors({});
    setCreatedId(null);

    // نحتفظ بمرجع العنصر قبل await: بعده تصبح currentTarget فارغة
    const formEl = event.currentTarget;
    const form = new FormData(formEl);
    const payload: Record<string, unknown> = { priority };
    for (const field of fields) payload[field.name] = form.get(field.name);

    const res = await fetch("/api/records", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    if (res.ok) {
      const created = (await res.json()) as { id: string };
      setState("done");
      setCreatedId(created.id);
      setSuggestion(null);
      setPriority(spec.priority.initial);
      setDraft({ type: "", description: "", station_code: "", equipment_type: "" });
      formEl.reset();
      router.refresh(); // يعيد جلب الجدول من الخادم دون إعادة تحميل الصفحة
      return;
    }

    const body = (await res.json().catch(() => ({}))) as { errors?: Errors; message?: string };
    setErrors(body.errors ?? { form: body.message ?? "تعذّر الحفظ. حاول مرة أخرى." });
    setState("failed");
  }

  return (
    <form onSubmit={onSubmit} className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
      {fields.map((field) => {
        const id = `field-${field.name}`;
        const options = field.type === "enum" ? fieldOptions(field.name) : [];

        return (
          <Field
            key={field.name}
            id={id}
            label={field.required ? `${field.label} *` : field.label}
            error={errors[field.name]}
            help={field.help}
            className={field.type === "longtext" ? "md:col-span-2 lg:col-span-3" : ""}
          >
            {field.type === "enum" ? (
              <select
                id={id}
                name={field.name}
                className={selectClass}
                defaultValue=""
                onChange={(event) =>
                  setDraft((prev) => ({ ...prev, [field.name]: event.target.value }))
                }
              >
                <option value="">اختر…</option>
                {options.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            ) : field.type === "longtext" ? (
              <textarea
                id={id}
                name={field.name}
                rows={3}
                maxLength={field.maxLength}
                className={areaClass}
                onChange={(event) =>
                  setDraft((prev) => ({ ...prev, [field.name]: event.target.value }))
                }
              />
            ) : (
              <input
                id={id}
                name={field.name}
                type={
                  field.type === "number"
                    ? "number"
                    : field.type === "date"
                      ? "date"
                      : field.type === "boolean"
                        ? "checkbox"
                        : "text"
                }
                min={field.min}
                max={field.max}
                maxLength={field.maxLength}
                className={field.type === "boolean" ? "h-4 w-4" : inputClass}
              />
            )}
          </Field>
        );
      })}

      {/* الأولوية: حقل خاص لأنها تحدّد أزمنة SLA */}
      <Field
        id="field-priority"
        label={`${spec.priority.label} *`}
        error={errors.priority}
        help="تحدّد مهل التوزيع والاستجابة والإنجاز تلقائياً."
      >
        <select
          id="field-priority"
          className={selectClass}
          value={priority}
          onChange={(event) => setPriority(event.target.value)}
        >
          {spec.priority.values.map((p) => (
            <option key={p.value} value={p.value}>
              {p.label} — توزيع {p.dispatch}د · استجابة {p.response}د · إنجاز {p.resolve}د
            </option>
          ))}
        </select>
      </Field>

      {/* اقتراح الأولوية: يقترح ولا ينفّذ */}
      <div className="md:col-span-2 lg:col-span-3">
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="ghost"
            size="sm"
            onClick={suggestPriority}
            disabled={suggesting || !draft.description || !draft.type}
            title={
              !draft.description || !draft.type
                ? "اختر نوع الأمر واكتب الوصف أولاً"
                : "يحلّل الوصف ونوع العطل وحالة المحطة"
            }
          >
            {suggesting ? "جارٍ التحليل…" : "اقترح الأولوية"}
          </Button>

          {suggestion?.data ? (
            <>
              <Badge
                label={`المقترح: ${suggestion.data.label}`}
                tone={suggestion.data.priority === priority ? "good" : "warn"}
              />
              <Confidence value={suggestion.data.confidence} />
              <Badge
                label={suggestion.source === "model" ? "نموذج لغوي" : "قواعد محلية"}
                tone="muted"
              />
              {suggestion.fallback ? <Badge label="رجوع إلى القواعد" tone="warn" /> : null}
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setPriority(suggestion.data!.priority)}
                disabled={suggestion.data.priority === priority}
              >
                استخدم هذا الاقتراح
              </Button>
              <Button variant="quiet" size="sm" onClick={() => setSuggestion(null)}>
                تجاهل
              </Button>
            </>
          ) : null}
        </div>

        {suggestion?.data ? (
          <p className="mt-2 text-xs leading-relaxed text-body">
            <span className="font-medium text-text">السبب: </span>
            {suggestion.data.reason}
            {suggestion.data.factors.length > 0 ? (
              <span className="text-muted"> · العوامل: {suggestion.data.factors.join(" / ")}</span>
            ) : null}
          </p>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center gap-3 md:col-span-2 lg:col-span-3">
        <Button type="submit" disabled={state === "sending"}>
          {state === "sending" ? "جارٍ الحفظ…" : `إنشاء ${spec.record.label}`}
        </Button>

        {state === "done" && createdId ? (
          <Notice tone="good">
            تم إنشاء {createdId} — وهو الآن في قائمة انتظار التوزيع، ومهلة التوزيع بدأت.
          </Notice>
        ) : null}
        {errors.form ? <Notice tone="bad">{errors.form}</Notice> : null}
        {errors.body ? <Notice tone="bad">{errors.body}</Notice> : null}
      </div>
    </form>
  );
}
