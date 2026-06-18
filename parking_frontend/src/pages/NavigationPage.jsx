import { useState, useEffect, useLayoutEffect, useRef, useCallback } from "react";
import { Map as MapIcon, Navigation, RotateCcw, CheckCircle, ArrowRight, Star } from "lucide-react";
import useStore from "../store/useStore";
import { getSlots } from "../api/slots";

/* ─────────────────────────────────────────────────────────────────────────────
   CANVAS DIMENSIONS  (fixed; slot content scales to fit any video)
───────────────────────────────────────────────────────────────────────────── */
const CW = 920;
const CH = 500;
const MAIN_AISLE_W = 64;   // vertical road strip on the left (entry side)
const PAD_X = 18;
const PAD_Y = 32;

/* Uniform slot display size — every slot looks identical regardless of video */
const SLOT_W = 50;
const SLOT_H = 26;

/* Right-side vertical road — connects beside slot-20 area down to slot-21 column */
const RIGHT_AISLE_X = 858;   // centre-X of the right vertical road
const RIGHT_AISLE_W = 48;    // width of the right vertical road
const RIGHT_SLOT_THRESH = 800; // slots with cx > this use the right aisle

/* ─────────────────────────────────────────────────────────────────────────────
   buildLayout
   ──────────────────────────────────────────────────────────────────────────
   Reads REAL video-pixel coordinates (x1,y1..x4,y4) from the API response,
   scales them to canvas space, clusters slots into rows, then infers:
     • laneMap  – canvas-Y of the driving lane for each row
     • roads    – drawable road rect descriptors (main aisle + h-lanes)
     • aisleX   – centre-X of the main vertical aisle

   Fully adaptive: changing the admin video automatically re-renders the map
   with the correct slot geometry and road positions.
───────────────────────────────────────────────────────────────────────────── */
function buildLayout(slots) {
  if (!slots.length)
    return { items: [], rows: [], roads: [], laneMap: {}, aisleX: MAIN_AISLE_W / 2, entryY: CH / 2, rightAisleX: RIGHT_AISLE_X };

  /* 1 ── centroid + real Y-extents of each slot polygon (all 4 corners) */
  const raw = slots.map(s => ({
    ...s,
    vcx:  (s.x1 + s.x2 + s.x3 + s.x4) / 4,
    vcy:  (s.y1 + s.y2 + s.y3 + s.y4) / 4,
    vMinY: Math.min(s.y1, s.y2, s.y3, s.y4),
    vMaxY: Math.max(s.y1, s.y2, s.y3, s.y4),
  }));

  /* 2 ── bounding box of centroids → drives scaling */
  const vLeft  = Math.min(...raw.map(s => s.vcx));
  const vRight = Math.max(...raw.map(s => s.vcx));
  const vTop   = Math.min(...raw.map(s => s.vcy));
  const vBot   = Math.max(...raw.map(s => s.vcy));

  /* 3 ── map centroid video-coords → canvas coords using UNIFORM scale
          so the canvas layout has the same proportions as the real video.
          Both X and Y use the same scale (min of fit-X, fit-Y), then
          the shorter axis is centred in its available space.              */
  const OX = MAIN_AISLE_W + PAD_X;           // left edge of slot region
  const RW = CW - OX - PAD_X;                // width  of slot region
  const RH = CH - PAD_Y * 2;                 // height of slot region
  const scX = RW / (vRight - vLeft || 1);
  const scY = RH / (vBot   - vTop  || 1);
  /* Uniform scale = smaller of the two → whichever axis fills first */
  const sc  = Math.min(scX, scY);
  /* Centre the shorter axis in its region */
  const xOff = (RW - (vRight - vLeft) * sc) / 2;
  const yOff = (RH - (vBot   - vTop)  * sc) / 2;
  const toCx = v => OX    + xOff + (v - vLeft) * sc;
  const toCy = v => PAD_Y + yOff + (v - vTop)  * sc;

  /* 4 ── preliminary scaled centroids */
  const prelim = raw.map(s => ({ ...s, cx: toCx(s.vcx), cy: toCy(s.vcy) }));

  /* 5 ── adaptive row threshold via gap-statistics
          Sort cy values; typical intra-row spread << inter-row gap.
          Threshold = max(3 × median_adjacent_gap, 28).                   */
  const cySorted = [...prelim].sort((a, b) => a.cy - b.cy);
  const adjGaps  = cySorted.slice(1).map((s, i) => s.cy - cySorted[i].cy);
  const gSort    = [...adjGaps].sort((a, b) => a - b);
  const medGap   = gSort[Math.floor(gSort.length / 2)] || 10;
  const ROW_THRESH = Math.max(medGap * 3, 28);

  /* 6 ── cluster into horizontal rows */
  const rowGroups = [];
  let cur = [cySorted[0]];
  for (let i = 1; i < cySorted.length; i++) {
    if (cySorted[i].cy - cySorted[i - 1].cy > ROW_THRESH) { rowGroups.push(cur); cur = [cySorted[i]]; }
    else cur.push(cySorted[i]);
  }
  rowGroups.push(cur);

  /* 7 ── Distribute row centre-Y positions EVENLY across the canvas so all
          rows have equal visual spacing regardless of video perspective.
          X positions stay video-proportional (already scaled by toCx).
          sort each row left-to-right by cx.
          render every slot as a UNIFORM SLOT_W × SLOT_H rectangle.       */
  const nRows  = rowGroups.length;
  const ROW_MARGIN = 20;   // padding inside PAD_Y for row centres
  const rowCyList = rowGroups.map((_, ri) =>
    nRows === 1
      ? PAD_Y + RH / 2
      : PAD_Y + ROW_MARGIN + ri * (RH - 2 * ROW_MARGIN) / (nRows - 1)
  );

  const itemMap = {};
  rowGroups.forEach((group, ri) => {
    group.sort((a, b) => a.cx - b.cx);
    const evenCy = rowCyList[ri];   // evenly distributed row centre
    group.forEach(s => {
      itemMap[s.id] = {
        ...s,
        cx: s.cx, cy: evenCy,
        x: s.cx - SLOT_W / 2, y: evenCy - SLOT_H / 2,
        w: SLOT_W, h: SLOT_H,
        row: ri,
      };
    });
  });
  /* Preserve original slot order (slot_number) */
  const items = slots.map(s => itemMap[s.id]).filter(Boolean);

  /* 7b ── Clamp all slots inside visible canvas bounds FIRST.
           Must clamp before gap enforcement so gaps are measured after clamping. */
  items.forEach(it => {
    const minX = MAIN_AISLE_W + 2;
    const maxX = CW - SLOT_W - 2;
    it.x  = Math.max(minX, Math.min(it.x, maxX));
    it.cx = it.x + SLOT_W / 2;
  });

  /* 7c ── Enforce minimum horizontal gap AFTER clamping so overlaps caused
           by clamping are fixed. Forward pass only (left → right).          */
  {
    const MIN_SLOT_GAP = 8;
    rowGroups.forEach(group => {
      const sorted = [...group]
        .map(s => itemMap[s.id])
        .filter(Boolean)
        .sort((a, b) => a.cx - b.cx);
      for (let i = 1; i < sorted.length; i++) {
        const prev = sorted[i - 1];
        const curr = sorted[i];
        const minCx = prev.cx + SLOT_W + MIN_SLOT_GAP;
        if (curr.cx < minCx) {
          curr.cx = minCx;
          curr.x  = minCx - SLOT_W / 2;
        }
      }
    });
  }

  /* 8 ── IDENTIFY MAIN ROWS vs isolated/column slots.
          Videos like video1 have a right vertical column of SINGLE slots.
          When sorted by Y these singletons fragment the Y-axis and hide the
          real large road gap between main horizontal rows.
          Strategy: treat rows with ≥ MIN_MAIN_ROW slots as "main" rows;
          use only those for road-gap detection.                             */
  const MIN_MAIN_ROW = Math.max(2, Math.ceil(slots.length * 0.08));
  const mainRowIdxs  = rowGroups.reduce((acc, grp, i) => {
    if (grp.length >= MIN_MAIN_ROW) acc.push(i);
    return acc;
  }, []);
  /* Fallback: video3-style (all rows tiny) – use every row */
  const effIdxs = mainRowIdxs.length >= 1 ? mainRowIdxs
                : rowGroups.map((_, i) => i);

  /* 9 ── detect driving lanes between every pair of consecutive MAIN rows.
          Uses canvas-space gap so even tight rows (small video gap) get a road.
          Every pair of adjacent main rows ALWAYS gets a lane so laneMap can
          route each row to its OWN adjacent road.                            */
  const MIN_LANE   = 22;   // minimum canvas-px height for road strip
  const lanesBetween = [];

  for (let mi = 0; mi < effIdxs.length - 1; mi++) {
    const ri  = effIdxs[mi];
    const rj  = effIdxs[mi + 1];

    const rowItems  = items.filter(it => it.row === ri);
    const nextItems = items.filter(it => it.row === rj);
    if (!rowItems.length || !nextItems.length) continue;

    const canvasBot = Math.max(...rowItems .map(it => it.y + it.h));
    const canvasTop = Math.min(...nextItems.map(it => it.y));
    const canvasGap = canvasTop - canvasBot;

    /* Always create a lane between adjacent main rows — even if the gap is
       very small in video coords.  The car needs this road to reach the row
       without passing through slots in the adjacent row.                   */
    const MAX_LANE_H = 62;
    const gapCenter  = canvasBot + Math.max(canvasGap, 0) / 2;
    const laneH      = Math.min(Math.max(canvasGap, MIN_LANE), MAX_LANE_H);
    const laneTop    = gapCenter - laneH / 2;
    lanesBetween.push({
      ri, rj,
      laneTop,
      laneH,
      laneY: gapCenter,
      videoGap: canvasGap, // use canvas gap for widestLane selection
    });
  }

  /* 10 ── fallback: synthesise lane above all slots if none detected */
  if (lanesBetween.length === 0) {
    const minY    = Math.min(...items.map(it => it.y));
    const MAX_LANE_H = 62;
    const laneH   = Math.min(Math.max(minY - 6, MIN_LANE), MAX_LANE_H);
    const laneTop = Math.max(4, minY - laneH - 4);
    lanesBetween.push({ ri: -1, rj: 0, laneTop, laneH,
                        laneY: laneTop + laneH / 2, videoGap: 999 });
  }

  /* 11 ── entry Y = TOPMOST lane (smallest laneY = nearest top of canvas)
           User wants the entrance to start from the upper road only.        */
  const topmostLane = lanesBetween.reduce(
    (best, l) => (!best || l.laneY < best.laneY) ? l : best, null
  );
  const entryY = topmostLane ? topmostLane.laneY : CH / 2;

  /* 12 ── assign EVERY row (main + isolated) to nearest lane by canvas Y.
           "Nearest" = smallest |laneY - rowCentreY|.                       */
  const laneMap = {};
  rowGroups.forEach((_, ri) => {
    const rowItems = items.filter(it => it.row === ri);
    if (!rowItems.length) { laneMap[ri] = entryY; return; }
    const rowCy = rowItems.reduce((s, it) => s + it.cy, 0) / rowItems.length;
    const best  = lanesBetween.reduce((b, l) =>
      Math.abs(l.laneY - rowCy) < Math.abs(b.laneY - rowCy) ? l : b
    , lanesBetween[0]);
    laneMap[ri] = best ? best.laneY : entryY;
  });

  /* 13 ── roads array is empty — no road rectangles drawn on canvas.
           laneMap is still used internally for routing. */
  const roads = [];

  return { items, rows: rowGroups, roads, laneMap, aisleX: MAIN_AISLE_W / 2, rightAisleX: RIGHT_AISLE_X, entryY };
}

/* ─────────────────────────────────────────────────────────────────────────────
   computeRoute  – guaranteed road-only path, never enters another slot body.

   ALL segments stay on road rectangles or the driveway corridor:
   ① (0, entryY)              – entry gate on left edge
   ② (aisleX, entryY)         – centre of main vertical aisle
/* ─────────────────────────────────────────────────────────────────────────────
   computeRoute – always from LEFT entry gate, laneMap for EVERY slot.
   Steps: gate → left aisle → DOWN to this row's road → ALONG road → slot.
   Works automatically for all videos without any per-video special cases.
───────────────────────────────────────────────────────────────────────────── */
function computeRoute(target, layoutData) {
  if (!target || !layoutData) return [];
  const { laneMap, aisleX, entryY: layoutEntryY, items } = layoutData;
  const entryY = layoutEntryY ?? CH / 2;

  const laneY = laneMap[target.row] ?? target.cy;
  const slotEdge = laneY <= target.cy
    ? target.y               // road above → enter from top face
    : target.y + target.h;  // road below → enter from bottom face

  const allItems = items || [];

  // ── Blocker check A: horizontal segment (aisleX → target.cx at laneY) ──────
  const hBlockers = allItems.filter(it =>
    it.id !== target.id &&
    it.x + it.w > aisleX &&    // right of aisle
    it.x < target.cx &&         // left of (or at) target column
    it.y     <= laneY &&
    laneY    <= it.y + it.h     // horizontal path crosses this slot's Y band
  );

  // ── Blocker check B: vertical segment (target.cx, laneY → slotEdge) ────────
  const vMin = Math.min(laneY, slotEdge);
  const vMax = Math.max(laneY, slotEdge);
  const vBlockers = allItems.filter(it =>
    it.id !== target.id &&
    it.x     < target.cx + 1 && // same x column (cx within ±1)
    it.x + it.w > target.cx - 1 &&
    it.y     <= vMax &&
    it.y + it.h >= vMin          // vertical path crosses this slot's Y band
  );

  const allBlockers = [...new Map([...hBlockers, ...vBlockers].map(b => [b.id, b])).values()];

  if (allBlockers.length > 0) {
    // Stop just left of the leftmost blocker edge, detour vertically, then approach horizontally
    const stopX = Math.min(...allBlockers.map(b => b.x)) - 6;
    return [
      { x: 0,         y: entryY    },  // ① left entry gate
      { x: aisleX,    y: entryY    },  // ② enter left aisle
      { x: aisleX,    y: laneY     },  // ③ down aisle to row lane
      { x: stopX,     y: laneY     },  // ④ along lane, stop before blocker column
      { x: stopX,     y: target.cy },  // ⑤ bypass blockers vertically on clear X
      { x: target.cx, y: target.cy },  // ⑥ approach target slot horizontally
      { x: target.cx, y: slotEdge  },  // ⑦ enter slot
    ];
  }

  return [
    { x: 0,         y: entryY   },  // ① left entry gate
    { x: aisleX,    y: entryY   },  // ② enter left aisle
    { x: aisleX,    y: laneY    },  // ③ down aisle to this row's road
    { x: target.cx, y: laneY    },  // ④ along road to target column
    { x: target.cx, y: slotEdge },  // ⑤ into target slot
  ];
}

function pathLength(pts) {
  let d = 0;
  for (let i = 1; i < pts.length; i++) {
    d += Math.hypot(pts[i].x - pts[i-1].x, pts[i].y - pts[i-1].y);
  }
  return d;
}

function pointAt(pts, dist) {
  let d = 0;
  for (let i = 1; i < pts.length; i++) {
    const seg = Math.hypot(pts[i].x - pts[i-1].x, pts[i].y - pts[i-1].y);
    if (d + seg >= dist) {
      const t = (dist - d) / seg;
      return { x: pts[i-1].x + (pts[i].x - pts[i-1].x) * t, y: pts[i-1].y + (pts[i].y - pts[i-1].y) * t };
    }
    d += seg;
  }
  return pts[pts.length - 1];
}

/* Returns a clipped copy of pts ending at `dist` pixels along the path */
function getPartialRoute(pts, dist) {
  if (!pts || pts.length < 2) return pts || [];
  const result = [{ ...pts[0] }];
  let rem = dist;
  for (let i = 1; i < pts.length; i++) {
    const seg = Math.hypot(pts[i].x - pts[i-1].x, pts[i].y - pts[i-1].y);
    if (rem <= seg) {
      result.push({
        x: pts[i-1].x + (pts[i].x - pts[i-1].x) * rem / seg,
        y: pts[i-1].y + (pts[i].y - pts[i-1].y) * rem / seg,
      });
      break;
    }
    result.push({ ...pts[i] });
    rem -= seg;
    if (rem <= 0) break;
  }
  return result;
}

/* ─────────────────────────────────────────────────────────────────────────────
   ParkingMap canvas component
───────────────────────────────────────────────────────────────────────────── */
function ParkingMap({ layoutData, selected, confirmed, navigating, onSelect }) {
  const canvasRef = useRef();
  const animRef   = useRef();
  const progRef   = useRef(0);

  /* ── Live refs so the animation loop always reads fresh data without
     restarting on every render.  The loop is created ONCE on mount.     */
  const itemsRef      = useRef([]);
  const roadsRef      = useRef([]);
  const selectedRef   = useRef(null);
  const confirmedRef  = useRef(null);
  const navigatingRef = useRef(false);
  const laneMapRef    = useRef({});
  const badeXRef      = useRef(MAIN_AISLE_W / 2);
  const badeYRef      = useRef(CH / 2);
  const onSelectRef   = useRef(onSelect);
  const navStartTimeRef  = useRef(0);    // timestamp when navigating turned on
  const prevNavRef       = useRef(false); // previous navigating value
  const confirmTimeRef   = useRef(0);    // timestamp when slot was confirmed
  const prevConfirmedRef = useRef(null); // detect confirmation edge

  /* Update refs on every render so the loop always sees current props */
  const { items = [], roads = [], laneMap: layoutLaneMap = {},
          aisleX: layoutAisleX = MAIN_AISLE_W / 2,
          entryY: layoutEntryY = CH / 2 } = layoutData ?? {};
  itemsRef.current      = items;
  roadsRef.current      = roads;
  selectedRef.current   = selected;
  confirmedRef.current  = confirmed;
  navigatingRef.current = !!navigating;
  laneMapRef.current    = layoutLaneMap;
  badeXRef.current      = layoutAisleX;
  badeYRef.current      = layoutEntryY;
  onSelectRef.current   = onSelect;

  /* Stable draw loop — no deps, created once, reads live data from refs */
  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');

    /* pull from refs – always fresh */
    const items     = itemsRef.current;
    const roads     = roadsRef.current;
    const selected  = selectedRef.current;
    const confirmed = confirmedRef.current;
    const badeX     = badeXRef.current;
    const badgeY    = badeYRef.current;

    /* ── Compute route inline so it is ALWAYS derived from live refs ──── */
    let route = null;
    if (navigatingRef.current && selected) {
      try {
        route = computeRoute(selected, {
          items:   itemsRef.current,
          laneMap: laneMapRef.current,
          aisleX:  badeXRef.current,
          entryY:  badeYRef.current,
        });
      } catch (_) { route = null; }
    }

    /* Detect nav start → record timestamp + reset car progress */
    if (navigatingRef.current && !prevNavRef.current) {
      navStartTimeRef.current = Date.now();
      progRef.current = 0;
    }
    prevNavRef.current = navigatingRef.current;

    /* Detect confirm edge → record timestamp for burst animation */
    const curConfirmed = confirmedRef.current;
    if (curConfirmed && prevConfirmedRef.current?.id !== curConfirmed.id) {
      confirmTimeRef.current = Date.now();
    }
    prevConfirmedRef.current = curConfirmed;

    ctx.clearRect(0, 0, CW, CH);

    /* 1 ── Background */
    ctx.fillStyle = '#070c18';
    ctx.fillRect(0, 0, CW, CH);

    /* 2 ── Road surfaces — real asphalt feel ── */
    const roadNow = Date.now();
    roads.forEach(r => {
      const isH = r.type === 'h-lane';
      ctx.save();

      /* ── Asphalt base: very dark charcoal ── */
      ctx.fillStyle = '#0c0c14';
      ctx.fillRect(r.x, r.y, r.w, r.h);

      /* ── Asphalt micro-grain: two overlapping subtle radial zones ── */
      const grainG = ctx.createLinearGradient(
        r.x, r.y, isH ? r.x : r.x + r.w, isH ? r.y + r.h : r.y
      );
      grainG.addColorStop(0,   'rgba(255,255,255,0.04)');
      grainG.addColorStop(0.4, 'rgba(255,255,255,0.01)');
      grainG.addColorStop(0.6, 'rgba(255,255,255,0.01)');
      grainG.addColorStop(1,   'rgba(255,255,255,0.04)');
      ctx.fillStyle = grainG;
      ctx.fillRect(r.x, r.y, r.w, r.h);

      /* ── Edge shadow (makes road feel sunken/deep) ── */
      if (isH) {
        const topShad = ctx.createLinearGradient(r.x, r.y, r.x, r.y + Math.min(6, r.h * 0.25));
        topShad.addColorStop(0, 'rgba(0,0,0,0.55)'); topShad.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = topShad; ctx.fillRect(r.x, r.y, r.w, Math.min(6, r.h * 0.25));
        const botShad = ctx.createLinearGradient(r.x, r.y + r.h - Math.min(6, r.h * 0.25), r.x, r.y + r.h);
        botShad.addColorStop(0, 'rgba(0,0,0,0)'); botShad.addColorStop(1, 'rgba(0,0,0,0.55)');
        ctx.fillStyle = botShad; ctx.fillRect(r.x, r.y + r.h - Math.min(6, r.h * 0.25), r.w, Math.min(6, r.h * 0.25));
      } else {
        const lShad = ctx.createLinearGradient(r.x, r.y, r.x + Math.min(6, r.w * 0.25), r.y);
        lShad.addColorStop(0, 'rgba(0,0,0,0.55)'); lShad.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = lShad; ctx.fillRect(r.x, r.y, Math.min(6, r.w * 0.25), r.h);
        const rShad = ctx.createLinearGradient(r.x + r.w - Math.min(6, r.w * 0.25), r.y, r.x + r.w, r.y);
        rShad.addColorStop(0, 'rgba(0,0,0,0)'); rShad.addColorStop(1, 'rgba(0,0,0,0.55)');
        ctx.fillStyle = rShad; ctx.fillRect(r.x + r.w - Math.min(6, r.w * 0.25), r.y, Math.min(6, r.w * 0.25), r.h);
      }

      /* ── Solid white edge lines (road lane boundaries) ── */
      ctx.strokeStyle = 'rgba(230,230,230,0.75)';
      ctx.lineWidth = 1.5; ctx.setLineDash([]);
      if (isH) {
        ctx.beginPath(); ctx.moveTo(r.x, r.y + 1.5);       ctx.lineTo(r.x + r.w, r.y + 1.5);       ctx.stroke();
        ctx.beginPath(); ctx.moveTo(r.x, r.y + r.h - 1.5); ctx.lineTo(r.x + r.w, r.y + r.h - 1.5); ctx.stroke();
      } else {
        ctx.beginPath(); ctx.moveTo(r.x + 1.5,       r.y); ctx.lineTo(r.x + 1.5,       r.y + r.h); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(r.x + r.w - 1.5, r.y); ctx.lineTo(r.x + r.w - 1.5, r.y + r.h); ctx.stroke();
      }

      /* ── Curb tick marks along edges (real road detail) ── */
      ctx.strokeStyle = 'rgba(255,255,255,0.18)';
      ctx.lineWidth = 1;
      if (isH) {
        for (let tx = r.x + 20; tx < r.x + r.w - 10; tx += 32) {
          ctx.beginPath(); ctx.moveTo(tx, r.y + 1); ctx.lineTo(tx, r.y + 5); ctx.stroke();
          ctx.beginPath(); ctx.moveTo(tx, r.y + r.h - 1); ctx.lineTo(tx, r.y + r.h - 5); ctx.stroke();
        }
      } else {
        for (let ty = r.y + 20; ty < r.y + r.h - 10; ty += 32) {
          ctx.beginPath(); ctx.moveTo(r.x + 1, ty); ctx.lineTo(r.x + 5, ty); ctx.stroke();
          ctx.beginPath(); ctx.moveTo(r.x + r.w - 1, ty); ctx.lineTo(r.x + r.w - 5, ty); ctx.stroke();
        }
      }

      /* ── Animated centre dashes (yellow/white, scrolling) ── */
      const dashScroll = -(roadNow / 90) % 28;
      ctx.strokeStyle   = isH ? 'rgba(253,224,71,0.82)' : 'rgba(255,255,255,0.55)';
      ctx.lineWidth     = isH ? 2 : 1.5;
      ctx.setLineDash([14, 14]); ctx.lineDashOffset = dashScroll;
      ctx.beginPath();
      if (isH) { const my = r.y + r.h / 2; ctx.moveTo(r.x + 4, my); ctx.lineTo(r.x + r.w - 4, my); }
      else     { const mx = r.x + r.w / 2; ctx.moveTo(mx, r.y + 4); ctx.lineTo(mx, r.y + r.h - 4); }
      ctx.stroke();
      ctx.setLineDash([]); ctx.lineDashOffset = 0;

      /* ── Faint amber ambient road glow (optional warmth) ── */
      if (isH) {
        const glowG = ctx.createLinearGradient(r.x, r.y, r.x, r.y + r.h);
        glowG.addColorStop(0,   'rgba(253,186,30,0)');
        glowG.addColorStop(0.5, 'rgba(253,186,30,0.028)');
        glowG.addColorStop(1,   'rgba(253,186,30,0)');
        ctx.fillStyle = glowG;
        ctx.fillRect(r.x, r.y, r.w, r.h);
      }

      ctx.restore();
    });

    /* 3 ── Entrance gate */
    ctx.save();
    {
      const t  = (Math.sin(Date.now() / 500) + 1) / 2;
      const bx = badeX, by = badgeY;
      const groundG = ctx.createLinearGradient(0, by+24, MAIN_AISLE_W, by+24);
      groundG.addColorStop(0, 'rgba(0,255,255,0)'); groundG.addColorStop(0.5, `rgba(0,255,255,${0.6+t*0.4})`); groundG.addColorStop(1, 'rgba(0,255,255,0)');
      ctx.fillStyle = groundG; ctx.fillRect(0, by+22, MAIN_AISLE_W, 2);
      ctx.fillStyle = `rgba(6,182,212,${0.04+t*0.08})`; ctx.fillRect(0, 0, MAIN_AISLE_W, CH);
      ctx.strokeStyle = `rgba(34,211,238,${0.15+t*0.35})`; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(bx, by, 34+t*10, 0, Math.PI*2); ctx.stroke();
      const pillarG = ctx.createLinearGradient(0, by-30, 0, by+30);
      pillarG.addColorStop(0, '#0e7490'); pillarG.addColorStop(0.5, `rgba(6,182,212,${0.9+t*0.1})`); pillarG.addColorStop(1, '#0e7490');
      ctx.fillStyle = pillarG; ctx.shadowColor = '#22d3ee'; ctx.shadowBlur = 10+t*8;
      ctx.fillRect(2, by-30, 5, 60); ctx.fillRect(MAIN_AISLE_W-7, by-30, 5, 60); ctx.shadowBlur = 0;
      const archG = ctx.createLinearGradient(2, by-30, MAIN_AISLE_W-2, by-30);
      archG.addColorStop(0, '#0e7490'); archG.addColorStop(0.5, '#22d3ee'); archG.addColorStop(1, '#0e7490');
      ctx.fillStyle = archG; ctx.shadowColor = '#67e8f9'; ctx.shadowBlur = 12+t*8;
      ctx.fillRect(2, by-31, MAIN_AISLE_W-4, 5); ctx.shadowBlur = 0;
      const pill = ctx.createLinearGradient(6, by-17, MAIN_AISLE_W-6, by+17);
      pill.addColorStop(0, '#083344'); pill.addColorStop(0.4, '#0e7490'); pill.addColorStop(0.6, '#0891b2'); pill.addColorStop(1, '#083344');
      ctx.fillStyle = pill; ctx.shadowColor = '#06b6d4'; ctx.shadowBlur = 20+t*16;
      ctx.beginPath(); ctx.roundRect(6, by-17, MAIN_AISLE_W-12, 34, 8); ctx.fill();
      const sheen = ctx.createLinearGradient(6, by-17, 6, by);
      sheen.addColorStop(0, 'rgba(255,255,255,0.22)'); sheen.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = sheen; ctx.shadowBlur = 0;
      ctx.beginPath(); ctx.roundRect(6, by-17, MAIN_AISLE_W-12, 17, [8,8,0,0]); ctx.fill();
      const scanY = by-17+((Date.now()/8)%34);
      ctx.fillStyle = `rgba(103,232,249,${0.18+t*0.12})`; ctx.fillRect(6, scanY, MAIN_AISLE_W-12, 2);
      ctx.fillStyle = '#fff'; ctx.font = 'bold 13px Inter,sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.shadowColor = '#a5f3fc'; ctx.shadowBlur = 8;
      ctx.fillText('▶', bx, by-5); ctx.shadowBlur = 0;
      ctx.font = 'bold 7px Inter,sans-serif'; ctx.fillStyle = '#cffafe';
      ctx.fillText('ENTRY', bx, by+8);
    }
    ctx.restore();

    /* 4 ── Slots */
    const slotNow = Date.now();
    items.forEach(item => {
      const isSel = selected?.id === item.id;
      const isCon = confirmed?.id === item.id;
      const isOcc = item.is_occupied;
      ctx.save();

      if (isCon) {
        /* ─────────────────────────────────────────────────────────────────
           CONFIRMED SLOT  —  Phase 1: LOCK BURST (0-700ms after confirm)
                              Phase 2: CLEAN RESERVED state (after 700ms)
           Palette: deep teal · electric cyan #00e5ff · gold #ffd060 · white
        ───────────────────────────────────────────────────────────────── */
        const T       = slotNow;
        const cx      = item.cx, cy = item.cy;
        const sx      = item.x,  sy = item.y, sw = item.w, sh = item.h;
        const sinceConfirm = T - confirmTimeRef.current;
        const BURST_MS     = 700;
        const inBurst      = sinceConfirm < BURST_MS;
        const burstP       = Math.min(sinceConfirm / BURST_MS, 1); // 0→1
        const breathe      = (Math.sin(T / 900) + 1) / 2;         // 0→1 gentle

        /* ── PHASE 1: BURST — one ring + 8 radial particles ── */
        if (inBurst) {
          const bEase  = 1 - Math.pow(1 - burstP, 2.2);
          const bR     = bEase * (sw * 1.4);
          const bAlpha = (1 - burstP) * 0.95;
          /* Gold expanding ring */
          ctx.beginPath();
          ctx.roundRect(cx - bR * 1.1, cy - bR * 0.65, bR * 2.2, bR * 1.3, 6 + bR * 0.3);
          ctx.strokeStyle = `rgba(255,208,96,${bAlpha})`;
          ctx.lineWidth   = (1 - burstP) * 3;
          ctx.shadowColor = '#ffd060'; ctx.shadowBlur = 12 * (1 - burstP);
          ctx.stroke(); ctx.shadowBlur = 0;
          /* Cyan inner ring (offset phase) */
          const bR2    = bEase * sw * 0.9;
          const bAlpha2 = (1 - burstP) * 0.7;
          ctx.beginPath();
          ctx.roundRect(cx - bR2 * 1.1, cy - bR2 * 0.65, bR2 * 2.2, bR2 * 1.3, 4 + bR2 * 0.25);
          ctx.strokeStyle = `rgba(0,229,255,${bAlpha2})`;
          ctx.lineWidth   = (1 - burstP) * 1.8;
          ctx.shadowColor = '#00e5ff'; ctx.shadowBlur = 8 * (1 - burstP);
          ctx.stroke(); ctx.shadowBlur = 0;
          /* 8 spark particles bursting outward */
          for (let sp = 0; sp < 8; sp++) {
            const angle  = (sp / 8) * Math.PI * 2;
            const dist   = bEase * (sw * 1.2 + sp * 3);
            const px     = cx + Math.cos(angle) * dist * 1.1;
            const py     = cy + Math.sin(angle) * dist * 0.65;
            const pAlpha = (1 - burstP) * 0.9;
            ctx.globalAlpha = pAlpha;
            ctx.fillStyle   = sp % 2 === 0 ? '#ffd060' : '#00e5ff';
            ctx.shadowColor = ctx.fillStyle; ctx.shadowBlur = 5;
            ctx.beginPath(); ctx.arc(px, py, 2 - burstP * 1.5, 0, Math.PI * 2); ctx.fill();
            ctx.shadowBlur = 0;
          }
          ctx.globalAlpha = 1;
        }

        /* ── PHASE 2 (always on after burst settles): CLEAN RESERVED ── */

        /* A. Outer glow corona — single, soft, breathes gently */
        ctx.shadowColor = '#00e5ff';
        ctx.shadowBlur  = 14 + breathe * 10;
        ctx.fillStyle   = 'rgba(0,0,0,0)'; // transparent fill just to trigger shadow
        ctx.beginPath(); ctx.roundRect(sx - 2, sy - 2, sw + 4, sh + 4, 8);
        ctx.stroke = ctx.stroke; // noop
        /* Instead paint a thin glowing rect stroke for the corona */
        ctx.strokeStyle = `rgba(0,229,255,${0.0})`; ctx.lineWidth = 1;
        ctx.stroke(); ctx.shadowBlur = 0;

        /* B. Deep slot body */
        const bodyG = ctx.createLinearGradient(sx, sy, sx, sy + sh);
        bodyG.addColorStop(0,   '#010e16');
        bodyG.addColorStop(0.5, '#011824');
        bodyG.addColorStop(1,   '#010e16');
        ctx.shadowColor = '#00e5ff'; ctx.shadowBlur = 10 + breathe * 8;
        ctx.fillStyle   = bodyG;
        ctx.beginPath(); ctx.roundRect(sx, sy, sw, sh, 6); ctx.fill();
        ctx.shadowBlur = 0;

        /* C. Cyan + gold double border */
        /* Gold outer */
        ctx.strokeStyle = `rgba(255,208,96,${0.75 + breathe * 0.25})`;
        ctx.lineWidth   = 1.8;
        ctx.shadowColor = '#ffd060'; ctx.shadowBlur = 6 + breathe * 6;
        ctx.beginPath(); ctx.roundRect(sx, sy, sw, sh, 6); ctx.stroke();
        ctx.shadowBlur = 0;
        /* Cyan inner */
        ctx.strokeStyle = `rgba(0,229,255,${0.4 + breathe * 0.25})`;
        ctx.lineWidth   = 0.8;
        ctx.beginPath(); ctx.roundRect(sx + 3, sy + 3, sw - 6, sh - 6, 3); ctx.stroke();

        /* D. Glass top-sheen */
        const sheen = ctx.createLinearGradient(sx, sy, sx, sy + sh * 0.5);
        sheen.addColorStop(0, 'rgba(255,255,255,0.18)'); sheen.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = sheen;
        ctx.beginPath(); ctx.roundRect(sx + 2, sy + 2, sw - 4, sh * 0.45, [4,4,0,0]); ctx.fill();

        /* E. Four precision gold corner L-clips */
        [
          [sx,      sy,       1,  1],
          [sx + sw, sy,      -1,  1],
          [sx,      sy + sh,  1, -1],
          [sx + sw, sy + sh, -1, -1],
        ].forEach(([bx, by, dx, dy]) => {
          ctx.strokeStyle = `rgba(255,208,96,${0.8 + breathe * 0.2})`;
          ctx.lineWidth   = 2;
          ctx.shadowColor = '#ffd060'; ctx.shadowBlur = 4;
          ctx.lineCap     = 'square';
          ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(bx + dx * 7, by); ctx.stroke();
          ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(bx, by + dy * 7); ctx.stroke();
          ctx.shadowBlur = 0; ctx.lineCap = 'round';
        });

        /* F. Checkmark ✓ drawn inside slot */
        /* Animate in during first 400ms, then stay */
        const checkProgress = Math.min(Math.max((sinceConfirm - 100) / 400, 0), 1);
        if (checkProgress > 0) {
          /* ✓ path: two segments, progressive draw */
          const c1x = sx + sw * 0.25, c1y = cy;
          const c2x = sx + sw * 0.43, c2y = sy + sh * 0.72;
          const c3x = sx + sw * 0.75, c2y2 = sy + sh * 0.25;
          ctx.save();
          ctx.strokeStyle = '#00e5ff'; ctx.lineWidth = 1.8;
          ctx.shadowColor = '#00e5ff'; ctx.shadowBlur = 6;
          ctx.lineCap = 'round'; ctx.lineJoin = 'round';
          /* Segment 1: c1→c2 */
          const s1Len   = Math.hypot(c2x - c1x, c2y - c1y);
          const totalCk = Math.hypot(c2x - c1x, c2y - c1y) + Math.hypot(c3x - c2x, c2y2 - c2y);
          const drawn   = checkProgress * totalCk;
          ctx.beginPath();
          if (drawn <= s1Len) {
            const t = drawn / s1Len;
            ctx.moveTo(c1x, c1y); ctx.lineTo(c1x + (c2x - c1x) * t, c1y + (c2y - c1y) * t);
          } else {
            ctx.moveTo(c1x, c1y); ctx.lineTo(c2x, c2y);
            const t2 = (drawn - s1Len) / (totalCk - s1Len);
            ctx.lineTo(c2x + (c3x - c2x) * t2, c2y + (c2y2 - c2y) * t2);
          }
          ctx.stroke();
          ctx.shadowBlur = 0;
          ctx.restore();
        }

        /* G. Slot number — small, beneath check, white */
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillStyle = '#a0f4ff';
        ctx.font      = `bold ${checkProgress > 0.8 ? 9 : 11}px Inter,sans-serif`;
        ctx.shadowColor = '#00e5ff'; ctx.shadowBlur = 6;
        ctx.fillText(item.slot_number, cx, checkProgress > 0.5 ? sy + sh * 0.82 : cy);
        ctx.shadowBlur = 0;

        /* H. Floating "RESERVED" pill label — fades in after 400ms */
        const labelAlpha = Math.min(Math.max((sinceConfirm - 400) / 300, 0), 1);
        if (labelAlpha > 0) {
          const floatY  = sy - 13 + Math.sin(T / 800) * 1.8;
          const pillW   = 54, pillH = 11;
          const pillX   = cx - pillW / 2;
          ctx.globalAlpha = labelAlpha;
          /* Pill bg */
          const pillG = ctx.createLinearGradient(pillX, floatY, pillX + pillW, floatY);
          pillG.addColorStop(0,   'rgba(0,18,30,0.95)');
          pillG.addColorStop(0.5, 'rgba(0,30,48,0.95)');
          pillG.addColorStop(1,   'rgba(0,18,30,0.95)');
          ctx.shadowColor = '#00e5ff'; ctx.shadowBlur = 8;
          ctx.fillStyle   = pillG;
          ctx.beginPath(); ctx.roundRect(pillX, floatY - pillH / 2, pillW, pillH, 4); ctx.fill();
          /* Pill border */
          ctx.strokeStyle = 'rgba(0,229,255,0.9)'; ctx.lineWidth = 0.8;
          ctx.beginPath(); ctx.roundRect(pillX, floatY - pillH / 2, pillW, pillH, 4); ctx.stroke();
          ctx.shadowBlur = 0;
          /* Text */
          ctx.font = 'bold 6.5px Inter,sans-serif';
          ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.fillStyle = '#00e5ff';
          ctx.fillText('✓  RESERVED', cx, floatY);
          ctx.globalAlpha = 1;
        }

        /* I. 4 subtle orbital dots — slow, barely-there, no heavy shadow */
        const steadyAlpha = Math.min(Math.max((sinceConfirm - 600) / 200, 0), 1);
        if (steadyAlpha > 0) {
          ctx.globalAlpha = steadyAlpha * 0.75;
          for (let od = 0; od < 4; od++) {
            const oa  = (od / 4) * Math.PI * 2 + T / 2400;
            const orx = sw * 0.75, ory = sh * 0.75;
            const ox  = cx + Math.cos(oa) * orx;
            const oy  = cy + Math.sin(oa) * ory;
            ctx.fillStyle = od % 2 === 0 ? '#ffd060' : '#00e5ff';
            ctx.beginPath(); ctx.arc(ox, oy, 1.5, 0, Math.PI * 2); ctx.fill();
          }
          ctx.globalAlpha = 1;
        }

      } else {
        /* ── Normal / selected / occupied slot ── */
        const borderCol = isSel ? '#60a5fa' : isOcc ? '#f87171' : '#4ade80';
        const glowCol   = isSel ? '#3b82f6' : isOcc ? '#ef4444' : '#22c55e';
        const textCol   = isSel ? '#dbeafe' : isOcc ? '#fee2e2' : '#dcfce7';
        ctx.shadowColor = glowCol; ctx.shadowBlur = isSel ? 32 : isOcc ? 12 : 10;
        const bodyG = ctx.createLinearGradient(item.x, item.y, item.x, item.y + item.h);
        bodyG.addColorStop(0,   isSel ? '#0f172a' : '#0d1117');
        bodyG.addColorStop(0.5, isSel ? '#1e293b' : '#111827');
        bodyG.addColorStop(1,   isSel ? '#0f172a' : '#0d1117');
        ctx.fillStyle = bodyG; ctx.strokeStyle = borderCol;
        ctx.lineWidth = isSel ? 2.5 : 1.8;
        ctx.beginPath(); ctx.roundRect(item.x, item.y, item.w, item.h, 5); ctx.fill(); ctx.stroke();
        ctx.shadowBlur = 0;
        ctx.strokeStyle = isSel ? 'rgba(255,255,255,0.35)' : 'rgba(255,255,255,0.12)';
        ctx.lineWidth = 0.8;
        ctx.beginPath(); ctx.roundRect(item.x + 2, item.y + 2, item.w - 4, item.h - 4, 3); ctx.stroke();
        ctx.fillStyle = textCol; ctx.font = `bold ${isSel ? 11 : 10}px Inter,sans-serif`;
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.shadowColor = glowCol; ctx.shadowBlur = isSel ? 8 : 4;
        ctx.fillText(item.slot_number, item.cx, item.cy); ctx.shadowBlur = 0;
      }

      ctx.restore();
    });

    /* 5 ── Aurora Road — black asphalt strip + rainbow aurora light reveal */
    if (route && route.length > 1) {
      ctx.save();
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
      ctx.shadowBlur = 0; ctx.setLineDash([]); ctx.lineDashOffset = 0;
      ctx.lineJoin = 'round'; ctx.lineCap = 'round';

      const now        = Date.now();
      const totalLen   = pathLength(route);
      const elapsed    = now - navStartTimeRef.current;
      const REVEAL_MS  = 1200;
      const revealFrac = Math.min(elapsed / REVEAL_MS, 1);
      const easedFrac  = 1 - Math.pow(1 - revealFrac, 2.6);
      const revealDist = easedFrac * totalLen;
      const partial    = getPartialRoute(route, revealDist);

      /* aurora gradient helper — maps route bbox → linear gradient */
      const makeAurora = () => {
        const xs = route.map(p => p.x), ys = route.map(p => p.y);
        const x0 = Math.min(...xs), y0 = Math.min(...ys);
        const x1 = Math.max(...xs), y1 = Math.max(...ys);
        const g  = ctx.createLinearGradient(x0, y0, x1, y1);
        g.addColorStop(0.00, '#f59e0b');   // amber gold
        g.addColorStop(0.25, '#10b981');   // emerald
        g.addColorStop(0.50, '#06b6d4');   // cyan
        g.addColorStop(0.75, '#8b5cf6');   // violet
        g.addColorStop(1.00, '#ec4899');   // rose pink
        return g;
      };

      const tracePath = (pts) => {
        if (!pts || pts.length < 2) return;
        ctx.beginPath(); ctx.moveTo(pts[0].x, pts[0].y);
        for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
      };

      /* ── A. Real asphalt road — drawn ONLY under the revealed route ──
         Width = SLOT_H so the road perfectly matches slot proportions.    */
      const ROAD_W = SLOT_H; // 26px — same as a slot height = real lane feel

      if (partial.length > 1) {
        /* 1. Outer drop-shadow for depth */
        tracePath(partial);
        ctx.strokeStyle = 'rgba(0,0,0,0.70)'; ctx.lineWidth = ROAD_W + 6;
        ctx.stroke();

        /* 2. Dark asphalt base */
        tracePath(partial);
        ctx.strokeStyle = '#0b0b12'; ctx.lineWidth = ROAD_W;
        ctx.stroke();

        /* 3. Subtle grain overlay */
        tracePath(partial);
        ctx.strokeStyle = 'rgba(255,255,255,0.03)'; ctx.lineWidth = ROAD_W;
        ctx.stroke();

        /* 4. White edge lines — drawn as two offset strokes */
        ctx.strokeStyle = 'rgba(220,220,220,0.70)'; ctx.lineWidth = 1.2;
        /* top edge */
        ctx.save();
        ctx.translate(0, -(ROAD_W / 2 - 1));
        tracePath(partial); ctx.stroke();
        ctx.restore();
        /* bottom edge */
        ctx.save();
        ctx.translate(0, (ROAD_W / 2 - 1));
        tracePath(partial); ctx.stroke();
        ctx.restore();

        /* 5. Animated centre yellow dashes (scrolling forward) */
        const dashOff = -(now / 90) % 22;
        tracePath(partial);
        ctx.setLineDash([10, 12]); ctx.lineDashOffset = dashOff;
        ctx.strokeStyle = 'rgba(253,220,60,0.75)'; ctx.lineWidth = 1.5;
        ctx.shadowColor = 'rgba(253,220,60,0.4)'; ctx.shadowBlur = 3;
        ctx.stroke();
        ctx.setLineDash([]); ctx.lineDashOffset = 0; ctx.shadowBlur = 0;
      }

      /* ── B. Ghost hint on unrevealed portion (very faint dotted) ── */
      tracePath(route);
      ctx.setLineDash([4, 14]); ctx.lineDashOffset = -(now / 4) % 18;
      ctx.strokeStyle = 'rgba(255,255,255,0.05)'; ctx.lineWidth = SLOT_H;
      ctx.stroke();
      ctx.setLineDash([]); ctx.lineDashOffset = 0;

      /* ── C. Revealed aurora light on road ── */
      if (partial.length > 1) {
        /* Wide soft aurora glow */
        tracePath(partial);
        ctx.shadowColor = '#06b6d4'; ctx.shadowBlur = 16;
        ctx.strokeStyle = 'rgba(6,182,212,0.18)'; ctx.lineWidth = 18;
        ctx.stroke(); ctx.shadowBlur = 0;

        /* Main aurora band */
        tracePath(partial);
        ctx.shadowColor = '#8b5cf6'; ctx.shadowBlur = 8;
        ctx.strokeStyle = makeAurora(); ctx.lineWidth = 5;
        ctx.stroke(); ctx.shadowBlur = 0;

        /* White-hot aurora centre spine */
        tracePath(partial);
        ctx.shadowColor = '#ffffff'; ctx.shadowBlur = 6;
        ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 1.2;
        ctx.stroke(); ctx.shadowBlur = 0;

        /* Animated flowing centre dashes (road-style, aurora coloured) */
        const dOff = -(now / 2.8) % 22;
        tracePath(partial);
        ctx.setLineDash([9, 13]); ctx.lineDashOffset = dOff;
        ctx.shadowColor = '#f59e0b'; ctx.shadowBlur = 4;
        ctx.strokeStyle = makeAurora(); ctx.lineWidth = 1.8;
        ctx.stroke();
        ctx.setLineDash([]); ctx.lineDashOffset = 0; ctx.shadowBlur = 0;
      }

      /* ── D. Reveal tip — blazing drawing head ── */
      if (revealFrac < 1 && partial.length > 0) {
        const tip   = partial[partial.length - 1];
        const spark = (Math.sin(now / 50) + 1) / 2;
        /* Outer corona */
        ctx.shadowColor = '#f59e0b'; ctx.shadowBlur = 22 + spark * 12;
        ctx.fillStyle = '#fef3c7';
        ctx.beginPath(); ctx.arc(tip.x, tip.y, 5 + spark * 2.5, 0, Math.PI * 2);
        ctx.fill(); ctx.shadowBlur = 0;
        /* Inner white core */
        ctx.fillStyle = '#ffffff';
        ctx.beginPath(); ctx.arc(tip.x, tip.y, 2.5, 0, Math.PI * 2); ctx.fill();
        /* Sparks flying forward */
        for (let p = 0; p < 8; p++) {
          const a  = (p / 8) * Math.PI * 2 + now / 160;
          const r  = 7 + spark * 8 + p * 1.2;
          const auroraColors = ['#f59e0b','#10b981','#06b6d4','#8b5cf6','#ec4899'];
          ctx.globalAlpha = (0.7 - p * 0.07) * spark;
          ctx.fillStyle   = auroraColors[p % auroraColors.length];
          ctx.beginPath(); ctx.arc(tip.x + Math.cos(a)*r, tip.y + Math.sin(a)*r, 1.4, 0, Math.PI*2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      }

      /* ── E. Racing light orbs (aurora colours, on revealed road) ── */
      if (revealFrac > 0.08 && totalLen > 0) {
        const orbs = [
          { speed: 200, phase: 0.00, color: '#fbbf24', glow: '#f59e0b', r: 3.0 },
          { speed: 160, phase: 0.22, color: '#34d399', glow: '#10b981', r: 2.4 },
          { speed: 220, phase: 0.44, color: '#38bdf8', glow: '#06b6d4', r: 2.0 },
          { speed: 140, phase: 0.66, color: '#c084fc', glow: '#8b5cf6', r: 1.8 },
          { speed: 190, phase: 0.84, color: '#f472b6', glow: '#ec4899', r: 1.5 },
        ];
        orbs.forEach(orb => {
          const cycleLen = revealDist; // orbs stay on revealed road
          if (cycleLen < 10) return;
          const t  = ((now / orb.speed + orb.phase) % 1);
          const d  = t * cycleLen;
          if (d < 2 || d > cycleLen - 2) return;
          const pt = pointAt(route, d);
          /* Comet tail */
          for (let k = 1; k <= 5; k++) {
            const td = Math.max(0, d - k * orb.r * 3.2);
            const tp = pointAt(route, td);
            ctx.globalAlpha = (0.28 - k * 0.04);
            ctx.fillStyle = orb.glow;
            ctx.beginPath(); ctx.arc(tp.x, tp.y, orb.r * (1 - k * 0.16), 0, Math.PI*2); ctx.fill();
          }
          ctx.globalAlpha = 1;
          /* Glow */
          ctx.shadowColor = orb.glow; ctx.shadowBlur = 12;
          ctx.fillStyle   = orb.color;
          ctx.beginPath(); ctx.arc(pt.x, pt.y, orb.r, 0, Math.PI*2); ctx.fill();
          /* White hot core */
          ctx.shadowBlur = 3; ctx.fillStyle = '#ffffff';
          ctx.beginPath(); ctx.arc(pt.x, pt.y, orb.r * 0.4, 0, Math.PI*2); ctx.fill();
          ctx.shadowBlur = 0;
        });
        ctx.globalAlpha = 1;
      }

      /* ── F. Waypoint turn dots — small, clean ── */
      route.forEach((pt, i) => {
        if (i === 0 || i === route.length - 1) return;
        const distToPt = pathLength(route.slice(0, i + 1));
        if (distToPt > revealDist + 1) return;
        const auroraColors = ['#f59e0b','#10b981','#06b6d4','#8b5cf6','#ec4899'];
        const col   = auroraColors[i % auroraColors.length];
        const pulse = (Math.sin(now / 380 + i * 1.9) + 1) / 2;
        ctx.beginPath(); ctx.arc(pt.x, pt.y, 5 + pulse * 3, 0, Math.PI*2);
        ctx.strokeStyle = col.replace(')', `,${0.45 + pulse * 0.4})`).replace('#','rgba(').replace(/[0-9a-f]{2}/gi, h => parseInt(h,16)+',').slice(0,-1)+')';
        ctx.strokeStyle = `rgba(255,255,255,${0.3 + pulse * 0.35})`;
        ctx.lineWidth = 1.2; ctx.shadowColor = col; ctx.shadowBlur = 8 + pulse * 6;
        ctx.stroke(); ctx.shadowBlur = 0;
        ctx.fillStyle = col;
        ctx.beginPath(); ctx.arc(pt.x, pt.y, 2.5, 0, Math.PI*2); ctx.fill();
      });

      /* ── G. Destination slot glow — paints arrival on the slot itself ── */
      if (revealFrac >= 1) {
        const ep    = route[route.length - 1];
        const pulse = (Math.sin(now / 280) + 1) / 2;
        /* Find the target slot item to draw its outline */
        const destItem = itemsRef.current.find(it =>
          Math.abs(it.cx - ep.x) < SLOT_W && Math.abs(it.cy - ep.y) < SLOT_H * 2
        );
        if (destItem) {
          /* Slot border glow — aurora colour cycling */
          const hue   = (now / 18) % 360;
          ctx.shadowColor = `hsl(${hue},100%,65%)`; ctx.shadowBlur = 18 + pulse * 14;
          ctx.strokeStyle = `hsl(${hue},100%,70%)`;
          ctx.lineWidth   = 2.5;
          ctx.beginPath(); ctx.roundRect(destItem.x - 2, destItem.y - 2, destItem.w + 4, destItem.h + 4, 6);
          ctx.stroke(); ctx.shadowBlur = 0;
          /* Soft fill flush */
          ctx.fillStyle = `hsla(${hue},100%,65%,${0.06 + pulse * 0.08})`;
          ctx.beginPath(); ctx.roundRect(destItem.x - 2, destItem.y - 2, destItem.w + 4, destItem.h + 4, 6);
          ctx.fill();
          /* "P" label above slot with glow */
          ctx.shadowColor = `hsl(${hue},100%,75%)`; ctx.shadowBlur = 10;
          ctx.fillStyle   = `hsl(${hue},100%,85%)`;
          ctx.font        = 'bold 9px Inter,sans-serif';
          ctx.textAlign   = 'center'; ctx.textBaseline = 'bottom';
          ctx.fillText('▼ YOUR SLOT', destItem.cx, destItem.y - 4);
          ctx.shadowBlur  = 0;
        }
        /* Pulse rings at endpoint */
        [16, 24, 32].forEach((r, ri) => {
          const ringPulse = (Math.sin(now / 260 - ri * 0.8) + 1) / 2;
          ctx.beginPath(); ctx.arc(ep.x, ep.y, r + ringPulse * 4, 0, Math.PI*2);
          ctx.strokeStyle = `rgba(${ri===0?'251,191,36':ri===1?'16,185,129':'139,92,246'},${(0.35 - ri*0.08) * ringPulse})`;
          ctx.lineWidth   = 1; ctx.stroke();
        });
      }

      ctx.restore();
    }

    /* 6 ── Animated Ferrari — starts AFTER route reveal completes */
    const routeReady = route && route.length > 1 &&
      (Date.now() - navStartTimeRef.current) >= 1100;
    if (routeReady) {
      const total = pathLength(route);
      const speed = total / 820;
      progRef.current = (progRef.current + speed) % total;
      let   pos   = pointAt(route, progRef.current);
      const prev2 = pointAt(route, Math.max(0, progRef.current - speed));
      const angle = Math.atan2(pos.y - prev2.y, pos.x - prev2.x);
      if (Math.abs(Math.sin(angle)) < 0.18) {
        let snapY = pos.y, rem2 = progRef.current;
        for (let i = 1; i < route.length; i++) {
          const seg = Math.hypot(route[i].x-route[i-1].x, route[i].y-route[i-1].y);
          if (rem2 <= seg) { snapY = route[i-1].y; break; }
          rem2 -= seg;
        }
        pos = { x: pos.x, y: snapY };
      }
      // ── Modern electric supercar (top-down, deep violet + cyan) ──
      ctx.save(); ctx.translate(pos.x, pos.y); ctx.rotate(angle);
      const T = Date.now();

      /* -- Neon underglow (electric violet) -- */
      ctx.shadowColor = '#a855f7'; ctx.shadowBlur = 32;
      ctx.strokeStyle = 'rgba(168,85,247,0.25)'; ctx.lineWidth = 18;
      ctx.beginPath();
      ctx.moveTo(-14,0); ctx.lineTo(15,0);
      ctx.stroke(); ctx.shadowBlur = 0;

      /* -- Motion-blur trail -- */
      [10,18,27,38].forEach((dx,i) => {
        ctx.globalAlpha = 0.13 - i*0.025;
        ctx.fillStyle = '#7c3aed';
        ctx.beginPath();
        ctx.ellipse(-14-dx, 0, 10-i*1.5, 4.5-i*0.5, 0, 0, Math.PI*2);
        ctx.fill();
      });
      ctx.globalAlpha = 1;

      /* -- Main body (aerodynamic wedge top-down) -- */
      ctx.shadowColor = '#7c3aed'; ctx.shadowBlur = 18;
      const bodyG = ctx.createLinearGradient(-16, -5, 16, 5);
      bodyG.addColorStop(0,   '#1e1b4b');  // rear dark
      bodyG.addColorStop(0.3, '#4c1d95');  // deep violet
      bodyG.addColorStop(0.55,'#7c3aed');  // bright violet
      bodyG.addColorStop(0.75,'#6d28d9');  // mid
      bodyG.addColorStop(1,   '#3b0764');  // nose tip dark
      ctx.fillStyle = bodyG;
      ctx.beginPath();
      ctx.moveTo(-16,  2.5);  // rear left
      ctx.lineTo(-14, -5.5);  // rear-left shoulder
      ctx.lineTo( -4, -6.5);  // side left mid
      ctx.lineTo(  8, -5.5);  // front-left shoulder
      ctx.lineTo( 15, -2);    // nose left
      ctx.lineTo( 18,  0);    // nose tip
      ctx.lineTo( 15,  2);    // nose right
      ctx.lineTo(  8,  5.5);  // front-right shoulder
      ctx.lineTo( -4,  6.5);  // side right mid
      ctx.lineTo(-14,  5.5);  // rear-right shoulder
      ctx.lineTo(-16, -2.5);  // rear right
      ctx.closePath();
      ctx.fill(); ctx.shadowBlur = 0;

      /* -- Body edge highlight (top seam) -- */
      ctx.strokeStyle = 'rgba(167,139,250,0.7)'; ctx.lineWidth = 0.8; ctx.setLineDash([]);
      ctx.beginPath();
      ctx.moveTo(-14,-5.5); ctx.lineTo(-4,-6.5); ctx.lineTo(8,-5.5); ctx.lineTo(15,-2); ctx.lineTo(18,0);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(167,139,250,0.4)'; ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(-14,5.5); ctx.lineTo(-4,6.5); ctx.lineTo(8,5.5); ctx.lineTo(15,2); ctx.lineTo(18,0);
      ctx.stroke();

      /* -- Panoramic glass roof -- */
      const glassG = ctx.createLinearGradient(-4,-6,6,0);
      glassG.addColorStop(0,'rgba(186,230,253,0.55)');
      glassG.addColorStop(0.45,'rgba(224,242,254,0.75)');
      glassG.addColorStop(1,'rgba(147,197,253,0.25)');
      ctx.fillStyle = glassG;
      ctx.beginPath();
      ctx.moveTo(-8, -4.5);
      ctx.lineTo( 0, -5.2);
      ctx.lineTo( 9, -4.2);
      ctx.lineTo(11, -1.5);
      ctx.lineTo( 9,  4.2);
      ctx.lineTo( 0,  5.2);
      ctx.lineTo(-8,  4.5);
      ctx.lineTo(-10, 0);
      ctx.closePath();
      ctx.fill();
      /* Glass highlight streak */
      ctx.fillStyle = 'rgba(255,255,255,0.45)';
      ctx.beginPath();
      ctx.moveTo(-6,-4); ctx.lineTo(0,-5); ctx.lineTo(1,-2); ctx.lineTo(-5,-2);
      ctx.closePath(); ctx.fill();

      /* -- Cyan accent stripe along the sides -- */
      ctx.shadowColor = '#22d3ee'; ctx.shadowBlur = 6;
      ctx.strokeStyle = '#22d3ee'; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.moveTo(-12,-5.8); ctx.lineTo(6,-5.2); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-12, 5.8); ctx.lineTo(6, 5.2); ctx.stroke();
      ctx.shadowBlur = 0;

      /* -- Rear diffuser grill -- */
      ctx.fillStyle = '#0f0720';
      ctx.beginPath(); ctx.roundRect(-17,-2,4,4,1); ctx.fill();
      [-1,0,1].forEach(row => {
        ctx.fillStyle = `rgba(167,139,250,0.6)`;
        ctx.fillRect(-16.5, row*1.1-0.3, 2.5, 0.5);
      });

      /* -- Taillights — wide LED strip (cyan glow) -- */
      const tailPulse = (Math.sin(T/300)+1)/2;
      ctx.shadowColor = '#06b6d4'; ctx.shadowBlur = 10 + tailPulse*8;
      const tailG = ctx.createLinearGradient(-16,-5.5,-16,5.5);
      tailG.addColorStop(0,'rgba(6,182,212,0)');
      tailG.addColorStop(0.25,`rgba(6,182,212,${0.8+tailPulse*0.2})`);
      tailG.addColorStop(0.5, `rgba(34,211,238,1)`);
      tailG.addColorStop(0.75,`rgba(6,182,212,${0.8+tailPulse*0.2})`);
      tailG.addColorStop(1,'rgba(6,182,212,0)');
      ctx.fillStyle = tailG;
      ctx.fillRect(-16.5,-5,1.2,10);
      ctx.shadowBlur = 0;

      /* -- Headlights — sharp angular LED strips -- */
      const headPulse = (Math.sin(T/250)+1)/2;
      ctx.shadowColor = '#e0f2fe'; ctx.shadowBlur = 12+headPulse*6;
      ctx.strokeStyle = '#e0f2fe'; ctx.lineWidth = 1.5;
      /* upper blade */
      ctx.beginPath(); ctx.moveTo(13,-1.5); ctx.lineTo(17,-0.6); ctx.stroke();
      /* lower blade */
      ctx.beginPath(); ctx.moveTo(13, 1.5); ctx.lineTo(17, 0.6); ctx.stroke();
      /* DRL dots */
      ctx.fillStyle = '#ffffff';
      [[-1],[0],[1]].forEach(([yo],i)=>{
        ctx.shadowBlur = 6;
        ctx.beginPath(); ctx.arc(14.5+i*0.6, yo*0.9, 0.9, 0, Math.PI*2); ctx.fill();
      });
      ctx.shadowBlur = 0;

      /* -- Wheels (4 modern multi-spoke) -- */
      [[-10,-6],[ 9,-6],[-10,6],[ 9,6]].forEach(([wx,wy]) => {
        const cx2 = wx+1, cy2 = wy+(wy<0?1:-1);
        /* tyre */
        ctx.fillStyle = '#0a0a12';
        ctx.shadowColor = '#7c3aed'; ctx.shadowBlur = 4;
        ctx.beginPath(); ctx.arc(cx2,cy2,3.6,0,Math.PI*2); ctx.fill();
        ctx.shadowBlur = 0;
        /* rim */
        const rimG = ctx.createRadialGradient(cx2-0.6,cy2-0.6,0.3,cx2,cy2,3.2);
        rimG.addColorStop(0,'#c4b5fd');
        rimG.addColorStop(0.4,'#7c3aed');
        rimG.addColorStop(1,'#2e1065');
        ctx.fillStyle = rimG;
        ctx.beginPath(); ctx.arc(cx2,cy2,2.6,0,Math.PI*2); ctx.fill();
        /* spokes */
        const spinAngle = (T/180) * (wy<0?1:-1);
        for(let s=0;s<5;s++){
          const sa = spinAngle + s*Math.PI*2/5;
          ctx.strokeStyle='rgba(196,181,253,0.85)'; ctx.lineWidth=0.7;
          ctx.beginPath();
          ctx.moveTo(cx2+Math.cos(sa)*0.5, cy2+Math.sin(sa)*0.5);
          ctx.lineTo(cx2+Math.cos(sa)*2.4, cy2+Math.sin(sa)*2.4);
          ctx.stroke();
        }
        /* centre cap */
        ctx.fillStyle='#22d3ee'; ctx.shadowColor='#22d3ee'; ctx.shadowBlur=4;
        ctx.beginPath(); ctx.arc(cx2,cy2,0.7,0,Math.PI*2); ctx.fill();
        ctx.shadowBlur=0;
      });

      /* -- Wheel arch lines -- */
      ctx.strokeStyle='rgba(139,92,246,0.5)'; ctx.lineWidth=0.8;
      [[-10,-6],[ 9,-6]].forEach(([wx,wy])=>{
        ctx.beginPath(); ctx.arc(wx+1,wy+1,4.5,Math.PI,0,false); ctx.stroke();
      });
      [[-10,6],[ 9,6]].forEach(([wx,wy])=>{
        ctx.beginPath(); ctx.arc(wx+1,wy-1,4.5,0,Math.PI,false); ctx.stroke();
      });

      ctx.globalAlpha=1; ctx.restore(); ctx.shadowBlur=0;
    }
    if (selected) {
      const it = items.find(i => i.id === selected.id);
      if (it) {
        const px = it.cx, py = it.y - 18;
        ctx.fillStyle = '#ef4444'; ctx.shadowColor = '#ef4444'; ctx.shadowBlur = 20;
        ctx.beginPath(); ctx.arc(px, py, 9, 0, Math.PI*2); ctx.fill();
        ctx.beginPath(); ctx.moveTo(px-5,py+4); ctx.lineTo(px+5,py+4); ctx.lineTo(px,py+16); ctx.closePath(); ctx.fill();
        ctx.shadowBlur = 0;
        ctx.fillStyle = '#fff'; ctx.font = 'bold 7px Inter,sans-serif';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText('●', px, py);
      }
    }

    animRef.current = requestAnimationFrame(draw);
  }, []); // ← NO deps: loop is stable, reads live data from refs every frame

  /* Start loop once on mount */
  useEffect(() => {
    animRef.current = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(animRef.current);
  }, [draw]);

  const handleClick = e => {
    const rect = canvasRef.current.getBoundingClientRect();
    const sx = (e.clientX - rect.left) * (CW / rect.width);
    const sy = (e.clientY - rect.top)  * (CH / rect.height);
    const hit = itemsRef.current.find(i =>
      sx >= i.x && sx <= i.x + i.w && sy >= i.y && sy <= i.y + i.h
    );
    if (hit && !hit.is_occupied) onSelectRef.current(hit);
  };

  return (
    <canvas
      ref={canvasRef} width={CW} height={CH} onClick={handleClick}
      className="w-full rounded-xl cursor-pointer block"
    />
  );
}

/* ─────────────────────────────────────────────────────────────────────────────
   NavigationPage – main component
───────────────────────────────────────────────────────────────────────────── */
const STEPS = [
  "Head straight from the entry gate",
  "Enter main aisle (road on the left)",
  "Drive along aisle to target lane",
  "Turn into horizontal driving lane",
  "Park at your selected slot",
];

export default function NavigationPage() {
  const { selectedLotId, setSlots }   = useStore();
  const storeSlots                    = useStore(s => s.slots);
  const selectedSlotForNav            = useStore(s => s.selectedSlotForNav);
  const setSelectedSlotForNav         = useStore(s => s.setSelectedSlotForNav);

  const [layoutData, setLayoutData]   = useState(null);
  const [selected, setSelected]       = useState(null);
  const [navigating, setNavigating]   = useState(false);
  const [confirmed, setConfirmed]     = useState(null);
  const [showBanner, setShowBanner]   = useState(false);

  /* selectedRef — always fresh inside callbacks */
  const selectedRef    = useRef(null);
  const initializedRef = useRef(false);

  selectedRef.current = selected;

  /* ── useLayoutEffect: runs BEFORE browser paint → no black flash ─────────
     On first mount, build layout + restore route from DriverDashboard nav.  */
  useLayoutEffect(() => {
    if (initializedRef.current) return;
    initializedRef.current = true;

    const ld = buildLayout(storeSlots);
    setLayoutData(ld);

    if (selectedSlotForNav) {
      const match = ld.items.find(l => l.id === selectedSlotForNav.id);
      if (match) {
        setSelected(match);
        setNavigating(true);
      }
      setSelectedSlotForNav(null);   // consume once, prevent WS re-override
    }
  }, []); // eslint-disable-line

  /* ── API load ────────────────────────────────────────────────────────── */
  useEffect(() => {
    if (!selectedLotId) return;
    getSlots(selectedLotId).then(r => {
      const s = r?.data ?? r ?? [];
      setSlots(s);
    }).catch(() => {});
  }, [selectedLotId]); // eslint-disable-line

  /* ── Rebuild layout on every WS/slot update ─────────────────────────── */
  useEffect(() => {
    if (!storeSlots.length) return;          // skip empty-store flash
    const newData = buildLayout(storeSlots);
    setLayoutData(newData);
  }, [storeSlots]);

  const handleSelect = useCallback(slot => {
    setSelected(slot);
    setNavigating(false);
    setConfirmed(null);
    setShowBanner(false);
  }, []);

  const handleConfirm = useCallback(() => {
    setConfirmed(selectedRef.current);
    setShowBanner(true);
    setTimeout(() => setShowBanner(false), 4000);
  }, []);

  const available = layoutData?.items.filter(s => !s.is_occupied) ?? [];
  const occupied  = layoutData?.items.filter(s =>  s.is_occupied) ?? [];

  return (
    <div className="min-h-screen bg-[#0a0e1a] px-4 sm:px-6 lg:px-8 py-8">

      {showBanner && confirmed && (
        <div className="fixed bottom-8 left-1/2 -translate-x-1/2 z-50 pointer-events-none"
          style={{ animation: "slideUp 0.4s cubic-bezier(.22,1,.36,1)" }}>
          <div className="relative overflow-hidden flex items-center gap-3 px-6 py-3.5 rounded-2xl shadow-2xl border backdrop-blur-xl text-white"
            style={{ background: 'linear-gradient(135deg, #011824ee, #012535ee)', borderColor: 'rgba(0,229,255,0.4)', boxShadow: '0 0 32px rgba(0,229,255,0.25), 0 8px 32px rgba(0,0,0,0.6)' }}>
            {/* Shine sweep on banner too */}
            <div className="absolute inset-0 pointer-events-none" style={{ animation: 'confirmShine 1.8s ease-out 1' }} />
            <div className="w-7 h-7 rounded-full flex items-center justify-center flex-shrink-0"
              style={{ background: 'rgba(0,229,255,0.15)', border: '1.5px solid #00e5ff' }}>
              <CheckCircle size={14} className="text-cyan-300" strokeWidth={2.5} />
            </div>
            <div>
              <p className="font-extrabold text-sm" style={{ background: 'linear-gradient(90deg,#00e5ff,#ffd060)', WebkitBackgroundClip:'text', WebkitTextFillColor:'transparent' }}>
                Slot {confirmed.slot_number} · Reserved
              </p>
              <p className="text-[10px] text-cyan-400/70 tracking-wide">Navigate to your spot</p>
            </div>
          </div>
        </div>
      )}

      <style>{`
        @keyframes slideUp { from { opacity:0; transform:translate(-50%,30px); } to { opacity:1; transform:translate(-50%,0); } }
        @keyframes confirmShine {
          0%   { background: linear-gradient(105deg, transparent 30%, rgba(0,229,255,0.07) 50%, transparent 70%); transform: translateX(-100%); }
          60%  { transform: translateX(200%); }
          100% { transform: translateX(200%); }
        }
      `}</style>

      <div className="flex items-center gap-3 mb-2">
        <div className="p-1.5 rounded-lg bg-blue-600/20 border border-blue-500/30">
          <MapIcon size={16} className="text-blue-400" />
        </div>
        <h1 className="text-2xl font-extrabold text-white tracking-tight">Smart Navigation</h1>
      </div>
      <p className="text-gray-400 text-sm mb-8">
        Click a <span className="text-green-400 font-medium">green slot</span> →
        press <span className="text-blue-400 font-medium">Navigate</span> →
        press <span className="text-amber-400 font-medium">Confirm</span> to reserve your spot
      </p>

      <div className="grid xl:grid-cols-3 gap-6">

        {/* ── Left panel ── */}
        <div className="xl:col-span-1 space-y-4 order-2 xl:order-1">

          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-2xl bg-[#0f1629] border border-green-800/40 p-4">
              <p className="text-3xl font-extrabold text-green-400">{available.length}</p>
              <p className="text-xs text-gray-400 mt-1">Available</p>
            </div>
            <div className="rounded-2xl bg-[#0f1629] border border-red-800/40 p-4">
              <p className="text-3xl font-extrabold text-red-400">{occupied.length}</p>
              <p className="text-xs text-gray-400 mt-1">Occupied</p>
            </div>
          </div>

          <div className="rounded-2xl bg-[#0f1629] border border-gray-800 p-4 max-h-48 overflow-y-auto">
            <p className="text-xs text-gray-500 font-semibold uppercase tracking-widest mb-3">Available Slots</p>
            <div className="flex flex-wrap gap-2">
              {available.map(s => (
                <button key={s.id} onClick={() => handleSelect(s)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all
                    ${selected?.id === s.id
                      ? 'bg-blue-600 text-white shadow-lg shadow-blue-500/30'
                      : 'bg-green-900/30 border border-green-500/40 text-green-300 hover:bg-green-800/40'}`}>
                  {s.slot_number}
                </button>
              ))}
              {available.length === 0 && (
                <p className="text-gray-600 text-sm w-full text-center py-3">No available slots</p>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              if (!selectedRef.current) return;
              setNavigating(true);
              setConfirmed(null);
              setShowBanner(false);
            }}
            className={`w-full flex items-center justify-center gap-2 text-white font-bold py-3
              rounded-xl transition-all text-sm cursor-pointer
              ${selected ? 'bg-blue-600 hover:bg-blue-700' : 'bg-blue-900/40 opacity-40 cursor-not-allowed'}`}>
            <Navigation size={15} />
            {selected ? `Navigate to Slot ${selected.slot_number}` : 'Select a slot first'}
          </button>

          {navigating && (
            <button
              onClick={() => { setNavigating(false); setSelected(null); setConfirmed(null); }}
              className="w-full flex items-center justify-center gap-2 bg-gray-800 hover:bg-gray-700
                text-gray-300 text-sm font-medium py-2.5 rounded-xl transition-all">
              <RotateCcw size={13} /> Clear Route
            </button>
          )}

          {navigating && selected && (
            <div className="rounded-2xl bg-[#0f1629] border border-blue-800/40 p-4">
              <p className="text-xs text-blue-400 font-semibold uppercase tracking-widest mb-3 flex items-center gap-2">
                <Navigation size={12} /> Step-by-step
              </p>
              <div className="space-y-2.5">
                {STEPS.map((step, i) => (
                  <div key={i} className="flex items-start gap-3 text-sm">
                    <span className="w-5 h-5 flex-shrink-0 rounded-full bg-blue-600/30 border border-blue-500/40
                      text-blue-400 flex items-center justify-center text-xs font-bold">{i + 1}</span>
                    <span className={`text-gray-300 ${i === STEPS.length - 1 ? 'font-semibold text-green-400' : ''}`}>
                      {step.replace('selected slot', `Slot ${selected.slot_number}`)}
                    </span>
                    {i < STEPS.length - 1 && (
                      <ArrowRight size={12} className="text-gray-700 ml-auto flex-shrink-0 mt-1" />
                    )}
                  </div>
                ))}
              </div>

              <div className="mt-4 pt-3 border-t border-gray-800">
                {!confirmed ? (
                  <button onClick={handleConfirm}
                    className="group w-full relative overflow-hidden flex items-center justify-center
                      gap-2 font-extrabold py-3.5 rounded-2xl text-sm transition-all
                      bg-gradient-to-r from-blue-600 via-cyan-500 to-teal-400
                      hover:from-blue-500 hover:via-cyan-400 hover:to-teal-300
                      text-white shadow-lg shadow-blue-700/40 active:scale-95">
                    <span className="absolute inset-0 w-full h-full bg-white/10 -skew-x-12
                      translate-x-[-120%] group-hover:translate-x-[120%] transition-transform duration-700" />
                    <CheckCircle size={16} className="flex-shrink-0" />
                    Confirm Slot {selected.slot_number}
                  </button>
                ) : (
                  <div className="relative overflow-hidden rounded-2xl border border-cyan-400/30 px-4 py-4"
                    style={{ background: 'linear-gradient(135deg, #011824 0%, #012535 50%, #011824 100%)' }}>
                    {/* Animated shine sweep */}
                    <div className="absolute inset-0 pointer-events-none"
                      style={{ animation: 'confirmShine 2.4s ease-in-out infinite' }} />
                    {/* Corner accents */}
                    <div className="absolute top-0 left-0 w-3 h-3 border-t-2 border-l-2 border-cyan-400 rounded-tl-lg" />
                    <div className="absolute top-0 right-0 w-3 h-3 border-t-2 border-r-2 border-yellow-400 rounded-tr-lg" />
                    <div className="absolute bottom-0 left-0 w-3 h-3 border-b-2 border-l-2 border-yellow-400 rounded-bl-lg" />
                    <div className="absolute bottom-0 right-0 w-3 h-3 border-b-2 border-r-2 border-cyan-400 rounded-br-lg" />
                    {/* Content */}
                    <div className="flex items-center gap-3 relative">
                      {/* Animated check circle */}
                      <div className="relative flex-shrink-0">
                        <div className="absolute inset-0 rounded-full bg-cyan-400/20 animate-ping" />
                        <div className="w-9 h-9 rounded-full flex items-center justify-center"
                          style={{ background: 'linear-gradient(135deg, #00e5ff22, #00e5ff44)', border: '1.5px solid #00e5ff' }}>
                          <CheckCircle size={18} className="text-cyan-300" strokeWidth={2.5} />
                        </div>
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-[11px] font-bold tracking-widest uppercase text-yellow-400/80 mb-0.5">Slot Reserved</p>
                        <p className="font-extrabold text-base leading-tight"
                          style={{ background: 'linear-gradient(90deg, #00e5ff, #a5f3fc, #ffd060)', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent' }}>
                          #{confirmed.slot_number} · Locked In
                        </p>
                        <p className="text-[10px] text-cyan-400/60 mt-0.5 tracking-wide">Head to your spot now</p>
                      </div>
                      {/* Pulsing dot indicator */}
                      <div className="flex flex-col items-center gap-1 flex-shrink-0">
                        <div className="w-2 h-2 rounded-full bg-cyan-400 animate-pulse" />
                        <div className="w-1.5 h-1.5 rounded-full bg-yellow-400/60 animate-pulse" style={{ animationDelay: '0.3s' }} />
                        <div className="w-1 h-1 rounded-full bg-cyan-300/40 animate-pulse" style={{ animationDelay: '0.6s' }} />
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* ── Map ── */}
        <div className="xl:col-span-2 order-1 xl:order-2">
          <div className="rounded-2xl bg-[#0f1629] border border-gray-800 overflow-hidden">
            <div className="px-5 py-4 border-b border-gray-800 flex items-center justify-between flex-wrap gap-3">
              <div>
                <h2 className="font-bold text-white">Indoor Parking Map</h2>
                <p className="text-xs text-gray-500 mt-0.5">
                  Layout mirrors video · Dark strips = roads · Click any green slot to navigate
                </p>
              </div>
              <div className="flex gap-4 text-xs text-gray-500">
                <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded bg-green-500" />Free</span>
                <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded bg-red-500" />Occupied</span>
                <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded bg-cyan-500" />Entry</span>
                <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded bg-gray-700 border border-gray-600" />Road</span>
                {navigating && <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded-full bg-red-500" />Your car</span>}
                {confirmed && <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded bg-amber-400" />Confirmed ★</span>}
              </div>
            </div>
            <div className="bg-[#070c18] p-3">
              {layoutData ? (
                <ParkingMap
                  layoutData={layoutData}
                  selected={selected}
                  confirmed={confirmed}
                  navigating={navigating}
                  onSelect={handleSelect}
                />
              ) : (
                <div className="flex items-center justify-center h-64 text-gray-600 text-sm">
                  Loading parking map…
                </div>
              )}
            </div>
          </div>
        </div>

      </div>
    </div>
  );
}
