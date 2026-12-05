import React, { useMemo } from 'react';

interface ParametricGeometry {
  waveCurves: Array<{ d: string; opacity: number; isGold: boolean; width: number }>;
  hyperbolicLines: Array<{ x1: number; y1: number; x2: number; y2: number; opacity: number }>;
  twistedRibbons: Array<{ d: string; opacity: number; width: number; isGold: boolean }>;
  orbitalLoops: Array<{ d: string; opacity: number; width: number; isGold: boolean }>;
}

function buildParametricGeometry(): ParametricGeometry {
  // 1. Procedural harmonic parametric wave canopy (15 phase-shifted architectural curves)
  const waveCurves: ParametricGeometry['waveCurves'] = [];
  const curveCount = 15;
  for (let i = 0; i < curveCount; i++) {
    const u = i / (curveCount - 1);
    const pts: string[] = [];
    const steps = 42;
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const x = 14 + t * 332;
      const baseSlope = 186 - t * 62 + (u - 0.5) * 44;
      const waveA = Math.sin(t * Math.PI * 2.15 + u * 2.35) * (15 + u * 8);
      const waveB = Math.cos(t * Math.PI * 3.4 - u * 1.9) * 5.2;
      const envelope = Math.sin(t * Math.PI);
      const y = baseSlope + (waveA + waveB) * (0.45 + 0.55 * envelope);
      pts.push(`${s === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`);
    }
    const isGold = i === 0 || i === curveCount - 1 || i === Math.floor(curveCount / 2);
    const centerWeight = 1 - Math.abs(u - 0.5) * 1.45;
    waveCurves.push({
      d: pts.join(' '),
      opacity: isGold ? 0.58 : Number((0.18 + Math.max(0, centerWeight) * 0.34).toFixed(2)),
      isGold,
      width: isGold ? 1.05 : 0.72,
    });
  }

  // 2. Procedural hyperbolic paraboloid ruled mesh (upper-right floating architectural veil)
  const hyperbolicLines: ParametricGeometry['hyperbolicLines'] = [];
  const meshCount = 16;
  for (let i = 0; i <= meshCount; i++) {
    const t = i / meshCount;
    // Skew curved boundary A -> boundary B
    const x1 = 212 + t * 124;
    const y1 = 24 + Math.sin(t * Math.PI) * 18 + t * 34;
    const x2 = 250 + (1 - t) * 102;
    const y2 = 128 - Math.cos(t * Math.PI * 0.9) * 16 + t * 14;
    const fade = 1 - Math.abs(t - 0.5) * 1.1;
    hyperbolicLines.push({
      x1: Number(x1.toFixed(1)),
      y1: Number(y1.toFixed(1)),
      x2: Number(x2.toFixed(1)),
      y2: Number(y2.toFixed(1)),
      opacity: Number((0.14 + fade * 0.28).toFixed(2)),
    });
  }

  // 3. Procedural twisted Mobius-inspired parametric ribbon bands (lower-left focal sculpture)
  const twistedRibbons: ParametricGeometry['twistedRibbons'] = [];
  const ribbonStrands = 9;
  for (let k = 0; k < ribbonStrands; k++) {
    const v = (k / (ribbonStrands - 1)) * 2 - 1; // -1..1 across ribbon width
    const pts: string[] = [];
    const steps = 64;
    for (let s = 0; s <= steps; s++) {
      const a = (s / steps) * Math.PI * 2;
      const twist = Math.cos(a * 1.5);
      const twistSin = Math.sin(a * 1.5);
      const cx = 112;
      const cy = 152;
      const rx = 62 + v * 13 * twist;
      const ry = 36 + v * 11 * twistSin;
      const x = cx + Math.cos(a) * rx + Math.sin(2 * a) * 11;
      const y = cy + Math.sin(a) * ry - Math.cos(2 * a) * 8;
      pts.push(`${s === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`);
    }
    pts.push('Z');
    const isGold = k === 0 || k === ribbonStrands - 1;
    twistedRibbons.push({
      d: pts.join(' '),
      opacity: isGold ? 0.72 : Number((0.2 + (1 - Math.abs(v)) * 0.28).toFixed(2)),
      width: isGold ? 1.15 : 0.75,
      isGold,
    });
  }

  // 4. Interconnected flowing geometric loops (center-right golden-ratio orbital sculpture)
  const orbitalLoops: ParametricGeometry['orbitalLoops'] = [];
  const loopConfigs = [
    { cx: 238, cy: 138, rx: 56, ry: 22, rot: -26, isGold: true, opacity: 0.68, width: 1.2 },
    { cx: 238, cy: 138, rx: 46, ry: 28, rot: 18, isGold: false, opacity: 0.48, width: 0.95 },
    { cx: 238, cy: 138, rx: 34, ry: 15, rot: -52, isGold: true, opacity: 0.52, width: 0.85 },
    { cx: 238, cy: 138, rx: 64, ry: 17, rot: 8, isGold: false, opacity: 0.3, width: 0.7 },
  ];

  for (const cfg of loopConfigs) {
    const rad = (cfg.rot * Math.PI) / 180;
    const cosR = Math.cos(rad);
    const sinR = Math.sin(rad);
    const pts: string[] = [];
    const steps = 56;
    for (let s = 0; s <= steps; s++) {
      const a = (s / steps) * Math.PI * 2;
      const lx = Math.cos(a) * cfg.rx;
      const ly = Math.sin(a) * cfg.ry;
      const x = cfg.cx + lx * cosR - ly * sinR;
      const y = cfg.cy + lx * sinR + ly * cosR;
      pts.push(`${s === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`);
    }
    pts.push('Z');
    orbitalLoops.push({
      d: pts.join(' '),
      opacity: cfg.opacity,
      width: cfg.width,
      isGold: cfg.isGold,
    });
  }

  return { waveCurves, hyperbolicLines, twistedRibbons, orbitalLoops };
}

export function ParametricLoginArt() {
  const geo = useMemo(() => buildParametricGeometry(), []);

  return (
    <div
      aria-hidden="true"
      className="param-art-stage relative mt-7 flex-1 min-h-[230px] sm:min-h-[260px] w-full overflow-hidden pointer-events-none select-none"
    >
      {/* Soft ambient architectural glow field */}
      <div className="param-art-ambient" />

      {/* Layer 1: Background Parametric Harmonic Wireframe Wave Canopy */}
      <div className="param-layer param-float-wire absolute inset-0">
        <svg
          viewBox="0 0 360 250"
          fill="none"
          preserveAspectRatio="xMidYMid meet"
          className="w-full h-full"
        >
          <defs>
            <linearGradient id="param-emerald-wire" x1="14" y1="210" x2="346" y2="95" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="var(--art-emerald-deep)" stopOpacity="0.2" />
              <stop offset="48%" stopColor="var(--art-emerald)" stopOpacity="0.95" />
              <stop offset="100%" stopColor="var(--art-emerald-bright)" stopOpacity="0.25" />
            </linearGradient>
            <linearGradient id="param-gold-wire" x1="20" y1="190" x2="340" y2="100" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="var(--art-gold-deep)" stopOpacity="0.25" />
              <stop offset="50%" stopColor="var(--art-gold-light)" stopOpacity="0.95" />
              <stop offset="100%" stopColor="var(--art-gold)" stopOpacity="0.2" />
            </linearGradient>
          </defs>
          {geo.waveCurves.map((c, idx) => (
            <path
              key={idx}
              d={c.d}
              stroke={c.isGold ? 'url(#param-gold-wire)' : 'url(#param-emerald-wire)'}
              strokeWidth={c.width}
              strokeOpacity={c.opacity}
              strokeLinecap="round"
            />
          ))}
        </svg>
      </div>

      {/* Layer 2: Upper-Right Mathematical Hyperbolic Ruled Mesh Surface */}
      <div className="param-layer param-float-mesh absolute inset-0">
        <svg
          viewBox="0 0 360 250"
          fill="none"
          preserveAspectRatio="xMidYMid meet"
          className="w-full h-full"
        >
          <defs>
            <linearGradient id="param-mesh-grad" x1="212" y1="24" x2="346" y2="136" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="var(--art-gold-light)" stopOpacity="0.85" />
              <stop offset="55%" stopColor="var(--art-emerald)" stopOpacity="0.7" />
              <stop offset="100%" stopColor="var(--art-emerald-deep)" stopOpacity="0.18" />
            </linearGradient>
          </defs>
          {geo.hyperbolicLines.map((ln, idx) => (
            <line
              key={idx}
              x1={ln.x1}
              y1={ln.y1}
              x2={ln.x2}
              y2={ln.y2}
              stroke="url(#param-mesh-grad)"
              strokeWidth={idx === 0 || idx === geo.hyperbolicLines.length - 1 ? 1.05 : 0.65}
              strokeOpacity={ln.opacity}
            />
          ))}
        </svg>
      </div>

      {/* Layer 3: Lower-Left Sculptural Twisted Parametric Ribbon Loop */}
      <div className="param-layer param-float-ribbon absolute inset-0">
        <svg
          viewBox="0 0 360 250"
          fill="none"
          preserveAspectRatio="xMidYMid meet"
          className="w-full h-full"
        >
          <defs>
            <linearGradient id="param-ribbon-fill" x1="42" y1="108" x2="186" y2="196" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="var(--art-emerald-bright)" stopOpacity="0.22" />
              <stop offset="50%" stopColor="var(--art-emerald)" stopOpacity="0.1" />
              <stop offset="100%" stopColor="var(--art-gold)" stopOpacity="0.14" />
            </linearGradient>
            <linearGradient id="param-ribbon-gold" x1="48" y1="104" x2="180" y2="198" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="var(--art-gold-light)" />
              <stop offset="50%" stopColor="var(--art-gold)" />
              <stop offset="100%" stopColor="var(--art-gold-deep)" />
            </linearGradient>
          </defs>
          {/* Soft translucent emerald volume underneath the wireframe ribbon */}
          <path
            d={geo.twistedRibbons[Math.floor(geo.twistedRibbons.length / 2)]?.d}
            fill="url(#param-ribbon-fill)"
          />
          {geo.twistedRibbons.map((r, idx) => (
            <path
              key={idx}
              d={r.d}
              stroke={r.isGold ? 'url(#param-ribbon-gold)' : 'var(--art-emerald)'}
              strokeWidth={r.width}
              strokeOpacity={r.opacity}
            />
          ))}
        </svg>
      </div>

      {/* Layer 4: Center-Right Interconnected Flowing Metallic Loops */}
      <div className="param-layer param-float-loops absolute inset-0">
        <svg
          viewBox="0 0 360 250"
          fill="none"
          preserveAspectRatio="xMidYMid meet"
          className="w-full h-full"
        >
          <defs>
            <linearGradient id="param-loop-gold" x1="176" y1="108" x2="300" y2="168" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="var(--art-gold-light)" />
              <stop offset="48%" stopColor="var(--art-gold)" />
              <stop offset="100%" stopColor="var(--art-gold-deep)" />
            </linearGradient>
            <linearGradient id="param-loop-emerald" x1="184" y1="106" x2="296" y2="170" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="var(--art-emerald-bright)" />
              <stop offset="100%" stopColor="var(--art-emerald-deep)" />
            </linearGradient>
          </defs>
          {geo.orbitalLoops.map((lp, idx) => (
            <path
              key={idx}
              d={lp.d}
              stroke={lp.isGold ? 'url(#param-loop-gold)' : 'url(#param-loop-emerald)'}
              strokeWidth={lp.width}
              strokeOpacity={lp.opacity}
            />
          ))}
          {/* Metallic nodal anchor beads on loop intersections */}
          <circle cx="288" cy="115" r="2.4" fill="var(--art-gold-light)" opacity="0.88" />
          <circle cx="192" cy="158" r="2" fill="var(--art-emerald-bright)" opacity="0.75" />
        </svg>
      </div>

      {/* Layer 5: Floating Translucent Glass Spheres (Independent Depth Orbits) */}
      <div className="param-layer param-orb-1 absolute inset-0">
        <svg viewBox="0 0 360 250" fill="none" preserveAspectRatio="xMidYMid meet" className="w-full h-full">
          <defs>
            <radialGradient id="param-glass-emerald" cx="35%" cy="30%" r="68%">
              <stop offset="0%" stopColor="var(--art-glass-hi)" stopOpacity="0.92" />
              <stop offset="32%" stopColor="var(--art-emerald-bright)" stopOpacity="0.42" />
              <stop offset="76%" stopColor="var(--art-emerald-deep)" stopOpacity="0.28" />
              <stop offset="100%" stopColor="var(--art-gold-light)" stopOpacity="0.5" />
            </radialGradient>
            <radialGradient id="param-orb-shadow" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="var(--art-shadow)" stopOpacity="0.28" />
              <stop offset="100%" stopColor="var(--art-shadow)" stopOpacity="0" />
            </radialGradient>
          </defs>
          <ellipse cx="170" cy="120" rx="22" ry="7" fill="url(#param-orb-shadow)" />
          <circle
            cx="168"
            cy="92"
            r="22"
            fill="url(#param-glass-emerald)"
            stroke="var(--art-glass-rim)"
            strokeWidth="0.9"
          />
          {/* Specular crescent reflection */}
          <path
            d="M155 83C158 76 165 73 172 74"
            stroke="var(--art-glass-hi)"
            strokeWidth="1.6"
            strokeLinecap="round"
            opacity="0.75"
          />
        </svg>
      </div>

      <div className="param-layer param-orb-2 absolute inset-0">
        <svg viewBox="0 0 360 250" fill="none" preserveAspectRatio="xMidYMid meet" className="w-full h-full">
          <defs>
            <radialGradient id="param-glass-gold" cx="34%" cy="28%" r="68%">
              <stop offset="0%" stopColor="var(--art-glass-hi)" stopOpacity="0.95" />
              <stop offset="38%" stopColor="var(--art-gold-light)" stopOpacity="0.52" />
              <stop offset="80%" stopColor="var(--art-gold-deep)" stopOpacity="0.34" />
              <stop offset="100%" stopColor="var(--art-gold-light)" stopOpacity="0.62" />
            </radialGradient>
          </defs>
          <circle
            cx="284"
            cy="182"
            r="13.5"
            fill="url(#param-glass-gold)"
            stroke="var(--art-gold-light)"
            strokeWidth="0.85"
            strokeOpacity="0.65"
          />
          <circle cx="279.5" cy="177.2" r="3" fill="var(--art-glass-hi)" opacity="0.78" />
        </svg>
      </div>

      <div className="param-layer param-orb-3 absolute inset-0">
        <svg viewBox="0 0 360 250" fill="none" preserveAspectRatio="xMidYMid meet" className="w-full h-full">
          <defs>
            <radialGradient id="param-glass-emerald-sm" cx="34%" cy="28%" r="68%">
              <stop offset="0%" stopColor="var(--art-glass-hi)" stopOpacity="0.92" />
              <stop offset="35%" stopColor="var(--art-emerald-bright)" stopOpacity="0.46" />
              <stop offset="80%" stopColor="var(--art-emerald-deep)" stopOpacity="0.3" />
              <stop offset="100%" stopColor="var(--art-gold-light)" stopOpacity="0.52" />
            </radialGradient>
          </defs>
          <circle
            cx="62"
            cy="68"
            r="7.5"
            fill="url(#param-glass-emerald-sm)"
            stroke="var(--art-glass-rim)"
            strokeWidth="0.75"
          />
          <circle cx="59.6" cy="65.5" r="1.8" fill="var(--art-glass-hi)" opacity="0.82" />
        </svg>
      </div>

      {/* Layer 6: Floating Chamfered Geometric Crystal Fragments */}
      <div className="param-layer param-shard-1 absolute inset-0">
        <svg viewBox="0 0 360 250" fill="none" preserveAspectRatio="xMidYMid meet" className="w-full h-full">
          <defs>
            <linearGradient id="param-prism-emerald" x1="88" y1="36" x2="122" y2="74" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="var(--art-emerald-bright)" stopOpacity="0.42" />
              <stop offset="100%" stopColor="var(--art-emerald-deep)" stopOpacity="0.12" />
            </linearGradient>
          </defs>
          <polygon
            points="104,36 122,52 110,72 90,56"
            fill="url(#param-prism-emerald)"
            stroke="var(--art-emerald-bright)"
            strokeWidth="0.9"
            strokeOpacity="0.58"
          />
          <line
            x1="104"
            y1="36"
            x2="110"
            y2="72"
            stroke="var(--art-glass-hi)"
            strokeWidth="0.65"
            strokeOpacity="0.48"
          />
        </svg>
      </div>

      <div className="param-layer param-shard-2 absolute inset-0">
        <svg viewBox="0 0 360 250" fill="none" preserveAspectRatio="xMidYMid meet" className="w-full h-full">
          <defs>
            <linearGradient id="param-prism-gold" x1="214" y1="184" x2="246" y2="216" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="var(--art-gold-light)" stopOpacity="0.45" />
              <stop offset="100%" stopColor="var(--art-gold-deep)" stopOpacity="0.14" />
            </linearGradient>
          </defs>
          <polygon
            points="228,186 246,198 234,218 216,204"
            fill="url(#param-prism-gold)"
            stroke="var(--art-gold-light)"
            strokeWidth="0.9"
            strokeOpacity="0.62"
          />
          <line
            x1="228"
            y1="186"
            x2="234"
            y2="218"
            stroke="var(--art-glass-hi)"
            strokeWidth="0.6"
            strokeOpacity="0.45"
          />
        </svg>
      </div>
    </div>
  );
}
