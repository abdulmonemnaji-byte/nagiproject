"use client";

// ============================================================================
// إجراءات أمر العمل: الحالة، الفني، الملاحظات، المرفقات، التصعيد
// ----------------------------------------------------------------------------
// الأزرار المعروضة هنا تأتي من الخادم (availableActions)، وهي تقاطع أمرين:
// الانتقالات المسموحة من الحالة الحالية، وصلاحيات دور المستخدم. حتى لو
// عدّل مستخدم الصفحة في المتصفح وأضاف زراً، يرفض الخادم الانتقال.
//
// حالة «بانتظار قطع غيار» أو «بانتظار جهة أخرى» تفرض اختيار سبب تأخير —
// لأن تأخيراً بلا سبب مسجّل يعني تقرير SLA بلا تفسير في نهاية الشهر.
// ============================================================================

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button, Card, Notice, SectionTitle, areaClass, inputClass, selectClass } from "@/components/ui";

export interface ActionOption {
  value: string;
  label: string;
  requiresDelayReason: boolean;
}

export default function OrderActions({
  orderId,
  actions,
  delayReasons,
  members,
  currentTechnician,
  canAssignTechnician,
  canAddNote,
  canSupervisorNote,
  canAttach,
  canEscalate,
}: {
  orderId: string;
  actions: ActionOption[];
  delayReasons: readonly string[];
  members: { code: string; label: string }[];
  currentTechnician: string;
  canAssignTechnician: boolean;
  canAddNote: boolean;
  canSupervisorNote: boolean;
  canAttach: boolean;
  canEscalate: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "good" | "bad"; text: string } | null>(null);

  const [pending, setPending] = useState<ActionOption | null>(null);
  const [delayReason, setDelayReason] = useState(delayReasons[0] ?? "");
  const [note, setNote] = useState("");
  const [technician, setTechnician] = useState(currentTechnician);
  const [attachmentName, setAttachmentName] = useState("");
  const [attachmentKind, setAttachmentKind] = useState("صورة بعد الإصلاح");

  async function patch(payload: Record<string, unknown>, successFallback: string) {
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch(`/api/records/${orderId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const body = (await res.json().catch(() => ({}))) as { message?: string };
      if (!res.ok) {
        setMessage({ tone: "bad", text: body.message ?? "تعذّر تنفيذ الإجراء." });
        return false;
      }
      setMessage({ tone: "good", text: body.message ?? successFallback });
      router.refresh();
      return true;
    } finally {
      setBusy(false);
    }
  }

  async function applyTransition(action: ActionOption) {
    if (action.requiresDelayReason && !pending) {
      setPending(action);
      return;
    }
    const ok = await patch(
      {
        action: "status",
        status: action.value,
        note,
        delay_reason: action.requiresDelayReason ? delayReason : undefined,
      },
      "تم تحديث الحالة.",
    );
    if (ok) {
      setPending(null);
      setNote("");
    }
  }

  return (
    <Card>
      <SectionTitle hint="الأزرار المتاحة = الانتقالات المسموحة × صلاحيات دورك">
        الإجراءات
      </SectionTitle>

      {actions.length === 0 ? (
        <Notice tone="muted">
          لا انتقالات متاحة لك على هذا الأمر بحالته الحالية ودورك الحالي.
        </Notice>
      ) : (
        <div className="flex flex-wrap gap-2">
          {actions.map((action) => (
            <Button
              key={action.value}
              variant={action.value === "cancelled" ? "danger" : "ghost"}
              disabled={busy}
              onClick={() => applyTransition(action)}
            >
              {action.label}
            </Button>
          ))}
        </div>
      )}

      {pending ? (
        <div className="mt-3 rounded-md border border-warn/30 bg-warn/5 p-3">
          <p className="text-xs font-medium text-text">
            الانتقال إلى «{pending.label}» يحتاج سبب تأخير مسجّلاً.
          </p>
          <div className="mt-2 flex flex-wrap items-end gap-2">
            <div className="flex flex-col gap-1">
              <label htmlFor="delay-reason" className="text-[11px] text-muted">
                سبب التأخير
              </label>
              <select
                id="delay-reason"
                className={`${selectClass} w-52`}
                value={delayReason}
                onChange={(event) => setDelayReason(event.target.value)}
              >
                {delayReasons.map((reason) => (
                  <option key={reason} value={reason}>
                    {reason}
                  </option>
                ))}
              </select>
            </div>
            <Button disabled={busy} onClick={() => applyTransition(pending)}>
              تأكيد الانتقال
            </Button>
            <Button variant="quiet" disabled={busy} onClick={() => setPending(null)}>
              إلغاء
            </Button>
          </div>
        </div>
      ) : null}

      <div className="mt-4 grid gap-4 border-t border-border pt-3 md:grid-cols-2">
        {/* ملاحظة تُرفق مع الانتقال القادم */}
        <div className="flex flex-col gap-1">
          <label htmlFor="transition-note" className="text-[11px] text-muted">
            ملاحظة تُرفق بالانتقال (اختياري)
          </label>
          <input
            id="transition-note"
            className={inputClass}
            value={note}
            maxLength={200}
            onChange={(event) => setNote(event.target.value)}
            placeholder="مثال: تم الوصول للموقع وبدء الفحص"
          />
        </div>

        {/* تعيين فني */}
        {canAssignTechnician ? (
          <div className="flex flex-col gap-1">
            <label htmlFor="assign-tech" className="text-[11px] text-muted">
              تعيين فني من الفريق
            </label>
            <div className="flex gap-2">
              <select
                id="assign-tech"
                className={selectClass}
                value={technician}
                onChange={(event) => setTechnician(event.target.value)}
              >
                <option value="">اختر فنياً…</option>
                {members.map((member) => (
                  <option key={member.code} value={member.code}>
                    {member.label}
                  </option>
                ))}
              </select>
              <Button
                variant="ghost"
                disabled={busy || !technician || technician === currentTechnician}
                onClick={() =>
                  patch({ action: "technician", technician_code: technician }, "تم تعيين الفني.")
                }
              >
                عيّن
              </Button>
            </div>
          </div>
        ) : null}

        {/* ملاحظات التنفيذ */}
        {canAddNote ? (
          <NoteBox
            id="exec-note"
            label="ملاحظات التنفيذ"
            placeholder="ما تم عمله في الموقع…"
            busy={busy}
            onSave={(text) => patch({ action: "note", field: "notes", text }, "تم حفظ الملاحظة.")}
          />
        ) : null}

        {/* ملاحظات المشرف */}
        {canSupervisorNote ? (
          <NoteBox
            id="supervisor-note"
            label="ملاحظات المشرف"
            placeholder="نتيجة المراجعة قبل الإغلاق…"
            busy={busy}
            onSave={(text) =>
              patch({ action: "note", field: "supervisor_notes", text }, "تم حفظ ملاحظة المشرف.")
            }
          />
        ) : null}

        {/* المرفقات */}
        {canAttach ? (
          <div className="flex flex-col gap-1 md:col-span-2">
            <span className="text-[11px] text-muted">
              إضافة مرفق — يُسجَّل اسم الملف ونوعه ومن أضافه (الرفع الفعلي يحتاج تخزين كائنات)
            </span>
            <div className="flex flex-wrap gap-2">
              <input
                aria-label="اسم المرفق"
                className={`${inputClass} max-w-56`}
                value={attachmentName}
                maxLength={80}
                onChange={(event) => setAttachmentName(event.target.value)}
                placeholder="WO-1042-after.jpg"
              />
              <select
                aria-label="نوع المرفق"
                className={`${selectClass} max-w-48`}
                value={attachmentKind}
                onChange={(event) => setAttachmentKind(event.target.value)}
              >
                {["صورة قبل الإصلاح", "صورة بعد الإصلاح", "تقرير قياسات", "إذن دخول", "أخرى"].map(
                  (kind) => (
                    <option key={kind} value={kind}>
                      {kind}
                    </option>
                  ),
                )}
              </select>
              <Button
                variant="ghost"
                disabled={busy || attachmentName.trim().length === 0}
                onClick={async () => {
                  const ok = await patch(
                    { action: "attachment", name: attachmentName, kind: attachmentKind },
                    "تم تسجيل المرفق.",
                  );
                  if (ok) setAttachmentName("");
                }}
              >
                أضف المرفق
              </Button>
            </div>
          </div>
        ) : null}

        {/* التصعيد */}
        {canEscalate ? (
          <div className="md:col-span-2">
            <Button
              variant="danger"
              disabled={busy}
              onClick={() =>
                patch(
                  { action: "escalate", reason: note.trim() || "تصعيد يدوي من الشاشة" },
                  "تم التصعيد.",
                )
              }
            >
              صعّد هذا الأمر
            </Button>
            <span className="ms-2 text-[11px] text-muted">
              يستخدم نص «ملاحظة الانتقال» أعلاه كسبب للتصعيد.
            </span>
          </div>
        ) : null}
      </div>

      {message ? (
        <div className="mt-3">
          <Notice tone={message.tone === "good" ? "good" : "bad"}>{message.text}</Notice>
        </div>
      ) : null}
    </Card>
  );
}

function NoteBox({
  id,
  label,
  placeholder,
  busy,
  onSave,
}: {
  id: string;
  label: string;
  placeholder: string;
  busy: boolean;
  onSave: (text: string) => Promise<boolean>;
}) {
  const [text, setText] = useState("");

  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-[11px] text-muted">
        {label}
      </label>
      <textarea
        id={id}
        rows={2}
        maxLength={500}
        className={areaClass}
        value={text}
        placeholder={placeholder}
        onChange={(event) => setText(event.target.value)}
      />
      <div>
        <Button
          variant="ghost"
          size="sm"
          disabled={busy || text.trim().length === 0}
          onClick={async () => {
            const ok = await onSave(text.trim());
            if (ok) setText("");
          }}
        >
          حفظ
        </Button>
      </div>
    </div>
  );
}
