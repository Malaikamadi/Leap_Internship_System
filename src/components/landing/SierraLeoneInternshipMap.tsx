import React, { useMemo, useState } from 'react';
import {
  FREETOWN_HUB,
  SIERRA_LEONE_DISTRICTS,
  SIERRA_LEONE_VIEWBOX,
  SierraLeoneDistrict,
} from '../../data/sierraLeoneDistricts';

export interface DistrictPlacementSummary {
  districtPcode: string;
  organizationCount: number;
  activePlacementCount: number;
  organizationNames: string[];
}

interface SierraLeoneInternshipMapProps {
  offsetX?: number;
  offsetY?: number;
  placementSummaries?: Record<string, DistrictPlacementSummary>;
  isAuthenticatedView?: boolean;
}

/**
 * Resolves a Sierra Leone host organization city/address string into an official ADM2 district pcode.
 */
export function matchSierraLeoneDistrictPcode(cityOrAddress?: string | null): string | null {
  if (!cityOrAddress) return null;
  const q = cityOrAddress.trim().toLowerCase();
  if (!q) return null;

  if (
    q.includes('freetown') ||
    q.includes('western area urban') ||
    q.includes('western urban') ||
    q.includes('hill station') ||
    q.includes('tower hill') ||
    q.includes('wilkinson') ||
    q.includes('siaka stevens')
  ) {
    return 'SL0402';
  }
  if (
    q.includes('waterloo') ||
    q.includes('western area rural') ||
    q.includes('western rural')
  ) {
    return 'SL0401';
  }
  if (q.includes('port loko') || q.includes('lunsar') || q.includes('masiaka')) return 'SL0503';
  if (q.includes('kambia') || q.includes('kukuna')) return 'SL0501';
  if (q.includes('karene') || q.includes('kamakwie')) return 'SL0502';
  if (q.includes('makeni') || q.includes('bombali')) return 'SL0201';
  if (q.includes('kabala') || q.includes('koinadugu')) return 'SL0203';
  if (q.includes('falaba') || q.includes('bendugu')) return 'SL0206';
  if (q.includes('magburaka') || q.includes('mile 91') || q.includes('tonkolili')) return 'SL0205';
  if (q.includes('koidu') || q.includes('sefaddu') || q.includes('kono')) return 'SL0103';
  if (q.includes('kenema')) return 'SL0102';
  if (q.includes('kailahun')) return 'SL0101';
  if (q.includes('bo town') || q === 'bo' || q.startsWith('bo ') || q.endsWith(' bo'))
    return 'SL0301';
  if (q.includes('bonthe') || q.includes('mattru')) return 'SL0302';
  if (q.includes('moyamba')) return 'SL0303';
  if (q.includes('pujehun')) return 'SL0304';

  return null;
}

function formatProvinceLabel(province: string): string {
  if (province === 'Western') return 'Western Area';
  return `${province} Province`;
}

// Ordered geographically so outward particle waves stagger smoothly across Sierra Leone
const CONNECTION_STAGGER_ORDER = [
  'SL0401', // Western Area Rural
  'SL0503', // Port Loko
  'SL0303', // Moyamba
  'SL0501', // Kambia
  'SL0201', // Bombali
  'SL0302', // Bonthe
  'SL0502', // Karene
  'SL0205', // Tonkolili
  'SL0301', // Bo
  'SL0304', // Pujehun
  'SL0203', // Koinadugu
  'SL0102', // Kenema
  'SL0103', // Kono
  'SL0206', // Falaba
  'SL0101', // Kailahun
];

/**
 * Borderless, offline interactive 16-district geographical SVG map of Sierra Leone
 * blending directly into the navy-blue hero background with Freetown as the central hub.
 */
export const SierraLeoneInternshipMap: React.FC<SierraLeoneInternshipMapProps> = ({
  offsetX = 0,
  offsetY = 0,
  placementSummaries = {},
  isAuthenticatedView = false,
}) => {
  const [hoveredPcode, setHoveredPcode] = useState<string | null>(null);
  const [pinnedPcode, setPinnedPcode] = useState<string | null>(null);

  const reducedMotion = useMemo(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }, []);

  const activePcode = hoveredPcode ?? pinnedPcode;
  const activeDistrict: SierraLeoneDistrict | null = useMemo(
    () => SIERRA_LEONE_DISTRICTS.find((d) => d.pcode === activePcode) || null,
    [activePcode]
  );

  // All 15 non-Freetown districts receive staggered connection curves from Freetown
  const destinationDistricts = useMemo(() => {
    const orderIdx = Object.fromEntries(
      CONNECTION_STAGGER_ORDER.map((code, i) => [code, i])
    );
    return SIERRA_LEONE_DISTRICTS.filter((d) => d.pcode !== FREETOWN_HUB.districtPcode).sort(
      (a, b) => (orderIdx[a.pcode] ?? 99) - (orderIdx[b.pcode] ?? 99)
    );
  }, []);

  const freetownStats = placementSummaries[FREETOWN_HUB.districtPcode];

  const getCurvedConnectionPath = (from: [number, number], to: [number, number]) => {
    const mx = (from[0] + to[0]) / 2;
    const my = (from[1] + to[1]) / 2;
    const dx = to[0] - from[0];
    const dy = to[1] - from[1];
    // Gentle northward arc proportional to span
    const span = Math.hypot(dx, dy);
    const lift = Math.min(34, Math.max(10, span * 0.14));
    const cx = mx - dy * 0.08;
    const cy = my - lift;
    return `M${from[0]},${from[1]} Q${cx.toFixed(1)},${cy.toFixed(1)} ${to[0]},${to[1]}`;
  };

  // Tooltip anchor clamped cleanly inside the canvas bounds
  const tooltipPos = useMemo(() => {
    if (!activeDistrict) return null;
    const [ax, ay] =
      activeDistrict.pcode === FREETOWN_HUB.districtPcode
        ? FREETOWN_HUB.coords
        : activeDistrict.center;
    const leftPct = Math.min(76, Math.max(22, (ax / 580) * 100));
    const topPct = Math.min(82, Math.max(14, (ay / 560) * 100));
    return { leftPct, topPct };
  }, [activeDistrict]);

  const tx = reducedMotion ? 0 : offsetX * 0.45;
  const ty = reducedMotion ? 0 : offsetY * 0.45;

  const activeStats = activeDistrict ? placementSummaries[activeDistrict.pcode] : undefined;

  return (
    <div className="relative mx-auto w-full max-w-[440px] lg:max-w-[520px] select-none">
      {/* Seamless Transparent SVG Surface (no rectangular card, no shadows, no outer blur) */}
      <div
        className="relative"
        style={{
          transform: reducedMotion ? undefined : `translate3d(${tx}px, ${ty}px, 0)`,
          transition: reducedMotion ? undefined : 'transform 240ms ease-out',
        }}
      >
        <div className="relative aspect-[580/515] w-full">
          <svg
            viewBox={SIERRA_LEONE_VIEWBOX}
            role="img"
            aria-label="Interactive map of Sierra Leone showing all 16 districts connected from Freetown University Hub"
            className="w-full h-full overflow-visible"
          >
            <defs>
              <linearGradient id="slConnectionLineGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#5eead4" stopOpacity="0.65" />
                <stop offset="100%" stopColor="#2dd4bf" stopOpacity="0.22" />
              </linearGradient>
            </defs>

            {/* 1. All 16 Official Sierra Leone District Polygons */}
            <g>
              {SIERRA_LEONE_DISTRICTS.map((district) => {
                const isFreetown = district.pcode === FREETOWN_HUB.districtPcode;
                const isActive = activePcode === district.pcode;

                return (
                  <path
                    key={district.pcode}
                    d={district.path}
                    tabIndex={0}
                    role="button"
                    aria-label={`${district.name}, ${formatProvinceLabel(district.province)}${
                      isFreetown ? ' — Freetown University Hub' : ''
                    }`}
                    onMouseEnter={() => setHoveredPcode(district.pcode)}
                    onMouseLeave={() => setHoveredPcode(null)}
                    onFocus={() => setHoveredPcode(district.pcode)}
                    onBlur={() => setHoveredPcode(null)}
                    onClick={() =>
                      setPinnedPcode((prev) => (prev === district.pcode ? null : district.pcode))
                    }
                    className="cursor-pointer outline-none transition-colors duration-200"
                    fill={
                      isActive
                        ? 'rgba(20, 184, 166, 0.24)'
                        : isFreetown
                        ? 'rgba(20, 184, 166, 0.20)'
                        : 'rgba(13, 148, 136, 0.07)'
                    }
                    stroke="#2dd4bf"
                    strokeWidth={isActive ? 1.25 : isFreetown ? 1.1 : 0.75}
                    strokeOpacity={isActive ? 0.95 : isFreetown ? 0.85 : 0.45}
                    strokeLinejoin="round"
                  />
                );
              })}
            </g>

            {/* 2. 15 Subtle Curved Connections + Traveling Particles from Freetown */}
            <g className="pointer-events-none">
              {destinationDistricts.map((target, idx) => {
                const curvePath = getCurvedConnectionPath(FREETOWN_HUB.coords, target.center);
                const delaySec = `${(idx * 0.42).toFixed(2)}s`;
                const durSec = '6.4s';
                const isTargetActive = activePcode === target.pcode;

                return (
                  <g key={`conn-${target.pcode}`}>
                    <path
                      d={curvePath}
                      fill="none"
                      stroke="url(#slConnectionLineGrad)"
                      strokeWidth={isTargetActive ? 1.35 : 0.85}
                      strokeOpacity={isTargetActive ? 0.85 : 0.55}
                    />
                    {/* Luminous particle traveling smoothly from Freetown toward destination */}
                    <circle
                      r="2.1"
                      fill="#99f6e4"
                      className="leap-map-particle"
                      style={
                        {
                          offsetPath: `path('${curvePath}')`,
                          '--packet-delay': delaySec,
                          '--packet-dur': durSec,
                        } as React.CSSProperties
                      }
                    />
                  </g>
                );
              })}
            </g>

            {/* 3. Destination District Markers (all 15 non-Freetown districts) */}
            <g>
              {destinationDistricts.map((target, idx) => {
                const [x, y] = target.center;
                const delaySec = `${(idx * 0.42).toFixed(2)}s`;
                const durSec = '6.4s';
                const isTargetActive = activePcode === target.pcode;
                const stats = placementSummaries[target.pcode];
                const hasVerifiedData =
                  isAuthenticatedView &&
                  Boolean(stats) &&
                  (stats.activePlacementCount > 0 || stats.organizationCount > 0);

                return (
                  <g
                    key={`marker-${target.pcode}`}
                    onMouseEnter={() => setHoveredPcode(target.pcode)}
                    onMouseLeave={() => setHoveredPcode(null)}
                    onClick={() =>
                      setPinnedPcode((prev) => (prev === target.pcode ? null : target.pcode))
                    }
                    className="cursor-pointer"
                  >
                    {/* Subtle destination illumination ring synced to arriving particle */}
                    <circle
                      cx={x}
                      cy={y}
                      r="6"
                      fill="none"
                      stroke="#5eead4"
                      strokeWidth="1.1"
                      className="leap-map-arrival pointer-events-none"
                      style={
                        {
                          '--packet-delay': delaySec,
                          '--packet-dur': durSec,
                        } as React.CSSProperties
                      }
                    />
                    <circle
                      cx={x}
                      cy={y}
                      r={isTargetActive ? 4.4 : hasVerifiedData ? 3.8 : 3.1}
                      fill={isTargetActive || hasVerifiedData ? '#2dd4bf' : '#14b8a6'}
                      fillOpacity={isTargetActive ? 1 : 0.85}
                      stroke="#002B49"
                      strokeWidth="0.9"
                    />
                    <circle cx={x} cy={y} r="1.2" fill="#f0fdfa" />
                  </g>
                );
              })}
            </g>

            {/* 4. Primary University Hub Marker: Freetown (Western Area Urban) */}
            <g
              onMouseEnter={() => setHoveredPcode(FREETOWN_HUB.districtPcode)}
              onMouseLeave={() => setHoveredPcode(null)}
              onClick={() =>
                setPinnedPcode((prev) =>
                  prev === FREETOWN_HUB.districtPcode ? null : FREETOWN_HUB.districtPcode
                )
              }
              className="cursor-pointer"
            >
              <circle
                cx={FREETOWN_HUB.coords[0]}
                cy={FREETOWN_HUB.coords[1]}
                r="17"
                fill="none"
                stroke="#5eead4"
                strokeOpacity="0.5"
                strokeWidth="1.1"
                className="leap-beacon-ring pointer-events-none"
              />
              <circle
                cx={FREETOWN_HUB.coords[0]}
                cy={FREETOWN_HUB.coords[1]}
                r="11"
                fill="none"
                stroke="#2dd4bf"
                strokeOpacity="0.45"
                strokeWidth="1"
                className="leap-beacon-ring-delayed pointer-events-none"
              />
              <circle
                cx={FREETOWN_HUB.coords[0]}
                cy={FREETOWN_HUB.coords[1]}
                r="5.2"
                fill="#14b8a6"
                stroke="#5eead4"
                strokeWidth="1.2"
              />
              <circle
                cx={FREETOWN_HUB.coords[0]}
                cy={FREETOWN_HUB.coords[1]}
                r="2.1"
                fill="#ffffff"
              />

              {/* Crisp Freetown · University Hub Label */}
              <g
                transform={`translate(${FREETOWN_HUB.coords[0] - 8}, ${FREETOWN_HUB.coords[1] - 26})`}
                className="pointer-events-none"
              >
                <rect
                  x="-10"
                  y="-14"
                  width="142"
                  height="22"
                  rx="4"
                  fill="#00223b"
                  fillOpacity="0.88"
                  stroke="#2dd4bf"
                  strokeOpacity="0.5"
                  strokeWidth="0.8"
                />
                <circle cx="0" cy="-3" r="2.4" fill="#2dd4bf" />
                <text
                  x="8"
                  y="0.5"
                  fill="#f8fafc"
                  fontSize="10"
                  fontWeight="600"
                  fontFamily="ui-sans-serif, system-ui, sans-serif"
                >
                  Freetown · University Hub
                </text>
              </g>
            </g>
          </svg>

          {/* Interactive Hover / Keyboard Focus / Tap Tooltip */}
          {activeDistrict && tooltipPos && (
            <div
              role="status"
              style={{
                left: `${tooltipPos.leftPct}%`,
                top: `${tooltipPos.topPct}%`,
              }}
              className="pointer-events-none absolute z-20 -translate-x-1/2 -translate-y-full pb-2 w-52 max-w-[85%]"
            >
              <div className="rounded-md border border-teal-400/40 bg-[#001d34]/95 px-3 py-2 text-left">
                <p className="text-xs font-bold text-white leading-snug">
                  {activeDistrict.name}
                </p>
                <p className="text-[11px] font-medium text-teal-300 mt-0.5">
                  {formatProvinceLabel(activeDistrict.province)}
                </p>

                {activeDistrict.pcode === FREETOWN_HUB.districtPcode && (
                  <p className="text-[11px] text-slate-200 mt-1">
                    {isAuthenticatedView && freetownStats
                      ? `${freetownStats.activePlacementCount} verified placement(s) · ${freetownStats.organizationCount} partner(s)`
                      : 'Limkokwing University · University Hub'}
                  </p>
                )}

                {activeDistrict.pcode !== FREETOWN_HUB.districtPcode &&
                  isAuthenticatedView &&
                  activeStats &&
                  (activeStats.activePlacementCount > 0 || activeStats.organizationCount > 0) && (
                    <p className="text-[11px] text-slate-200 mt-1">
                      {activeStats.activePlacementCount} verified placement(s)
                    </p>
                  )}
              </div>
            </div>
          )}
        </div>

        {/* Clean Captions Directly Below the Map */}
        <div className="mt-1 pt-2.5 border-t border-white/10 text-center sm:text-left flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
          <div>
            <p className="text-xs font-bold tracking-wide text-teal-300">
              16 Districts · One Connected Internship Network
            </p>
            <p className="text-[11px] text-slate-300/85 mt-0.5">
              Connecting students to opportunities across Sierra Leone.
            </p>
          </div>
          <span className="text-[10px] font-mono uppercase tracking-widest text-teal-200/70 shrink-0">
            {activeDistrict ? activeDistrict.name : 'Interactive Map'}
          </span>
        </div>
      </div>
    </div>
  );
};
