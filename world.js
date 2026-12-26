// Everything you see of the course: snow, trees, mountains, gates, jumps and rails.
import * as THREE from './three.module.min.js';
import { noise, hash, smooth } from './maps.js?v=2';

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
// a height function that repeats becomes a normal map
function normalMap(n, h, k) {
  const c = document.createElement('canvas'); c.width = c.height = n;
  const g = c.getContext('2d'), img = g.createImageData(n, n), H = new Float32Array(n * n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) H[y * n + x] = h(x / n, y / n);
  const q = (x, y) => H[((y + n) % n) * n + (x + n) % n];
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const a = (q(x - 1, y) - q(x + 1, y)) * k, b = (q(x, y + 1) - q(x, y - 1)) * k, l = Math.hypot(a, b, 1), i = (y * n + x) * 4;
    img.data[i] = 127.5 + a / l * 127.5; img.data[i + 1] = 127.5 + b / l * 127.5; img.data[i + 2] = 127.5 + 127.5 / l; img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
  return t;
}
// noise that repeats after p cells
const tile = (u, v, p, s) => {
  const x = u * p, y = v * p, i = Math.floor(x), j = Math.floor(y), a = smooth(0, 1, x - i), b = smooth(0, 1, y - j);
  const r = (m, n) => hash((m % p) + s * 31, (n % p) + s * 17);
  return (r(i, j) * (1 - a) + r(i + 1, j) * a) * (1 - b) + (r(i, j + 1) * (1 - a) + r(i + 1, j + 1) * a) * b;
};
export const fabricNormal = () => { const t = normalMap(128, (u, v) => tile(u, v, 4, 1) * 1.0 + tile(u, v, 9, 2) * 0.45 + tile(u, v, 64, 3) * 0.04, 5); t.repeat.set(2, 1.5); return t; };
const snowNormal = () => normalMap(512, (u, v) => {
  const ridge = Math.pow(0.5 + 0.5 * Math.sin(u * Math.PI * 2 * 24 + tile(u, v, 6, 4) * 0.8), 0.7) * (0.55 + 0.45 * tile(u, v, 14, 5));
  return ridge * 0.42 + tile(u, v, 5, 6) * 1.2 + tile(u, v, 40, 7) * 0.28 + tile(u, v, 170, 8) * 0.13;
}, 2.6);
const at = (x, y, z, rx = 0, ry = 0, rz = 0, s = 1) =>
  new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), V(s, s, s));

function snowTexture() {
  const n = 256, c = document.createElement('canvas'); c.width = c.height = n;
  const g = c.getContext('2d'), img = g.createImageData(n, n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const groove = 2 * Math.sin(x / n * Math.PI * 2 * 24);          // groomer lines run down the hill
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
  constructor(scene, map, low, renderer) {
    this.scene = scene; this.map = map; this.group = new THREE.Group(); scene.add(this.group);
    this.chunks = new Map(); this.poles = []; this.moving = new Set();
    const s = map.sky;
    scene.fog = new THREE.Fog(s.fog, 110, low ? 370 : 545);
    this.far = low ? 380 : 560;

    this.hemi = new THREE.HemisphereLight(s.hemi, '#cfdcec', 0.75);
    this.sun = new THREE.DirectionalLight(s.sun, 3.1);
    this.sunDir = V(...s.sunPos).normalize();
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.setScalar(low ? 1024 : 2048);
    const R = 26; Object.assign(this.sun.shadow.camera, { left: -R, right: R, top: R, bottom: -R, near: 1, far: 220 });
    this.sun.shadow.bias = -0.0006; this.sun.shadow.normalBias = 0.05;
    this.group.add(this.hemi, this.sun, this.sun.target);

    this.snow = new THREE.MeshStandardMaterial({ map: snowTexture(), normalMap: snowNormal(), normalScale: new THREE.Vector2(0.55, 0.55), vertexColors: true, roughness: 0.82, metalness: 0 });
    // tiny ice crystals that glint as you move past
    this.snow.onBeforeCompile = q => {
      q.vertexShader = q.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;').replace('#include <project_vertex>', '#include <project_vertex>\nvW=(modelMatrix*vec4(transformed,1.)).xyz;');
      q.fragmentShader = q.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vW; float h2(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }')
        .replace('#include <opaque_fragment>', `vec2 gc=floor(mod(vW.xz,97.)*45.); float gd=distance(vW,cameraPosition);
          float tw=h2(gc+floor(dot(normalize(cameraPosition-vW),vec3(37.,11.,53.))*6.));
          outgoingLight+=vec3(1.,.97,.92)*step(.9975,tw)*smoothstep(17.,3.,gd)*.9*smoothstep(.35,.8,outgoingLight.g);
          #include <opaque_fragment>`);
    };
    this.solid = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 });
    this.addSky(s); if (renderer) this.addReflections(renderer); this.addMountains(s); this.addTrees(low); this.addKickers(); this.addRails(); this.addGates(); this.addArches(); this.addFence();
  }

  h(x, d) { return this.map.height(x, d); }

  addSky(s) {
    const m = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { top: { value: new THREE.Color(s.top) }, low: { value: new THREE.Color(s.low) }, sun: { value: new THREE.Color(s.sun) }, dir: { value: this.sunDir } },
      vertexShader: 'varying vec3 v; void main(){ v=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: `uniform vec3 top,low,sun,dir; varying vec3 v;
        float h1(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
        float ns(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h1(i),h1(i+vec2(1,0)),f.x),mix(h1(i+vec2(0,1)),h1(i+vec2(1,1)),f.x),f.y); }
        float fb(vec2 p){ float a=.5,r=0.; for(int i=0;i<5;i++){ r+=a*ns(p); p=p*2.03+7.1; a*=.5; } return r; }
        void main(){ vec3 n=normalize(v); float h=clamp(n.y*1.5+.12,0.,1.); vec3 c=mix(low,top,pow(h,.6));
        float d=max(dot(n,dir),0.); c+=sun*(pow(d,900.)*3.+pow(d,24.)*.22+pow(d,5.)*.08);
        if(n.y>.02){ vec2 u=n.xz/(n.y+.12); float q=fb(u*vec2(.9,2.2)+fb(u*1.3)*1.4); q=smoothstep(.48,.86,q)*smoothstep(.02,.22,n.y); c=mix(c,mix(vec3(1.),sun,.35)*(.92+.25*pow(d,4.)),q*.62); }
        gl_FragColor=vec4(c,1.);
        #include <colorspace_fragment>
        }`,
    });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(3400, 32, 20), m);
    this.sky.frustumCulled = false; this.sky.renderOrder = -2;
    this.group.add(this.sky);
  }

  // the sky and snow light everything from all sides and show up in goggles and skis
  addReflections(renderer) {
    const sc = new THREE.Scene(), dome = new THREE.Mesh(new THREE.SphereGeometry(50, 32, 20), this.sky.material);
    const floor = new THREE.Mesh(new THREE.CircleGeometry(49, 32), new THREE.MeshBasicMaterial({ color: '#c9d6e6' })); floor.rotation.x = -Math.PI / 2; floor.position.y = -3;
    sc.add(dome, floor);
    const gen = new THREE.PMREMGenerator(renderer); this.env = gen.fromScene(sc, 0.02); gen.dispose(); dome.geometry.dispose(); floor.geometry.dispose(); floor.material.dispose();
    this.scene.environment = this.env.texture; this.scene.environmentIntensity = 0.55;
  }

  addMountains(s) {
    const A = 540, R = 84, pos = [], idx = [], seed = this.map.treeSeed;
    const ridge = (x, y, n) => { let v = 0, a = 1, f = 1, w = 1; for (let i = 0; i < n; i++) { let k = 1 - Math.abs(2 * noise(x * f + i * 19, y * f + seed) - 1); k *= k * w; w = Math.min(1, k * 1.7); v += k * a; a *= 0.5; f *= 2.07; } return v; };
    const H = (a, r) => {
      const rad = 950 + 2100 * r, x = Math.sin(a) * rad / 620 + 9, y = Math.cos(a) * rad / 620 + 9;
      const down = 0.5 + 0.5 * Math.cos(a);                       // lower straight ahead, so the valley opens up
      return (ridge(x, y, 7) * 450 + noise(x * 0.6, y * 0.6 + 5) * 260) * smooth(0, 0.75, r) * (1.1 - 0.35 * down);
    };
    for (let j = 0; j <= R; j++) for (let i = 0; i <= A; i++) {
      const a = (i === A ? 0 : i) / A * Math.PI * 2, r = j / R, rad = 950 + 2100 * r;
      pos.push(-Math.sin(a) * rad, H(a, r) - 330, -Math.cos(a) * rad);
      if (i < A && j < R) { const p = j * (A + 1) + i; idx.push(p, p + 1, p + A + 1, p + 1, p + A + 2, p + A + 1); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    // snow lies where it is flat enough, rock shows on the steep faces, and the air turns distant peaks blue
    const m = new THREE.ShaderMaterial({
      side: THREE.DoubleSide, fog: false,
      uniforms: { haze: { value: new THREE.Color(s.low) }, fogC: { value: new THREE.Color(s.fog) }, sun: { value: new THREE.Color(s.sun) }, amb: { value: new THREE.Color(s.top) }, dir: { value: this.sunDir } },
      vertexShader: 'varying vec3 p,n; void main(){ p=position; n=normal; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: `uniform vec3 haze,fogC,sun,amb,dir; varying vec3 p,n;
        float h1(vec3 q){ q=fract(q*.3183+.1); q*=17.; return fract(q.x*q.y*q.z*(q.x+q.y+q.z)); }
        float ns(vec3 x){ vec3 i=floor(x),f=fract(x); f=f*f*(3.-2.*f);
          return mix(mix(mix(h1(i),h1(i+vec3(1,0,0)),f.x),mix(h1(i+vec3(0,1,0)),h1(i+vec3(1,1,0)),f.x),f.y),mix(mix(h1(i+vec3(0,0,1)),h1(i+vec3(1,0,1)),f.x),mix(h1(i+vec3(0,1,1)),h1(i+vec3(1,1,1)),f.x),f.y),f.z); }
        float fb(vec3 q){ return ns(q)*.5+ns(q*2.1)*.27+ns(q*4.3)*.15+ns(q*8.9)*.08; }
        void main(){
          vec3 N=normalize(n); if(N.y<0.) N=-N;
          float a=fb(p*.016),b=fb(p*.016+31.),e=fb(vec3(p.x,p.y*.35,p.z)*.045);
          N=normalize(N+vec3(a-.5,0.,b-.5)*.75);
          float y=p.y+330.;
          float snow=smoothstep(.5,.68,N.y+(e-.5)*.55+smoothstep(100.,700.,y)*.1);
          vec3 rock=mix(vec3(.10,.105,.12),vec3(.25,.24,.24),e);
          float wood=(1.-smoothstep(120.,230.,y+(a-.5)*160.))*smoothstep(.35,.55,fb(p*.05));
          vec3 c=mix(rock,vec3(.88,.92,.97),snow); c=mix(c,vec3(.035,.06,.055),wood*.8);
          float l=max(dot(N,dir),0.);
          c*=sun*l*1.25+mix(amb,vec3(.5,.62,.85),.6)*(.34+.22*N.y);
          float far=smoothstep(900.,3300.,length(p.xz));
          c=mix(c,mix(haze,amb,.25),.16+.38*far);
          c=mix(c,fogC,.94*(1.-smoothstep(10.,250.,y)));
          gl_FragColor=vec4(c,1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.hills = new THREE.Mesh(g, m);
    this.hills.frustumCulled = false; this.hills.renderOrder = -1;
    this.group.add(this.hills);
  }
  spruce(layers, arms) {
    const pos = [], col = [], c = new THREE.Color(), green = new THREE.Color('#1d3526'), dark = new THREE.Color('#0f1d16'), white = new THREE.Color('#eaf1f7');
    const tri = (...v) => { for (const [p, k] of v) { pos.push(...p); col.push(k.r, k.g, k.b); } };
    const bark = new THREE.Color('#3b2c22');
    for (let i = 0; i < 6; i++) { const a = i / 6 * 6.283, b = (i + 1) / 6 * 6.283, P = (q, r, y) => [Math.cos(q) * r, y, Math.sin(q) * r]; tri([P(a, 0.17, -0.4), bark], [P(a, 0.06, 4), bark], [P(b, 0.17, -0.4), bark]); }
    for (let l = 0; l < layers; l++) {
      const f = l / (layers - 1), y = 1.0 + f * 4.6, r = 1.6 * Math.pow(1 - f, 0.85) + 0.17, up = [0, y + 0.55 + 0.35 * (1 - f), 0], n = Math.max(6, Math.round(arms * (1 - f * 0.45)));
      const rim = [];
      for (let i = 0; i < n * 2; i++) {
        const tip = i % 2 === 0, a = (i + (hash(i, l * 7) - 0.5) * 0.7) / (n * 2) * 6.283 + l * 1.7, q = r * (tip ? 0.85 + 0.35 * hash(i, l + 40) : 0.42);
        rim.push([[Math.cos(a) * q, y - (tip ? 0.32 * (1 - f * 0.5) + 0.12 * hash(l, i) : 0.02), Math.sin(a) * q], tip]);
      }
      for (let i = 0; i < rim.length; i++) {
        const [p, pt] = rim[i], [q, qt] = rim[(i + 1) % rim.length], w = hash(i >> 1, l * 3 + 9);
        const cu = c.clone().copy(green).lerp(white, 0.25), cs = c.clone().copy(green).lerp(white, w > 0.42 ? 0.92 : 0.18), ci = dark.clone().lerp(green, 0.5);
        tri([up, cu], [q, qt ? cs : ci], [p, pt ? cs : ci]);                                  // top of the branch
        const mid = [0, y - 0.12, 0]; tri([mid, dark], [p, dark], [q, dark]);                 // shaded underside
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.computeVertexNormals();
    return g;
  }

  addTrees(low) {
    const geo = this.spruce(low ? 7 : 9, low ? 9 : 13), seg = 140, groups = {};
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
    this.snow.map.dispose(); this.snow.normalMap.dispose(); this.env?.dispose(); this.sun.shadow.map?.dispose();
  }
}
