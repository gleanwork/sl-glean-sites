import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { cn } from '@/lib/utils/cn';

// ─── Geometry (100×100 viewBox, measured from original logo) ──────────

const CX = 50;
const CY = 44;

const RING_OUTER_R = 22;
const RING_INNER_R = 13;
const RING_MID_R = (RING_OUTER_R + RING_INNER_R) / 2;
const RING_STROKE = RING_OUTER_R - RING_INNER_R;

const GAP_END = 52;

const DOT_R = 8;

const STEM_ANGLE = 318;
const STEM_HALF_LEN = 4;
const STEM_HALF_WID = 4.5;

const TAIL_OUTER_R = 33;
const TAIL_INNER_R = 24;
const TAIL_START = GAP_END;
const TAIL_END = 140;

// ─── SVG path builders ───────────────────────────────────────────────

function toRad(deg: number) { return (deg * Math.PI) / 180; }

function polar(cx: number, cy: number, r: number, deg: number): [number, number] {
  const rad = toRad(deg);
  return [+(cx + r * Math.cos(rad)).toFixed(2), +(cy + r * Math.sin(rad)).toFixed(2)];
}

function thickArc(
  cx: number, cy: number, outerR: number, innerR: number,
  startDeg: number, endDeg: number,
): string {
  const span = ((endDeg - startDeg) % 360 + 360) % 360;
  const lg = span > 180 ? 1 : 0;
  const [osx, osy] = polar(cx, cy, outerR, startDeg);
  const [oex, oey] = polar(cx, cy, outerR, endDeg);
  const [iex, iey] = polar(cx, cy, innerR, endDeg);
  const [isx, isy] = polar(cx, cy, innerR, startDeg);
  return `M${osx} ${osy} A${outerR} ${outerR} 0 ${lg} 1 ${oex} ${oey} L${iex} ${iey} A${innerR} ${innerR} 0 ${lg} 0 ${isx} ${isy} Z`;
}

function rotatedRect(
  cx: number, cy: number, halfLen: number, halfWid: number, angleDeg: number,
): string {
  const rad = toRad(angleDeg);
  const dx = Math.cos(rad), dy = Math.sin(rad);
  const px = -dy, py = dx;
  const pt = (l: number, w: number): string => {
    const x = +(cx + l * dx + w * px).toFixed(2);
    const y = +(cy + l * dy + w * py).toFixed(2);
    return `${x} ${y}`;
  };
  return `M${pt(-halfLen, -halfWid)} L${pt(halfLen, -halfWid)} L${pt(halfLen, halfWid)} L${pt(-halfLen, halfWid)} Z`;
}

// ─── Precomputed ─────────────────────────────────────────────────────

const [stemCx, stemCy] = polar(CX, CY, RING_OUTER_R + STEM_HALF_LEN, STEM_ANGLE);
const STEM_PATH = rotatedRect(stemCx, stemCy, STEM_HALF_LEN, STEM_HALF_WID, STEM_ANGLE);
const TAIL_PATH = thickArc(CX, CY, TAIL_OUTER_R, TAIL_INNER_R, TAIL_START, TAIL_END);
const FILL = 'var(--color-accent)';
const ORIGIN = `${CX}px ${CY}px`;

// ─── Component ───────────────────────────────────────────────────────

interface GleanLoaderProps {
  size?: number;
  label?: string;
  className?: string;
}

export default function GleanLoader({ size = 48, label, className }: GleanLoaderProps) {
  const reduced = usePrefersReducedMotion();

  const logo = (
    <svg width={size} height={size} viewBox="0 0 100 100">
      {/* Ring — the ONLY animated element; everything else is solid */}
      <circle
        className={reduced ? undefined : 'glean-ring'}
        cx={CX} cy={CY} r={RING_MID_R}
        fill="none" stroke={FILL}
        strokeWidth={RING_STROKE}
        pathLength={100}
        style={{ transformOrigin: ORIGIN }}
      />
      {/* Stem — solid, static */}
      <path d={STEM_PATH} fill={FILL} />
      {/* Tail — solid, static */}
      <path d={TAIL_PATH} fill={FILL} />
      {/* Dot — solid, static */}
      <circle cx={CX} cy={CY} r={DOT_R} fill={FILL} />
    </svg>
  );

  if (reduced) {
    return (
      <div className={cn('flex flex-col items-center justify-center gap-2', className)}>
        {logo}
        {label && <span className="text-xs text-muted">{label}</span>}
      </div>
    );
  }

  return (
    <motion.div
      className={cn('flex flex-col items-center justify-center gap-2', className)}
      initial={{ opacity: 0, scale: 0.92 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.95 }}
      transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
    >
      {logo}
      {label && (
        <motion.span
          className="text-xs text-muted"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.2, duration: 0.3 }}
        >
          {label}
        </motion.span>
      )}
    </motion.div>
  );
}

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReduced(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setReduced(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  return reduced;
}
