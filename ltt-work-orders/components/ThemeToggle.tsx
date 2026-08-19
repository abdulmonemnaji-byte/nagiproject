"use client";

// ============================================================================
// مبدّل الوضع الليلي
// ----------------------------------------------------------------------------
// ثلاث حالات: تلقائي (تفضيل النظام) · نهاري · ليلي.
// الاختيار يُكتب في data-theme على عنصر html ويُحفظ في localStorage، وسكربت
// صغير في app/layout.tsx يطبّقه قبل أول رسم حتى لا يلمع البياض ليلاً.
//
// لا يوجد صنف dark: واحد في التطبيق — كل الألوان متغيّرات CSS تُعاد تعريفها
// في globals.css. تكلفة الوضع الليلي هنا: هذا الملف فقط.
// ============================================================================

import { useEffect, useState } from "react";

type Choice = "auto" | "light" | "dark";

const STORAGE_KEY = "ltt-theme";

function apply(choice: Choice) {
  const root = document.documentElement;
  if (choice === "auto") root.removeAttribute("data-theme");
  else root.setAttribute("data-theme", choice);
}

export default function ThemeToggle() {
  const [choice, setChoice] = useState<Choice>("auto");

  useEffect(() => {
    const stored = window.localStorage.getItem(STORAGE_KEY) as Choice | null;
    if (stored === "light" || stored === "dark" || stored === "auto") setChoice(stored);
  }, []);

  function change(next: Choice) {
    setChoice(next);
    window.localStorage.setItem(STORAGE_KEY, next);
    apply(next);
  }

  const options: { value: Choice; label: string; title: string }[] = [
    { value: "auto", label: "تلقائي", title: "يتبع إعداد نظام التشغيل" },
    { value: "light", label: "نهاري", title: "وضع نهاري ثابت" },
    { value: "dark", label: "ليلي", title: "وضع ليلي ثابت" },
  ];

  return (
    <div
      className="inline-flex rounded-md border border-border bg-surface p-0.5"
      role="group"
      aria-label="وضع العرض"
    >
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          title={option.title}
          aria-pressed={choice === option.value}
          onClick={() => change(option.value)}
          className={`rounded px-2 py-1 text-[11px] font-medium transition ${
            choice === option.value ? "bg-inset text-text" : "text-muted hover:text-text"
          }`}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
