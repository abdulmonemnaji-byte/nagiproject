// ============================================================================
// الخريطة التشغيلية التخطيطية
// ----------------------------------------------------------------------------
// خريطة SVG مبنية من إحداثيات المحطات في البيانات المرجعية — بلا أي خدمة
// خرائط خارجية.
//
// السبب قرار معماري لا اختصار: خريطة بلاطات (Tiles) تعني نداءً خارجياً لكل
// مربع، ومفتاحاً، وتتبّعاً لموقع مستخدمين داخليين. المطلوب هنا هو «أين تتكدّس
// الأوامر المفتوحة»، وهذا تجيب عنه نقاط موزّعة على إحداثيات حقيقية.
//
// حجم النقطة = عدد الأوامر المفتوحة · لونها = أسوأ حالة SLA على المحطة.
// الترقية إلى خريطة حقيقية لاحقاً تبدّل هذا المكوّن وحده.
// ============================================================================

import Link from "next/link";
import { spec } from "@/app.spec";
import { toneVar, type Tone } from "@/lib/spec";
import { Badge, EmptyState, SectionTitle } from "@/components/ui";
import { formatNumber } from "@/lib/format";

export interface MapPoint {
  code: string;
  name: string;
  regionLabel: string;
  lat: number;
  lng: number;
  open: number;
  breached: number;
  atRisk: number;
  stationStatus: string;
  stationTone: Tone;
}

/** حدود ليبيا تقريبياً — ثابتة حتى لا تتغيّر الخريطة مع تغيّر البيانات */
const BOUNDS = { minLng: 9, maxLng: 26, minLat: 19, maxLat: 34 };
const WIDTH = 640;
const HEIGHT = 420;

function project(lat: number, lng: number): { x: number; y: number } {
  const x = ((lng - BOUNDS.minLng) / (BOUNDS.maxLng - BOUNDS.minLng)) * WIDTH;
  // خط العرض معكوس: الأكبر شمالاً يعني أعلى في الشاشة
  const y = HEIGHT - ((lat - BOUNDS.minLat) / (BOUNDS.maxLat - BOUNDS.minLat)) * HEIGHT;
  return { x: Math.round(x), y: Math.round(y) };
}

export default function OpsMap({ points }: { points: MapPoint[] }) {
  if (points.length === 0) {
    return <EmptyState title="لا محطات لعرضها." />;
  }

  const maxOpen = Math.max(...points.map((p) => p.open), 1);

  return (
    <div>
      <SectionTitle hint="حجم النقطة = أوامر مفتوحة · اللون = أسوأ حالة SLA على المحطة">
        الخريطة التشغيلية
      </SectionTitle>

      <div className="overflow-x-auto">
        <svg
          viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
          className="h-auto w-full min-w-[520px]"
          role="img"
          aria-label="خريطة تخطيطية للمحطات وأوامر العمل المفتوحة"
        >
          {/* شبكة مرجعية خفيفة */}
          <rect x="0" y="0" width={WIDTH} height={HEIGHT} fill="var(--canvas-soft-2)" rx="8" />
          {[0.25, 0.5, 0.75].map((f) => (
            <line
              key={`v${f}`}
              x1={WIDTH * f}
              y1="0"
              x2={WIDTH * f}
              y2={HEIGHT}
              stroke="var(--hairline)"
              strokeDasharray="4 6"
            />
          ))}
          {[0.25, 0.5, 0.75].map((f) => (
            <line
              key={`h${f}`}
              x1="0"
              y1={HEIGHT * f}
              x2={WIDTH}
              y2={HEIGHT * f}
              stroke="var(--hairline)"
              strokeDasharray="4 6"
            />
          ))}

          {/* مراكز المناطق كمراجع نصية */}
          {spec.regions.map((region) => {
            const { x, y } = project(region.lat, region.lng);
            return (
              <g key={region.code}>
                <circle cx={x} cy={y} r="3" fill="var(--hairline-strong)" />
                <text
                  x={x}
                  y={y - 8}
                  textAnchor="middle"
                  style={{ fill: "var(--mute)", fontSize: "11px" }}
                >
                  {region.name}
                </text>
              </g>
            );
          })}

          {/* المحطات */}
          {points.map((point) => {
            const { x, y } = project(point.lat, point.lng);
            const radius = 4 + (point.open / maxOpen) * 12;
            const tone: Tone =
              point.breached > 0 ? "bad" : point.atRisk > 0 ? "warn" : point.open > 0 ? "info" : "muted";

            return (
              <g key={point.code}>
                <title>
                  {`${point.name} — ${point.open} مفتوح، ${point.breached} متجاوز، ${point.atRisk} قريب من التجاوز`}
                </title>
                <circle
                  cx={x}
                  cy={y}
                  r={radius}
                  fill={toneVar(tone)}
                  fillOpacity="0.35"
                  stroke={toneVar(tone)}
                  strokeWidth="1.5"
                />
                {point.open > 0 ? (
                  <text
                    x={x}
                    y={y + 3.5}
                    textAnchor="middle"
                    style={{ fill: "var(--ink)", fontSize: "10px", fontWeight: 600 }}
                  >
                    {point.open}
                  </text>
                ) : null}
              </g>
            );
          })}
        </svg>
      </div>

      {/* المفتاح + أعلى المحطات ضغطاً — نص مقروء بديل عن الخريطة */}
      <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px] text-muted">
        <span className="flex items-center gap-1">
          <span className="h-2.5 w-2.5 rounded-full" style={{ background: toneVar("bad") }} />
          فيها متجاوز
        </span>
        <span className="flex items-center gap-1">
          <span className="h-2.5 w-2.5 rounded-full" style={{ background: toneVar("warn") }} />
          قريبة من التجاوز
        </span>
        <span className="flex items-center gap-1">
          <span className="h-2.5 w-2.5 rounded-full" style={{ background: toneVar("info") }} />
          أوامر مفتوحة
        </span>
      </div>

      <ul className="mt-3 flex flex-wrap gap-2">
        {points
          .filter((p) => p.open > 0)
          .sort((a, b) => b.breached - a.breached || b.open - a.open)
          .slice(0, 8)
          .map((point) => (
            <li key={point.code} className="rounded-md border border-border px-2 py-1.5 text-[11px]">
              <Link href={`/records?station_code=${point.code}`} className="font-medium text-accent hover:underline">
                {point.code}
              </Link>
              <span className="text-muted"> · {point.regionLabel} · </span>
              <span className="tabular text-text">{formatNumber(point.open)} مفتوح</span>
              {point.breached > 0 ? (
                <Badge label={`${formatNumber(point.breached)} متجاوز`} tone="bad" />
              ) : null}
            </li>
          ))}
      </ul>
    </div>
  );
}
