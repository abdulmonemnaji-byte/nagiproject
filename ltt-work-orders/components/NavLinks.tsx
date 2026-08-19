"use client";

// ============================================================================
// روابط التنقّل — العنصر النشط يُحدَّد من المسار الحالي
// ----------------------------------------------------------------------------
// مكوّن عميل صغير جداً بسبب واحد: usePathname. باقي الهيكل يبقى مكوّن خادم،
// فلا نشحن الشريط الجانبي كله إلى المتصفح مقابل تظليل رابط.
//
// الروابط تُمرَّر من الخادم بعد تصفيتها حسب صلاحيات الدور — لا نعرض شاشة
// لا يستطيع المستخدم فتحها.
// ============================================================================

import Link from "next/link";
import { usePathname } from "next/navigation";

export interface NavItem {
  href: string;
  label: string;
  hint?: string;
}

export default function NavLinks({ items }: { items: NavItem[] }) {
  const pathname = usePathname();

  return (
    <nav aria-label="التنقّل الرئيسي" className="flex gap-1 overflow-x-auto px-2 pb-3 lg:flex-col lg:overflow-visible">
      {items.map((item) => {
        const active =
          item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            title={item.hint}
            aria-current={active ? "page" : undefined}
            className={`whitespace-nowrap rounded-md px-3 py-2 text-sm transition ${
              active
                ? "bg-inset font-medium text-text"
                : "text-body hover:bg-inset hover:text-text"
            }`}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
