"use client";

// ============================================================================
// البحث السريع
// ----------------------------------------------------------------------------
// يبحث في رقم أمر العمل، كود المحطة واسمها، اسم الفريق، اسم الفني، والمنطقة.
// النتيجة رابط: البحث يعيش في العنوان (query string) لا في ذاكرة المكوّن،
// فيمكن إرسال الشاشة المفلترة لزميل، وزر الرجوع يعمل كما يتوقّعه المستخدم.
// ============================================================================

import { useRouter } from "next/navigation";
import { useState } from "react";

export default function GlobalSearch() {
  const router = useRouter();
  const [value, setValue] = useState("");

  function submit(event: React.FormEvent) {
    event.preventDefault();
    const term = value.trim();
    router.push(term ? `/records?search=${encodeURIComponent(term)}` : "/records");
  }

  return (
    <form onSubmit={submit} className="flex items-center gap-1.5" role="search">
      <label htmlFor="global-search" className="sr-only">
        بحث سريع
      </label>
      <input
        id="global-search"
        type="search"
        value={value}
        onChange={(event) => setValue(event.target.value)}
        placeholder="ابحث: WO-1042 · STN-TRP-03 · فريق راديو"
        className="h-8 w-56 rounded-md border border-border bg-surface px-2 text-xs text-text placeholder:text-muted sm:w-72"
      />
      <button
        type="submit"
        className="h-8 rounded-md border border-border bg-surface px-2 text-xs font-medium text-text hover:bg-inset"
      >
        بحث
      </button>
    </form>
  );
}
