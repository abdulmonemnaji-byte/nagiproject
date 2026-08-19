// ============================================================================
// البيانات المرجعية: المناطق، المحطات، الفرق، الفنيون
// ----------------------------------------------------------------------------
// كل ما في هذا الملف مُختلق بالكامل. لا توجد ولن توجد محطة حقيقية ولا اسم
// موظف حقيقي هنا. الأسماء مركّبة من بنوك نصية اصطناعية.
//
// المولّد حتمي (deterministic): نفس البذرة في app.spec.ts ⇒ نفس المحطات
// والفرق والفنيين على كل جهاز، وهذا ما يجعل الدعم والعرض التوضيحي ممكنين.
//
// الملف نقي: لا نظام ملفات ولا متغيّرات بيئة، فيصلح للخادم والعميل معاً.
// ============================================================================

import { spec } from "@/app.spec";
import type { AppSpec, FieldSpec, Tone } from "@/lib/spec";

// ---------------------------------------------------------------------------
// مولّد أرقام شبه عشوائية بذرته ثابتة
// ---------------------------------------------------------------------------

export function mulberry32(seed: number) {
  let a = seed >>> 0;
  return function next(): number {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function pick<T>(rnd: () => number, items: readonly T[]): T {
  return items[Math.floor(rnd() * items.length)] as T;
}

// ---------------------------------------------------------------------------
// حالات الفرق والمحطات
// ---------------------------------------------------------------------------

export interface StatusOption {
  value: string;
  label: string;
  tone: Tone;
}

export const TEAM_STATUSES: readonly StatusOption[] = [
  { value: "available", label: "متاح", tone: "good" },
  { value: "busy", label: "مشغول", tone: "warn" },
  { value: "on_task", label: "في مهمة", tone: "warn" },
  { value: "unavailable", label: "غير متاح", tone: "muted" },
  { value: "out_of_service", label: "خارج الخدمة", tone: "bad" },
];

export const STATION_STATUSES: readonly StatusOption[] = [
  { value: "up", label: "تعمل", tone: "good" },
  { value: "degraded", label: "تعمل بقدرة محدودة", tone: "warn" },
  { value: "down", label: "متوقفة", tone: "bad" },
  { value: "maintenance", label: "تحت الصيانة", tone: "info" },
];

export function teamStatus(value: string): StatusOption {
  return TEAM_STATUSES.find((s) => s.value === value) ?? TEAM_STATUSES[3];
}

export function stationStatus(value: string): StatusOption {
  return STATION_STATUSES.find((s) => s.value === value) ?? STATION_STATUSES[0];
}

/** الفرق التي لا يجوز إسناد عمل جديد إليها إلا بتجاوز صريح من المشرف */
export function isDispatchable(status: string): boolean {
  return status === "available" || status === "busy" || status === "on_task";
}

// ---------------------------------------------------------------------------
// الأنواع
// ---------------------------------------------------------------------------

export interface Station {
  code: string;
  name: string;
  region: string;
  type: string;
  status: string;
  lat: number;
  lng: number;
  equipment: string[];
}

export interface Team {
  code: string;
  name: string;
  region: string;
  specialty: string;
  status: string;
  /** الطاقة الاستيعابية: أوامر عمل مفتوحة يمكن للفريق حملها في وقت واحد */
  capacity: number;
  /** سجل أداء تاريخي اصطناعي، 0-100 — يستخدمه محرك الاقتراح */
  performance: number;
}

export interface Technician {
  code: string;
  name: string;
  team_code: string;
  region: string;
  specialty: string;
  /** المستوى: يرفع أو يخفض ترجيح الفني في الاقتراح */
  grade: "أول" | "ثانٍ" | "مساعد";
}

// ---------------------------------------------------------------------------
// بنوك نصية اصطناعية
// ---------------------------------------------------------------------------

const SITE_BANK = [
  "الحي الصناعي",
  "المنطقة الشرقية",
  "المنطقة الغربية",
  "المدخل الشمالي",
  "الطريق الدائري",
  "مخرج 7",
  "السوق المركزي",
  "المنطقة السكنية أ",
  "المنطقة السكنية ب",
  "تلة الإرسال",
  "قرب المستودع",
  "الساحل",
];

// أسماء اصطناعية للفنيين — مركّبة، ولا تمثّل أي شخص حقيقي.
const FIRST_NAMES = [
  "سالم",
  "عبدالله",
  "محمد",
  "مصطفى",
  "خالد",
  "يوسف",
  "إبراهيم",
  "عمر",
  "أنس",
  "طارق",
  "هيثم",
  "بشير",
  "نوري",
  "رمزي",
  "فتحي",
];

const LAST_INITIALS = ["أ.", "ب.", "ج.", "د.", "ط.", "ع.", "ف.", "م.", "ن.", "هـ."];

// ---------------------------------------------------------------------------
// المولّدات — تُحسب مرة واحدة وتُخزَّن في ذاكرة الوحدة (module cache)
// ---------------------------------------------------------------------------

function buildStations(s: AppSpec): Station[] {
  const rnd = mulberry32(s.seed.randomSeed + 11);
  const perRegion = Math.max(1, Math.round(s.seed.stations / s.regions.length));
  const out: Station[] = [];

  for (const region of s.regions) {
    for (let i = 0; i < perRegion && out.length < s.seed.stations; i++) {
      const index = i + 1;
      const site = pick(rnd, SITE_BANK);
      const equipmentCount = 3 + Math.floor(rnd() * 3);
      const equipment: string[] = [];
      for (let e = 0; e < equipmentCount; e++) {
        const item = pick(rnd, s.equipmentTypes);
        if (!equipment.includes(item)) equipment.push(item);
      }

      // حالة المحطة: الأغلبية تعمل — نريد بيانات واقعية لا لوحة كلها حمراء
      const roll = rnd();
      const status =
        roll > 0.9 ? "down" : roll > 0.78 ? "degraded" : roll > 0.72 ? "maintenance" : "up";

      out.push({
        code: `STN-${region.code}-${String(index).padStart(2, "0")}`,
        name: `${region.name} ${index} — ${site}`,
        region: region.code,
        type: pick(rnd, s.stationTypes),
        status,
        // إزاحة صغيرة حول مركز المنطقة لتفريق النقاط على الخريطة التخطيطية
        lat: Math.round((region.lat + (rnd() - 0.5) * 0.9) * 1000) / 1000,
        lng: Math.round((region.lng + (rnd() - 0.5) * 0.9) * 1000) / 1000,
        equipment,
      });
    }
  }
  return out;
}

function buildTeams(s: AppSpec): Team[] {
  const rnd = mulberry32(s.seed.randomSeed + 22);
  const out: Team[] = [];

  for (let i = 0; i < s.seed.teams; i++) {
    const region = s.regions[i % s.regions.length];

    // إزاحة التخصص بعدد الدورات: بدونها يحصل كل فريقين في نفس المنطقة على
    // *نفس* التخصص (لأن i و i+5 يعطيان نفس الباقي)، فتصبح كل منطقة بتخصص
    // واحد ويستحيل على محرك الاقتراح أن يطابق التخصص أصلاً.
    const cycle = Math.floor(i / s.regions.length);
    const specialty = s.specialties[(i + cycle) % s.specialties.length];
    const roll = rnd();
    const status =
      roll > 0.93 ? "out_of_service" : roll > 0.85 ? "unavailable" : roll > 0.55 ? "on_task" : "available";

    out.push({
      code: `TM-${String(i + 1).padStart(2, "0")}`,
      name: `فريق ${specialty} — ${region.name} ${Math.floor(i / s.regions.length) + 1}`,
      region: region.code,
      specialty,
      status,
      capacity: 3 + Math.floor(rnd() * 4),
      performance: 60 + Math.floor(rnd() * 40),
    });
  }
  return out;
}

function buildTechnicians(s: AppSpec, teams: Team[]): Technician[] {
  const rnd = mulberry32(s.seed.randomSeed + 33);
  const out: Technician[] = [];
  const grades: Technician["grade"][] = ["أول", "ثانٍ", "مساعد"];

  for (let i = 0; i < s.seed.technicians; i++) {
    const team = teams[i % teams.length];
    out.push({
      code: `TC-${String(i + 1).padStart(3, "0")}`,
      name: `${pick(rnd, FIRST_NAMES)} ${pick(rnd, LAST_INITIALS)}`,
      team_code: team.code,
      region: team.region,
      specialty: team.specialty,
      grade: grades[i % grades.length],
    });
  }
  return out;
}

const STATIONS = buildStations(spec);
const TEAMS = buildTeams(spec);
const TECHNICIANS = buildTechnicians(spec, TEAMS);

export function stations(): Station[] {
  return STATIONS;
}

export function teams(): Team[] {
  return TEAMS;
}

export function technicians(): Technician[] {
  return TECHNICIANS;
}

// ---------------------------------------------------------------------------
// عمليات بحث سريعة
// ---------------------------------------------------------------------------

const STATION_BY_CODE = new Map(STATIONS.map((s) => [s.code, s]));
const TEAM_BY_CODE = new Map(TEAMS.map((t) => [t.code, t]));
const TECH_BY_CODE = new Map(TECHNICIANS.map((t) => [t.code, t]));

export function station(code: string): Station | undefined {
  return STATION_BY_CODE.get(code);
}

export function team(code: string): Team | undefined {
  return TEAM_BY_CODE.get(code);
}

export function technician(code: string): Technician | undefined {
  return TECH_BY_CODE.get(code);
}

export function regionName(code: string): string {
  return spec.regions.find((r) => r.code === code)?.name ?? code;
}

export function teamsInRegion(regionCode: string): Team[] {
  return TEAMS.filter((t) => t.region === regionCode);
}

export function techniciansInTeam(teamCode: string): Technician[] {
  return TECHNICIANS.filter((t) => t.team_code === teamCode);
}

// ---------------------------------------------------------------------------
// خيارات الحقول — مصدر واحد للنموذج والفلاتر والتحقق الخادمي
// ---------------------------------------------------------------------------

export interface Option {
  value: string;
  label: string;
}

/**
 * يعيد القيم المسموحة لحقل من نوع enum.
 * التحقق الخادمي يستدعي نفس الدالة، فلا يمكن أن تختلف قائمة النموذج
 * عن القائمة التي يقبلها الخادم.
 */
export function fieldOptions(fieldName: string): Option[] {
  // التصريح بالنوع مقصود: `satisfies` في app.spec.ts يُبقي الأنواع الحرفية،
  // فبدون هذا السطر يرى TypeScript اتحاد أشكال الحقول المعرّفة فعلاً لا العقد.
  const field: FieldSpec | undefined = spec.fields.find((f) => f.name === fieldName);
  if (!field) return [];

  if (field.options) {
    return field.options.map((value) => ({ value, label: value }));
  }

  if (field.optionsFrom) {
    switch (field.optionsFrom) {
      case "orderTypes":
        return spec.orderTypes.map((t) => ({ value: t.value, label: t.label }));
      case "sources":
        return spec.sources.map((v) => ({ value: v, label: v }));
      case "equipmentTypes":
        return spec.equipmentTypes.map((v) => ({ value: v, label: v }));
      case "delayReasons":
        return spec.delayReasons.map((v) => ({ value: v, label: v }));
      case "stationTypes":
        return spec.stationTypes.map((v) => ({ value: v, label: v }));
      case "specialties":
        return spec.specialties.map((v) => ({ value: v, label: v }));
    }
  }

  if (field.refSource) {
    switch (field.refSource) {
      case "regions":
        return spec.regions.map((r) => ({ value: r.code, label: r.name }));
      case "stations":
        return STATIONS.map((s) => ({ value: s.code, label: `${s.name} · ${s.code}` }));
      case "teams":
        return TEAMS.map((t) => ({ value: t.code, label: `${t.name} · ${t.code}` }));
      case "technicians":
        return TECHNICIANS.map((t) => ({
          value: t.code,
          label: `${t.name} · ${t.code}`,
        }));
    }
  }

  return [];
}

/** التسمية المعروضة لقيمة حقل — يمنع ظهور أكواد جافة في الجدول */
export function optionLabel(fieldName: string, value: unknown): string {
  if (value === null || value === undefined || value === "") return "—";
  const raw = String(value);
  return fieldOptions(fieldName).find((o) => o.value === raw)?.label ?? raw;
}
