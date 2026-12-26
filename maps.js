// The three courses. d = metres down the course (world z = -d), x = metres to the side.
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

export function hash(x, y) {
  let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}
export function noise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y);
  let fx = x - xi, fy = y - yi;
  fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
  const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
  return (a + (b - a) * fx) * (1 - fy) + (c + (d - c) * fx) * fy;
}

// kicker: ramp up over L, drop to a table T long, then a landing R long
function kicker(d, x, L, H, T, R, W) { return { d, x, L, H, T, R, W, len: L + T + R }; }

const defs = {
  utfor: {
    name: 'Utfor', tag: 'Fart', length: 2100, slope: 0.285, waves: [[13, 0.0065, 0], [4, 0.019, 1.5]],
    curve: [[46, 0.0062, 0.4], [16, 0.0145, 2.0]], half: 19, drag: 0.0021, steer: 17, align: 0.5, jump: 2.6, treeSeed: 11,
    sky: { top: '#2f6fc0', low: '#cfe4f5', sun: '#fff4e0', sunPos: [0.55, 0.62, -0.35], hemi: '#bcd6f2', fog: '#cfe1f0' },
    medals: [78, 84, 95], timed: true,
  },
  slalom: {
    name: 'Slalåm', tag: 'Presisjon', length: 640, slope: 0.25, waves: [[2, 0.02, 0]],
    curve: [[10, 0.009, 0]], half: 15, drag: 0.0108, steer: 19, align: 0.7, jump: 2, treeSeed: 23,
    sky: { top: '#5470a8', low: '#f3cdb8', sun: '#ffd9b0', sunPos: [-0.75, 0.36, -0.4], hemi: '#c3c7e6', fog: '#e6cfc8' },
    medals: [56, 61, 72], timed: true,
  },
  freestyle: {
    name: 'Freestyle', tag: 'Triks', length: 960, slope: 0.185, waves: [], curve: [[7, 0.007, 0]],
    half: 21, drag: 0.0043, steer: 15, align: 1.5, jump: 4.6, treeSeed: 37,
    sky: { top: '#3f7fc4', low: '#ffe2bd', sun: '#ffe9c4', sunPos: [0.7, 0.42, -0.3], hemi: '#c4d5ee', fog: '#ecdfd2' },
    medals: [9000, 5000, 2000], timed: false,
  },
};

export function buildMap(id) {
  const m = { id, ...defs[id], gates: [], kickers: [], rolls: [], rails: [], trees: [] };
  const L = m.length;

  m.cx = d => m.curve.reduce((s, [a, k, p]) => s + a * (Math.sin(d * k + p) - Math.sin(p)), 0) * smooth(0, 120, d);
  const profile = d => -m.slope * d + m.waves.reduce((s, [a, k, p]) => s + a * Math.sin(d * k + p), 0);
  const slopeEnd = (profile(L) - profile(L - 1));
  const yLong = d => {
    if (d <= L) return profile(d);
    return profile(L) + slopeEnd * 42 * (1 - Math.exp(-(d - L) / 42));   // run-out after the finish
  };

  if (id === 'utfor') {
    for (const d of [430, 860, 1330, 1760]) m.rolls.push({ d, h: 2.0, w: 11 });
    let side = 1;
    for (let d = 90; d < L - 40; d += 62) {
      const cx = m.cx(d) + side * 3.5;
      m.gates.push({ d, x: cx, w: 11, side, color: m.gates.length % 2 });
      side = -side;
    }
  } else if (id === 'slalom') {
    let side = 1, d = 48;
    while (d < L - 24) {
      m.gates.push({ d, x: m.cx(d) + side * 3.1, w: 4.6, side, color: m.gates.length % 2 });
      side = -side;
      d += 15.5 + 3 * hash(m.gates.length, 5);
    }
  } else {
    const big = [[70, 2.3, 7, 24], [225, 3.0, 10, 30], [440, 3.6, 13, 36], [640, 3.6, 13, 36], [800, 4.2, 15, 42]];
    for (const [d, H, T, R] of big) {
      m.kickers.push(kicker(d, 5.5, 13, H, T, R, 8));
      m.kickers.push(kicker(d + 3, -7, 10, H * 0.55, T * 0.55, R * 0.7, 6));
    }
    const rail = (d, x, len, h, kind) => {
      m.kickers.push(kicker(d - 5, x, 5, h * 0.95, 0.01, 0.4, 2.2));
      m.rails.push({ d0: d + 0.3, d1: d + len, x, h, kind });
    };
    rail(172, -6, 14, 0.8, 'box'); rail(172, 6, 16, 0.9, 'rail');
    rail(330, 0, 20, 0.9, 'box'); rail(372, -7, 16, 1.0, 'rail'); rail(372, 7, 18, 0.9, 'box');
    rail(560, -5, 18, 1.0, 'rail'); rail(560, 5, 22, 0.9, 'box');
    for (const k of m.kickers) k.x += m.cx(k.d + k.L);
    for (const r of m.rails) r.x += m.cx(r.d0 - 0.3);
  }

  const kick = (x, d) => {
    let h = 0;
    for (const k of m.kickers) {
      const t = d - k.d;
      if (t < 0 || t > k.len) continue;
      const s = 1 - smooth(k.W / 2, k.W / 2 + 1.4, Math.abs(x - k.x));
      if (s <= 0) continue;
      let v;
      if (t <= k.L) v = k.H * Math.pow(t / k.L, 2);
      else {
        const u = t - k.L, top = k.H * 0.72;
        if (u < k.T) v = top;
        else { const q = (u - k.T) / k.R; v = top * (1 - q * q * (3 - 2 * q)); }
        if (k.T < 0.1) v *= 0.2;
      }
      h = Math.max(h, v * s);
    }
    return h;
  };
  // ground without the kickers; the kickers get their own finer meshes
  m.base = (x, d) => {
    let y = yLong(d);
    for (const r of m.rolls) { const q = (d - r.d) / r.w; if (q > -4 && q < 4) y += r.h * Math.exp(-q * q); }
    const e = Math.abs(x - m.cx(d)) - m.half;
    if (e > 0) y += 0.05 * Math.pow(e, 1.35) + smooth(0, 14, e) * (noise(x * 0.09, d * 0.09) * 2.4 + noise(x * 0.3, d * 0.3) * 0.5);
    return y;
  };
  m.kick = kick;
  m.height = (x, d) => m.base(x, d) + (m.kickers.length ? kick(x, d) : 0);

  const n = Math.round(L * 0.55);
  for (let i = 0; i < n; i++) {
    const d = -30 + (L + 130) * hash(i, m.treeSeed), s = hash(i, m.treeSeed + 1) < 0.5 ? -1 : 1;
    const e = 7 + 72 * Math.pow(hash(i, m.treeSeed + 2), 1.3);
    const x = m.cx(d) + s * (m.half + e);
    m.trees.push({ x, d, s: 0.75 + 0.8 * hash(i, m.treeSeed + 3), r: hash(i, m.treeSeed + 4) * 6.28 });
  }
  m.trees.sort((a, b) => a.d - b.d);
  return m;
}
export const mapIds = Object.keys(defs);
export const mapInfo = defs;
export { clamp, smooth };
