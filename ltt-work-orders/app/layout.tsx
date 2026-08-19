// ============================================================================
// الهيكل الجذري — الخطوط، اتجاه الصفحة، والغلاف العام
// ----------------------------------------------------------------------------
// ثلاثة خطوط بأدوار واضحة:
//   Cairo       — كل النص العربي وواجهة المستخدم
//   Geist       — النص اللاتيني داخل النص العربي (الأكواد الإنجليزية)
//   Geist Mono  — التسميات التقنية: رؤوس الجداول، المعرّفات، الأكواد
//
// اللغة والاتجاه يأتيان من app.spec.ts: تحويل التطبيق إلى الإنجليزية يعني
// تغيير dir إلى "ltr" في المواصفة، دون لمس أي ملف آخر.
// ============================================================================

import type { Metadata } from "next";
import { Cairo, Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { spec } from "@/app.spec";
import AppShell from "@/components/AppShell";

const geist = Geist({ variable: "--font-latin", subsets: ["latin"], display: "swap" });
const geistMono = Geist_Mono({
  variable: "--font-mono-latin",
  subsets: ["latin"],
  display: "swap",
});
const cairo = Cairo({ variable: "--font-arabic", subsets: ["arabic"], display: "swap" });

export const metadata: Metadata = {
  title: spec.app.name,
  description: `${spec.app.nameEn} — تطبيق داخلي ببيانات اصطناعية بالكامل.`,
};

/**
 * يطبّق الوضع الليلي قبل أول رسم.
 * بدونه تلمع الشاشة بالأبيض لجزء من الثانية عند كل تحميل في وضع ليلي —
 * مزعج في مركز عمليات مظلم، ورخيص جداً إصلاحه هنا.
 */
const THEME_SCRIPT = `try{var t=localStorage.getItem('ltt-theme');if(t==='dark'||t==='light'){document.documentElement.setAttribute('data-theme',t);}}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang={spec.app.locale}
      dir={spec.app.dir}
      className={`${geist.variable} ${geistMono.variable} ${cairo.variable} h-full`}
      suppressHydrationWarning
    >
      <body className="min-h-full bg-bg text-text antialiased">
        {/* أول عنصر في body: يعمل قبل رسم أي محتوى */}
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
