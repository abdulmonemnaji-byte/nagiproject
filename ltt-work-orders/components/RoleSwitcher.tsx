"use client";

// ============================================================================
// مبدّل الدور — بديل تدريبي عن تسجيل الدخول
// ----------------------------------------------------------------------------
// يُظهر بوضوح أن الصلاحيات ليست ديكوراً: بدّل الدور إلى «مشاهد» وستجد أن
// زر التوزيع يختفي من الواجهة، وأن الخادم يرفض الطلب بـ 403 حتى لو أرسلته
// بـ curl. هذا هو الدرس الذي يستحق شاشة.
//
// تحذير مكتوب تحت المبدّل نفسه: هذه ليست مصادقة. الربط بنظام هوية LTT هو
// ما يحوّل هذا إلى إنتاج — انظر SECURITY-SIGNOFF.md.
// ============================================================================

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { Role } from "@/lib/rbac";

export interface RoleOption {
  role: Role;
  label: string;
  hint: string;
  scope: "all" | "team" | "own";
}

export default function RoleSwitcher({
  roles,
  current,
  teams,
  technicians,
  currentTeam,
  currentTechnician,
}: {
  roles: RoleOption[];
  current: Role;
  teams: { code: string; label: string }[];
  technicians: { code: string; label: string; team_code: string }[];
  currentTeam: string | null;
  currentTechnician: string | null;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const active = roles.find((r) => r.role === current) ?? roles[0];

  async function send(payload: Record<string, string | null>) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/role", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { message?: string };
        setError(body.message ?? "تعذّر تبديل الدور.");
        return;
      }
      // تحديث من الخادم: كل الشاشات تُعاد بناءً على الدور الجديد
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  const control =
    "h-8 rounded-md border border-border bg-surface px-2 text-xs text-text disabled:opacity-50";

  return (
    <div className="flex flex-wrap items-center gap-2">
      <label htmlFor="role-select" className="font-mono text-[11px] uppercase text-muted">
        الدور
      </label>
      <select
        id="role-select"
        className={control}
        value={current}
        disabled={busy}
        onChange={(event) =>
          send({
            role: event.target.value,
            team_code: currentTeam,
            technician_code: currentTechnician,
          })
        }
      >
        {roles.map((role) => (
          <option key={role.role} value={role.role}>
            {role.label}
          </option>
        ))}
      </select>

      {active.scope === "team" ? (
        <select
          aria-label="الفريق الذي تقوده"
          className={control}
          value={currentTeam ?? ""}
          disabled={busy}
          onChange={(event) => send({ role: current, team_code: event.target.value })}
        >
          {teams.map((t) => (
            <option key={t.code} value={t.code}>
              {t.label}
            </option>
          ))}
        </select>
      ) : null}

      {active.scope === "own" ? (
        <select
          aria-label="الفني الذي تمثّله"
          className={control}
          value={currentTechnician ?? ""}
          disabled={busy}
          onChange={(event) => send({ role: current, technician_code: event.target.value })}
        >
          {technicians.map((t) => (
            <option key={t.code} value={t.code}>
              {t.label}
            </option>
          ))}
        </select>
      ) : null}

      {error ? <span className="text-xs text-bad">{error}</span> : null}
    </div>
  );
}
