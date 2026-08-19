// ============================================================================
// POST /api/role — تبديل الدور التشغيلي (بديل تدريبي عن تسجيل الدخول)
// ----------------------------------------------------------------------------
// يكتب كوكي الجلسة بعد التحقق من أن الدور موجود، وأن الفريق أو الفني
// المُختار موجود فعلاً في البيانات المرجعية.
//
// تحذير مكتوب في الواجهة وفي SECURITY-SIGNOFF.md: هذا ليس مصادقة. أي
// مستخدم يستطيع تبديل دوره. الغرض إثبات أن *منطق* الصلاحيات مطبّق في
// الخادم، بحيث لا يبقى إلا استبدال مصدر الهوية عند الربط بنظام LTT.
// ============================================================================

import { NextResponse, type NextRequest } from "next/server";
import { isRole, roleDefinition, type Session } from "@/lib/rbac";
import { SESSION_COOKIE, serializeSession } from "@/lib/session";
import { team, technician, techniciansInTeam, teams } from "@/lib/reference";
import { cleanReason } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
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
  const role = cleanReason(input.role, 30);

  if (!isRole(role)) {
    return NextResponse.json(
      { error: "unknown_role", message: "دور غير معروف." },
      { status: 400 },
    );
  }

  const scope = roleDefinition(role).scope;
  let teamCode = cleanReason(input.team_code, 20) || null;
  let technicianCode = cleanReason(input.technician_code, 20) || null;

  // كل دور يحمل الهوية التي يحتاجها فقط — لا نُبقي هوية فني على دور موزّع
  if (scope === "team") {
    if (!teamCode || !team(teamCode)) teamCode = teams()[0]?.code ?? null;
    technicianCode = null;
  } else if (scope === "own") {
    if (!technicianCode || !technician(technicianCode)) {
      const first = techniciansInTeam(teams()[0]?.code ?? "")[0];
      technicianCode = first?.code ?? null;
    }
    teamCode = technicianCode ? (technician(technicianCode)?.team_code ?? null) : null;
  } else {
    teamCode = null;
    technicianCode = null;
  }

  const session: Session = { role, team_code: teamCode, technician_code: technicianCode };

  const response = NextResponse.json({ ok: true, session });
  response.cookies.set(SESSION_COOKIE, serializeSession(session), {
    path: "/",
    sameSite: "lax",
    maxAge: 60 * 60 * 12,
    // ليس HttpOnly: الواجهة تعرض الدور الحالي. لا سرّ في الكوكي، والخادم
    // لا يثق به — يتحقّق من كل قيمة عند كل طلب.
    httpOnly: false,
  });
  return response;
}
