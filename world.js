// Everything you see of the course: snow, trees, mountains, gates, jumps and rails.
import * as THREE from './three.module.min.js';
import { noise, hash, smooth } from './maps.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);

// joins simple geometries into one, with a colour for each
export function merge(parts) {
  const pos = [], nor = [], col = [], c = new THREE.Color();
  for (const [geo, color, mat] of parts) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    if (mat) g.applyMatrix4(mat);
    c.set(color);
    const p = g.attributes.position, n = g.attributes.normal;
    for (let i = 0; i < p.count; i++) {
      pos.push(p.getX(i), p.getY(i), p.getZ(i)); nor.push(n.getX(i), n.getY(i), n.getZ(i)); col.push(c.r, c.g, c.b);
    }
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return out;
}
const at = (x, y, z, rx = 0, ry = 0, rz = 0, s = 1) =>
  new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), V(s, s, s));

function snowTexture() {
  const n = 256, c = document.createElement('canvas'); c.width = c.height = n;
  const g = c.getContext('2d'), img = g.createImageData(n, n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const groove = 4 * Math.sin(x / n * Math.PI * 2 * 24);          // groomer lines run down the hill
    const v = 244 + groove + (hash(x, y) - 0.5) * 16 + (noise(x / 16, y / 16) - 0.5) * 6;
    const i = (y * n + x) * 4;
    img.data[i] = v - 2; img.data[i + 1] = v; img.data[i + 2] = Math.min(255, v + 4); img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function banner(text, bg = '#d7263d', fg = '#fff') {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 128;
  const g = c.getContext('2d'); g.fillStyle = bg; g.fillRect(0, 0, 1024, 128);
  g.fillStyle = fg; g.font = '800 92px "Segoe UI",system-ui,sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 512, 70);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

export class World {
  constructor(scene, map, low) {
    this.scene = scene; this.map = map; this.group = new THREE.Group(); scene.add(this.group);
    this.chunks = new Map(); this.poles = []; this.moving = new Set();
    const s = map.sky;
    scene.fog = new THREE.Fog(s.fog, 110, low ? 370 : 545);
    this.far = low ? 380 : 560;

    this.hemi = new THREE.HemisphereLight(s.hemi, '#e6ecf3', 1.6);
    this.sun = new THREE.DirectionalLight(s.sun, 2.5);
    this.sunDir = V(...s.sunPos).normalize();
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.setScalar(low ? 1024 : 2048);
    const R = 34; Object.assign(this.sun.shadow.camera, { left: -R, right: R, top: R, bottom: -R, near: 1, far: 220 });
    this.sun.shadow.bias = -0.0006; this.sun.shadow.normalBias = 0.05;
    this.group.add(this.hemi, this.sun, this.sun.target);

    this.snow = new THREE.MeshStandardMaterial({ map: snowTexture(), vertexColors: true, roughness: 0.92, metalness: 0 });
    this.solid = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 });
    this.addSky(s); this.addMountains(s); this.addTrees(low); this.addKickers(); this.addRails(); this.addGates(); this.addArches(); this.addFence();
  }

  h(x, d) { return this.map.height(x, d); }

  addSky(s) {
    const m = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { top: { value: new THREE.Color(s.top) }, low: { value: new THREE.Color(s.low) }, sun: { value: new THREE.Color(s.sun) }, dir: { value: this.sunDir } },
      vertexShader: 'varying vec3 v; void main(){ v=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: `uniform vec3 top,low,sun,dir; varying vec3 v;
        void main(){ vec3 n=normalize(v); float h=clamp(n.y*1.5+.12,0.,1.); vec3 c=mix(low,top,pow(h,.6));
        float d=max(dot(n,dir),0.); c+=sun*(pow(d,900.)*3.+pow(d,24.)*.22+pow(d,5.)*.08);
        gl_FragColor=vec4(c,1.);
        #include <colorspace_fragment>
        }`,
    });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(3400, 32, 20), m);
    this.sky.frustumCulled = false; this.sky.renderOrder = -2;
    this.group.add(this.sky);
  }

  addMountains(s) {
    const A = 320, R = 34, pos = [], col = [], idx = [];
    const rock = new THREE.Color('#5d6b80'), snow = new THREE.Color('#f2f6fb'), haze = new THREE.Color(s.low), low = new THREE.Color(s.fog), c = new THREE.Color();
    const H = (a, r) => {
      const u = Math.cos(a) * 3.2 + 9, w = Math.sin(a) * 3.2 + 9;
      let v = 0, amp = 1, f = 1;
      for (let i = 0; i < 6; i++) { v += amp * (1 - Math.abs(2 * noise(u * f * (1 + r * 0.35) + i * 9, w * f * (1 + r * 0.35) + this.map.treeSeed) - 1)); amp *= 0.5; f *= 2.1; }
      const down = 0.5 + 0.5 * Math.cos(a);                       // lower straight ahead, so the valley opens up
      return Math.pow(v / 1.95, 2.4) * 900 * smooth(0, 0.65, r) * (1.05 - 0.45 * down);
    };
    for (let j = 0; j <= R; j++) for (let i = 0; i <= A; i++) {
      const a = i / A * Math.PI * 2, r = j / R, rad = 950 + 1700 * r, y = H(i === A ? 0 : a, r);
      pos.push(-Math.sin(a) * rad, y - 330, -Math.cos(a) * rad);
      const steep = (Math.abs(H(a + 0.01, r) - y) / 15 + Math.abs(H(a, r + 0.012) - y) / 24) * 0.6, grain = noise(a * 60 + r * 30, r * 90);
      c.copy(snow).lerp(rock, 0.9 * smooth(0.45, 1.15, steep * (0.55 + 0.9 * grain)));
      c.lerp(haze, 0.22 + 0.25 * r);
      c.lerp(low, 0.92 * (1 - smooth(20, 330, y)));                 // the valley floor fades into the haze
      col.push(c.r, c.g, c.b);
      if (i < A && j < R) { const p = j * (A + 1) + i; idx.push(p, p + 1, p + A + 1, p + 1, p + A + 2, p + A + 1); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx); g.computeVertexNormals();
    this.hills = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true, fog: false, side: THREE.DoubleSide }));
    this.hills.frustumCulled = false; this.hills.renderOrder = -1;
    this.group.add(this.hills);
  }

  addTrees(low) {
    const parts = [[new THREE.CylinderGeometry(0.13, 0.2, 1.4, 6), '#4a3626', at(0, 0.5, 0)]];
    for (let i = 0; i < 4; i++) {
      const y = 1.7 + i * 1.15, r = 1.55 - i * 0.33;
      parts.push([new THREE.ConeGeometry(r, 1.9, 8), ['#1f3d2c', '#24472f', '#2a5036', '#2f583b'][i], at(0, y, 0, 0, i, 0)]);
      parts.push([new THREE.ConeGeometry(r * 0.72, 1.05, 8), '#e9f1f7', at(0.05, y + 0.48, 0.03, 0, i, 0)]);
    }
    const geo = merge(parts), seg = 140, groups = {};
    this.map.trees.forEach((t, i) => { if (low && i % 5 < 2 && Math.abs(t.x - this.map.cx(t.d)) > this.map.half + 14) return; (groups[Math.floor(t.d / seg)] ||= []).push(t); });
    const c = new THREE.Color();
    for (const k in groups) {
      const l = groups[k], im = new THREE.InstancedMesh(geo, this.solid, l.length);
      l.forEach((t, i) => {
        im.setMatrixAt(i, at(t.x, this.map.base(t.x, t.d) - 0.15, -t.d, 0, t.r, 0, t.s));
        im.setColorAt(i, c.setScalar(0.85 + 0.3 * hash(i, 77)));
      });
      im.castShadow = true; im.receiveShadow = false; im.computeBoundingSphere();
      this.group.add(im);
    }
  }

  // a grid of snow; xs are the side positions, ds the distances
  grid(xs, ds, h, tint) {
    const pos = [], nor = [], uv = [], col = [], idx = [], m = this.map, e = 0.4, n = V(), w = xs(0).length;
    ds.forEach((d, j) => xs(d).forEach((x, i) => {
      const y = h(x, d);
      pos.push(x, y, -d);
      n.set(-(h(x + e, d) - h(x - e, d)) / (2 * e), 1, (h(x, d + e) - h(x, d - e)) / (2 * e)).normalize();
      nor.push(n.x, n.y, n.z); uv.push(x / 5, d / 5);
      const off = smooth(-1, 5, Math.abs(x - m.cx(d)) - m.half), t = tint ? tint(x, d) : null;
      const b = 0.965 + 0.06 * noise(x * 0.05 + 3, d * 0.05) + off * 0.02;
      if (t) col.push(...t); else col.push(b * (1 - 0.015 * off), b, b * 1.012);
      if (i < w - 1 && j < ds.length - 1) { const p = j * w + i; idx.push(p, p + 1, p + w, p + 1, p + w + 1, p + w); }
    }));
    const g = new THREE.BufferGeometry();
    for (const [k, a, s] of [['position', pos, 3], ['normal', nor, 3], ['uv', uv, 2], ['color', col, 3]]) g.setAttribute(k, new THREE.Float32BufferAttribute(a, s));
    g.setIndex(idx);
    const mesh = new THREE.Mesh(g, this.snow); mesh.receiveShadow = true;
    return mesh;
  }

  chunk(i) {
    const S = 48, m = this.map, U = [];
    for (let k = -22; k <= 22; k++) { const u = k / 22; U.push(Math.sign(u) * (Math.abs(u) * m.half * 1.6 + Math.pow(Math.abs(u), 3.2) * 150)); }
    const ds = []; for (let k = 0; k <= 24; k++) ds.push(i * S + k * S / 24);
    return this.grid(d => { const c = m.cx(d); return U.map(u => c + u); }, ds, (x, d) => m.base(x, d));
  }

  addKickers() {
    for (const k of this.map.kickers) {
      const xs = [], ds = [], W = k.W / 2 + 1.5, lip = k.d + k.L;
      for (let i = 0; i <= 16; i++) xs.push(k.x - W + 2 * W * i / 16);
      for (let d = k.d; d < lip; d += 0.5) ds.push(d);
      ds.push(lip - 0.02, lip + 0.02);
      if (k.T > 0.1) { for (let d = lip + 1; d < k.d + k.len; d += 1.5) ds.push(d); }
      ds.push(k.d + k.len);
      const tint = (x, d) => {
        const edge = Math.abs(Math.abs(x - k.x) - k.W / 2) < 0.35 && d <= lip;
        const line = d > lip - 0.55 && d <= lip && Math.abs(x - k.x) < k.W / 2;
        const land = k.T > 0.1 && Math.abs(d - lip - k.T) < 0.8 && Math.abs(x - k.x) < k.W / 2;
        return edge || line || land ? [0.12, 0.35, 0.85] : d <= lip ? [0.9, 0.94, 1] : [0.96, 0.98, 1];
      };
      const mesh = this.grid(() => xs, ds, (x, d) => this.map.base(x, d) + Math.max(this.map.kick(x, d), 0) + 0.02, tint);
      mesh.castShadow = true;
      this.group.add(mesh);
    }
  }

  addRails() {
    for (const r of this.map.rails) {
      const len = r.d1 - r.d0, y0 = this.map.base(r.x, r.d0) + r.h, y1 = this.map.base(r.x, r.d1) + r.h, L = Math.hypot(len, y1 - y0);
      const parts = r.kind === 'box'
        ? [[new THREE.BoxGeometry(0.75, 0.32, L), '#e2483d', at(0, -0.17, 0)], [new THREE.BoxGeometry(0.6, 0.03, L), '#f5f2ea', at(0, -0.005, 0)]]
        : [[new THREE.CylinderGeometry(0.07, 0.07, L, 10), '#f2b632', at(0, -0.07, 0, Math.PI / 2)]];
      for (let i = 0; i < 4; i++) parts.push([new THREE.BoxGeometry(0.09, r.h, 0.09), '#394150', at(0, -r.h / 2 - 0.1, L * (i / 3 - 0.5) * 0.92)]);
      const mesh = new THREE.Mesh(merge(parts), this.solid);
      mesh.position.set(r.x, (y0 + y1) / 2, -(r.d0 + r.d1) / 2);
      mesh.rotation.x = -Math.atan2(y0 - y1, len);
      mesh.castShadow = mesh.receiveShadow = true;
      this.group.add(mesh);
    }
  }

  addGates() {
    const gs = this.map.gates; if (!gs.length) return;
    const dh = this.map.id === 'utfor', H = dh ? 1.7 : 1.85;
    const pole = merge([[new THREE.CylinderGeometry(0.028, 0.028, H, 7), '#ffffff', at(0, H / 2, 0)]]);
    const per = dh ? 4 : 2, n = gs.length * per;
    this.gatePoles = new THREE.InstancedMesh(pole, this.solid, n);
    this.panels = dh ? new THREE.InstancedMesh(merge([[new THREE.BoxGeometry(1.5, 0.75, 0.02), '#ffffff', at(0, 1.15, 0)]]), this.solid, gs.length * 2) : null;
    this.gateColors = [new THREE.Color('#e01f2f'), new THREE.Color('#1c4fd8')];
    gs.forEach((g, i) => {
      const xs = dh ? [-g.w / 2 - 1.5, -g.w / 2, g.w / 2, g.w / 2 + 1.5] : [-g.w / 2, g.w / 2];
      xs.forEach((o, j) => {
        const id = i * per + j, x = g.x + o;
        this.poles.push({ x, d: g.d, y: this.h(x, g.d) - 0.05, ax: 0, az: 0, v: 0, id });
        this.gatePoles.setMatrixAt(id, at(x, this.h(x, g.d) - 0.05, -g.d));
      });
      if (dh) [-1, 1].forEach((s, j) => { const x = g.x + s * (g.w / 2 + 0.75); this.panels.setMatrixAt(i * 2 + j, at(x, this.h(x, g.d) - 0.05, -g.d)); });
      this.paintGate(i, this.gateColors[g.color]);
    });
    for (const im of [this.gatePoles, this.panels]) if (im) { im.castShadow = true; im.frustumCulled = false; this.group.add(im); }
  }
  paintGate(i, c) {
    const per = this.panels ? 4 : 2;
    for (let j = 0; j < per; j++) this.gatePoles.setColorAt(i * per + j, c);
    if (this.panels) { this.panels.setColorAt(i * 2, c); this.panels.setColorAt(i * 2 + 1, c); this.panels.instanceColor.needsUpdate = true; }
    this.gatePoles.instanceColor.needsUpdate = true;
  }
  resetGates() { this.map.gates.forEach((g, i) => this.paintGate(i, this.gateColors[g.color])); }
  gateDone(i, ok) { this.paintGate(i, new THREE.Color(ok ? '#27b36a' : '#8a8f98')); }

  // slalom poles fold away when the skier hits them
  hitPoles(s) {
    let hit = false;
    for (const p of this.poles) {
      if (Math.abs(p.d - s.d) > 0.7 || Math.abs(p.x - s.x) > 0.55 || p.az > 0.4) continue;
      p.v = 9; this.moving.add(p); hit = true;
    }
    return hit;
  }

  addArches() {
    const m = this.map;
    for (const [d, text, bg] of [[6, 'START', '#1c4fd8'], [m.length, 'MÅL', '#d7263d']]) {
      const cx = m.cx(d), W = Math.min(m.half, 13), y = Math.max(this.h(cx - W, d), this.h(cx + W, d));
      const g = new THREE.Group();
      const legs = new THREE.Mesh(merge([-W, W].map(x => [new THREE.CylinderGeometry(0.28, 0.34, 7.5, 12), '#2b3340', at(x, 3, 0)])), this.solid);
      const b = new THREE.Mesh(new THREE.BoxGeometry(W * 2 + 0.8, W * 0.25, 0.4), new THREE.MeshStandardMaterial({ map: banner(text, bg), roughness: 0.7 }));
      b.position.y = 6.2; legs.castShadow = b.castShadow = true;
      g.add(legs, b); g.position.set(cx, y, -d); this.group.add(g);
    }
  }

  addFence() {
    const m = this.map, n = Math.floor((m.length + 40) / 9), c = new THREE.Color();
    const im = new THREE.InstancedMesh(merge([[new THREE.CylinderGeometry(0.035, 0.035, 1.5, 6), '#ffffff', at(0, 0.75, 0)]]), this.solid, n * 2);
    for (let i = 0; i < n; i++) for (const [j, s] of [[0, -1], [1, 1]]) {
      const d = i * 9, x = m.cx(d) + s * (m.half + 0.8);
      im.setMatrixAt(i * 2 + j, at(x, this.h(x, d) - 0.05, -d)); im.setColorAt(i * 2 + j, c.set(i % 5 ? '#ff7a1a' : '#26324a'));
    }
    im.castShadow = true; im.frustumCulled = false; this.group.add(im);
  }

  update(s, cam, dt) {
    const S = 48, a = Math.floor((s.d - 40) / S), b = Math.floor((s.d + this.far) / S);
    let made = 0;
    for (let i = a; i <= b; i++) if (!this.chunks.has(i) && (made < 2 || this.chunks.size < b - a)) { const c = this.chunk(i); this.chunks.set(i, c); this.group.add(c); made++; }
    for (const [i, c] of this.chunks) if (i < a - 1 || i > b + 1) { this.group.remove(c); c.geometry.dispose(); this.chunks.delete(i); }
    this.sky.position.copy(cam.position);
    this.hills.position.set(cam.position.x, cam.position.y, cam.position.z);
    this.sun.target.position.set(s.x, s.y, -s.d - 12);
    this.sun.position.copy(this.sun.target.position).addScaledVector(this.sunDir, 110);
    for (const p of this.moving) {
      p.v += (-55 * p.az - 5 * p.v) * dt; p.az = Math.min(1.35, p.az + p.v * dt);
      this.gatePoles.setMatrixAt(p.id, at(p.x, p.y, -p.d, -Math.max(0, p.az)));
      if (Math.abs(p.v) < 0.02 && Math.abs(p.az) < 0.01) { p.az = p.v = 0; this.moving.delete(p); }
      this.gatePoles.instanceMatrix.needsUpdate = true;
    }
  }

  dispose() {
    this.scene.remove(this.group);
    this.group.traverse(o => { o.geometry?.dispose(); if (o.isInstancedMesh) o.dispose(); });
    this.snow.map.dispose(); this.sun.shadow.map?.dispose();
  }
}
