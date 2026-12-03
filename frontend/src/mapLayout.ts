export interface View { lat: number; lon: number; span: number; } // centre, and degrees of longitude shown
export interface Point { x: number; y: number; }

export const VIEWS: Record<string, View> = {
  World: { lat: 18, lon: 25, span: 235 },
  Europe: { lat: 50, lon: 25, span: 60 },
  'Middle East': { lat: 28, lon: 48, span: 50 },
  'South Asia': { lat: 22, lon: 80, span: 50 },
  'East Asia': { lat: 28, lon: 115, span: 60 },
};

/** Pixels per degree; longitude is squeezed by latitude so regions keep their shape. */
export const scales = (v: View, width: number) => {
  const x = width / v.span;
  return { x, y: x / Math.cos((v.lat * Math.PI) / 180) };
};

export const project = (lat: number, lon: number, v: View, width: number, height: number): Point => {
  const s = scales(v, width);
  return { x: width / 2 + (lon - v.lon) * s.x, y: height / 2 - (lat - v.lat) * s.y };
};

/** Nudges markers apart until they are `gap` pixels from each other (or the passes run out), inside the frame. */
export const spread = (points: Point[], gap: number, width: number, height: number): Point[] => {
  const out = points.map((p) => ({ ...p }));
  for (let pass = 0; pass < 200; pass++) {
    let moved = false;
    for (let i = 0; i < out.length; i++)
      for (let j = i + 1; j < out.length; j++) {
        const dx = out[j].x - out[i].x;
        const dy = out[j].y - out[i].y;
        const d = Math.hypot(dx, dy);
        if (d >= gap - 0.5) continue;
        const [ux, uy] = d > 0.01 ? [dx / d, dy / d] : [Math.cos(j), Math.sin(j)]; // same spot: any fixed direction
        const push = (gap - d) / 2;
        out[i].x -= ux * push; out[i].y -= uy * push;
        out[j].x += ux * push; out[j].y += uy * push;
        moved = true;
      }
    for (const p of out) {
      p.x = Math.min(Math.max(p.x, gap / 2), width - gap / 2);
      p.y = Math.min(Math.max(p.y, gap / 2), height - gap / 2);
    }
    if (!moved) break;
  }
  return out;
};
