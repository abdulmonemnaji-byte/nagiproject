// ============================================================================
// GET /api/teams — أحمال الفرق وحالتها
// ----------------------------------------------------------------------------
// المصدر الذي يقرأه مركز التوزيع قبل أي إسناد: من متاح، ومن فوق طاقته،
// وكم أمراً متجاوزاً يحمل كل فريق الآن.
// ============================================================================

import { NextResponse, type NextRequest } from "next/server";
import { getSession } from "@/lib/session";
import { scopeRows } from "@/lib/query";
import { listOrders } from "@/lib/store";
import { teamLoads, technicianLoads } from "@/lib/ops";
import { technicians } from "@/lib/reference";
import { stripControlChars } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const session = await getSession();
  const nowMs = Date.now();
  const rows = scopeRows(await listOrders(), session);

  const region = stripControlChars(request.nextUrl.searchParams.get("region") ?? "")
    .trim()
    .slice(0, 10);

  let loads = teamLoads(rows, nowMs);
  if (region) loads = loads.filter((l) => l.region === region);

  return NextResponse.json({
    generated_at: new Date(nowMs).toISOString(),
    teams: loads,
    technicians: technicianLoads(rows, nowMs),
    // أعضاء كل فريق — تحتاجها قائمة «عيّن فنياً»
    members: loads.map((l) => ({
      team_code: l.code,
      members: technicians()
        .filter((t) => t.team_code === l.code)
        .map((t) => ({ code: t.code, name: t.name, grade: t.grade })),
    })),
  });
}
