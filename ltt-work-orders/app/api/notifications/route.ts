// ============================================================================
// GET /api/notifications — الإشعارات الموجّهة لدور المستخدم الحالي
// ----------------------------------------------------------------------------
// قناة واحدة مُنفّذة في هذا الإصدار: داخل النظام. البريد والإشعار الفوري
// يحتاجان حساب مزوّد (SMTP أو خدمة Push) — مذكوران في PROJECT.md ضمن
// «ما لم يُنفَّذ بعد»، والنص جاهز للإرسال في حقل body.
// ============================================================================

import { NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { listNotifications } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await getSession();
  const all = await listNotifications();

  // الجمهور: إشعار بلا جمهور محدّد يظهر للجميع
  const mine = all.filter(
    (n) => !n.audience || n.audience.length === 0 || n.audience.includes(session.role),
  );

  return NextResponse.json({
    total: mine.length,
    unread: mine.filter((n) => !n.read).length,
    rows: mine.slice(0, 50),
  });
}
