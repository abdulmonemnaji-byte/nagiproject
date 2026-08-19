// ============================================================================
// المسار الزمني لأمر العمل
// ----------------------------------------------------------------------------
// مصدر واحد للحقيقة: جدول status_history. لا نعيد بناء المسار من الطوابع
// المخزّنة على الأمر، لأن الطوابع تُخبرنا «متى» ولا تُخبرنا «من» ولا «لماذا».
//
// كل سطر يحمل: الوقت، الانتقال، الدور الذي نفّذه، والملاحظة. هذا ما يجعل
// سؤال «لماذا تأخّر هذا الأمر؟» قابلاً للإجابة بعد أسبوعين.
// ============================================================================

import { spec } from "@/app.spec";
import { statusValue, type AssignmentRow, type StatusHistoryRow } from "@/lib/spec";
import { roleLabel } from "@/lib/rbac";
import { team, technician } from "@/lib/reference";
import { formatDateTime, formatDuration } from "@/lib/format";
import { Badge, EmptyState, SectionTitle } from "@/components/ui";

export default function Timeline({
  history,
  assignments,
}: {
  history: StatusHistoryRow[];
  assignments: AssignmentRow[];
}) {
  if (history.length === 0) {
    return <EmptyState title="لا سجل انتقالات بعد." hint="سيظهر هنا كل تغيير في الحالة." />;
  }

  const assignmentsByTime = new Map(assignments.map((a) => [a.at.slice(0, 16), a]));
  const firstAt = Date.parse(history[0].at);

  return (
    <div>
      <SectionTitle hint={`${history.length} حدث · الفارق من أول حدث`}>المسار الزمني</SectionTitle>

      <ol className="relative flex flex-col gap-0">
        {history.map((row, index) => {
          const status = statusValue(spec, row.to_status);
          const at = Date.parse(row.at);
          const sinceStart = Math.round((at - firstAt) / 60000);
          const assignment = assignmentsByTime.get(row.at.slice(0, 16));
          const last = index === history.length - 1;

          return (
            <li key={row.id} className="flex gap-3">
              {/* العمود الزمني: نقطة وخط */}
              <div className="flex flex-col items-center">
                <span
                  className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full border-2"
                  style={{
                    borderColor: "var(--accent)",
                    background: last ? "var(--accent)" : "var(--canvas)",
                  }}
                />
                {!last ? <span className="w-px flex-1 bg-border" /> : null}
              </div>

              <div className={`min-w-0 flex-1 ${last ? "pb-1" : "pb-4"}`}>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge label={status.label} tone={status.tone} />
                  <span className="text-[11px] text-muted">{formatDateTime(row.at)}</span>
                  {index > 0 ? (
                    <span className="tabular font-mono text-[11px] text-muted">
                      +{formatDuration(sinceStart)}
                    </span>
                  ) : null}
                  <span className="text-[11px] text-muted">
                    · {row.actor_role === "system" ? "النظام" : roleLabel(row.actor_role)}
                  </span>
                </div>

                {row.note ? <p className="mt-1 text-xs text-body">{row.note}</p> : null}

                {assignment ? (
                  <p className="mt-1 text-[11px] text-muted">
                    إسناد: {team(assignment.team_code)?.name ?? assignment.team_code}
                    {assignment.technician_code
                      ? ` · الفني ${technician(assignment.technician_code)?.name ?? assignment.technician_code}`
                      : ""}
                    {assignment.from_ai_suggestion ? " · اقتراح آلي معتمد" : ""}
                    {assignment.is_reassignment ? ` · إعادة توزيع: ${assignment.reason}` : ""}
                  </p>
                ) : null}
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
