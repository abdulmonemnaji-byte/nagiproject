// ============================================================================
// مركز الإشعارات
// ----------------------------------------------------------------------------
// مكوّن خادم، والقائمة المنسدلة عنصر <details> أصلي — بلا جافاسكربت ولا حالة.
// كل إشعار موجّه لأدوار محدّدة: الفني لا يُغرَق بإشعارات إدارية.
//
// القناة المُنفّذة هنا هي «داخل النظام». البريد والإشعار الفوري يحتاجان
// حساب مزوّد، ونص الرسالة جاهز في body — انظر PROJECT.md.
// ============================================================================

import Link from "next/link";
import { listNotifications } from "@/lib/store";
import { getSession } from "@/lib/session";
import { formatRelative } from "@/lib/format";
import { toneClasses } from "@/lib/spec";

export default async function NotificationBell() {
  const session = await getSession();
  const nowMs = Date.now();
  const all = await listNotifications();

  const mine = all
    .filter((n) => !n.audience || n.audience.length === 0 || n.audience.includes(session.role))
    .slice(0, 12);

  const unread = mine.filter((n) => !n.read).length;

  return (
    <details className="relative no-print">
      <summary
        className="flex h-8 cursor-pointer list-none items-center gap-1.5 rounded-md border border-border bg-surface px-2 text-xs font-medium text-text hover:bg-inset"
        aria-label={`الإشعارات: ${unread} غير مقروء`}
      >
        <span>الإشعارات</span>
        <span
          className={`tabular inline-flex min-w-5 justify-center rounded-full px-1 py-0.5 text-[10px] ${
            unread > 0 ? "bg-bad text-white" : "bg-inset text-muted"
          }`}
        >
          {unread}
        </span>
      </summary>

      <div className="absolute end-0 z-30 mt-1.5 w-80 max-w-[90vw] rounded-lg bg-surface p-2 shadow-float">
        {mine.length === 0 ? (
          <p className="p-3 text-xs text-muted">لا إشعارات لدورك الحالي.</p>
        ) : (
          <ul className="thin-scroll max-h-80 overflow-y-auto">
            {mine.map((n) => (
              <li key={n.id} className="border-b border-border last:border-0">
                <Link
                  href={n.work_order_id ? `/records/${n.work_order_id}` : "/live"}
                  className="block rounded px-2 py-2 hover:bg-inset"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`inline-flex rounded-full border px-1.5 py-0.5 text-[10px] ${toneClasses(n.tone)}`}
                    >
                      {n.event}
                    </span>
                    <span className="text-[10px] text-muted">{formatRelative(n.at, nowMs)}</span>
                  </div>
                  <p className="mt-1 text-xs font-medium text-text">{n.title}</p>
                  <p className="line-clamp-2 text-[11px] text-body">{n.body}</p>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </details>
  );
}
