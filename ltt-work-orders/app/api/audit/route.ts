// ============================================================================
// GET /api/audit — سجل التدقيق
// ----------------------------------------------------------------------------
// من فعل ماذا، ومتى، وعلى أي كيان. متاح لمن يملك view_audit فقط.
// السجل للقراءة فقط: لا يوجد في التطبيق أي مسار يحذف منه أو يعدّله.
// ============================================================================

import { NextResponse, type NextRequest } from "next/server";
import { can } from "@/lib/rbac";
import { getSession } from "@/lib/session";
import { listAudit } from "@/lib/store";
import { stripControlChars } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const session = await getSession();
  if (!can(session.role, "view_audit")) {
    return NextResponse.json(
      { error: "forbidden", message: "سجل التدقيق غير متاح لدورك." },
      { status: 403 },
    );
  }

  const sp = request.nextUrl.searchParams;
  const search = stripControlChars(sp.get("search") ?? "")
    .trim()
    .slice(0, 64)
    .toLowerCase();
  const action = stripControlChars(sp.get("action") ?? "")
    .trim()
    .slice(0, 40);
  const limitRaw = Number.parseInt(sp.get("limit") ?? "", 10);
  const limit = Number.isFinite(limitRaw) && limitRaw > 0 ? Math.min(limitRaw, 500) : 100;

  let rows = await listAudit();
  if (action) rows = rows.filter((r) => r.action === action);
  if (search) {
    rows = rows.filter((r) =>
      `${r.entity_id} ${r.summary} ${r.actor_role} ${r.action}`.toLowerCase().includes(search),
    );
  }

  return NextResponse.json({
    total: rows.length,
    rows: rows.slice(0, limit),
    actions: [...new Set((await listAudit()).map((r) => r.action))].sort(),
  });
}
