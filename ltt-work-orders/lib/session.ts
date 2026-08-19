// ============================================================================
// الجلسة — قراءة الدور الحالي من الكوكي (خادم فقط)
// ----------------------------------------------------------------------------
// لا تسجيل دخول في هذا الإصدار. الكوكي ltt_session يحمل الدور والهوية
// التشغيلية (أي فريق أو أي فني). هذا بديل تدريبي مقصود، ومكتوب صراحة في
// SECURITY-SIGNOFF.md بأنه لا يصلح للإنتاج.
//
// الكوكي ليس HttpOnly لأن الواجهة تعرض الدور الحالي، لكن الخادم لا يثق به:
// كل قيمة تُتحقّق مقابل قائمة الأدوار وقائمة الفرق والفنيين الفعلية.
// ============================================================================

import { cookies } from "next/headers";
import { DEFAULT_SESSION, isRole, type Role, type Session } from "@/lib/rbac";
import { team, technician } from "@/lib/reference";

export const SESSION_COOKIE = "ltt_session";

/** يحوّل نص الكوكي غير الموثوق إلى جلسة صالحة، أو الافتراضي */
export function parseSession(raw: string | undefined): Session {
  if (!raw) return { ...DEFAULT_SESSION, role: defaultRole() };

  try {
    const parsed = JSON.parse(decodeURIComponent(raw)) as Partial<Session>;
    const role: Role = isRole(parsed.role) ? parsed.role : defaultRole();

    // الهوية التشغيلية تُتحقّق مقابل البيانات المرجعية الحقيقية
    const teamCode =
      typeof parsed.team_code === "string" && team(parsed.team_code)
        ? parsed.team_code
        : null;
    const techCode =
      typeof parsed.technician_code === "string" && technician(parsed.technician_code)
        ? parsed.technician_code
        : null;

    return { role, team_code: teamCode, technician_code: techCode };
  } catch {
    return { ...DEFAULT_SESSION, role: defaultRole() };
  }
}

function defaultRole(): Role {
  const fromEnv = process.env.DEFAULT_ROLE;
  return isRole(fromEnv) ? fromEnv : DEFAULT_SESSION.role;
}

/** الجلسة الحالية — تُستدعى من الصفحات ومسارات الـ API */
export async function getSession(): Promise<Session> {
  const store = await cookies();
  return parseSession(store.get(SESSION_COOKIE)?.value);
}

export function serializeSession(session: Session): string {
  return encodeURIComponent(JSON.stringify(session));
}
