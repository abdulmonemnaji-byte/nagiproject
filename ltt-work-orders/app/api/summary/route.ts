// ============================================================================
// GET /api/summary — أرقام اللوحة
// ----------------------------------------------------------------------------
// نفس دوال الحساب التي تستخدمها الصفحات (lib/ops.ts)، فلا يمكن أن يختلف
// الرقم بين الشاشة والـ API والتقرير المصدَّر.
// ============================================================================

import { NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { scopeRows } from "@/lib/query";
import { listOrders, storageMode } from "@/lib/store";
import {
  byPriority,
  byRegion,
  bySlaState,
  byStatus,
  byType,
  computeMetrics,
  kpis,
  teamLoads,
} from "@/lib/ops";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const session = await getSession();
    const nowMs = Date.now();
    const rows = scopeRows(await listOrders(), session);

    return NextResponse.json({
      generated_at: new Date(nowMs).toISOString(),
      total: rows.length,
      storage: storageMode(),
      role: session.role,
      metrics: computeMetrics(rows, nowMs),
      kpis: kpis(rows, nowMs),
      distribution: {
        status: byStatus(rows),
        priority: byPriority(rows),
        region: byRegion(rows),
        type: byType(rows),
        sla: bySlaState(rows, nowMs),
      },
      teams: teamLoads(rows, nowMs),
    });
  } catch {
    return NextResponse.json(
      { error: "summary_failed", message: "تعذّر حساب المؤشرات." },
      { status: 500 },
    );
  }
}
