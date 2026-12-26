// The skier's body, snow spray and ski tracks.
import * as THREE from './three.module.min.js';
import { merge, fabricNormal } from './world.js?v=2';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0), t1 = V(), t2 = V(), t3 = V();
const ease = (a, b, r, dt) => a + (b - a) * (1 - Math.exp(-r * dt));
const mid = (v, a, b) => Math.max(a, Math.min(b, v));

// the printed top of a ski
function skiTop() {
  const c = document.createElement('canvas'); c.width = 64; c.height = 1024;
  const g = c.getContext('2d'), f = g.createLinearGradient(0, 0, 0, 1024);
  f.addColorStop(0, '#0b8f8a'); f.addColorStop(0.45, '#12242f'); f.addColorStop(1, '#0c1820'); g.fillStyle = f; g.fillRect(0, 0, 64, 1024);
  g.fillStyle = '#f2b632'; g.fillRect(0, 250, 64, 7); g.fillRect(0, 264, 64, 3);
  g.save(); g.translate(33, 860); g.rotate(-Math.PI / 2); g.fillStyle = '#f3f6f8'; g.font = '800 44px "Segoe UI",system-ui,sans-serif'; g.textBaseline = 'middle'; g.fillText('SKIHUB', 0, 0); g.restore();
  g.strokeStyle = '#aab4bd'; g.lineWidth = 3; g.strokeRect(1, 1, 62, 1022);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

export class Rider {
  constructor(scene) {
    this.scene = scene;
    this.root = new THREE.Group(); this.body = new THREE.Group(); this.root.add(this.body); scene.add(this.root);
    const cloth = fabricNormal();
    const mat = (c, r = 0.75, m = 0) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m });
    const fabric = (c, k) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.86, normalMap: cloth, normalScale: new THREE.Vector2(k, k) });
    const jacket = fabric('#c8421f', 0.9), jacket2 = fabric('#23272e', 0.8), pants = fabric('#2a3340', 1), black = mat('#15181d', 0.42), glove = mat('#1b1e23', 0.8), steel = mat('#b9c0c8', 0.3, 0.9), skin = mat('#c98f6b', 0.6);
    const add = (g, m, to = this.body) => { const o = new THREE.Mesh(g, m); o.castShadow = o.receiveShadow = true; to.add(o); return o; };
    // round, slightly wrinkled shapes from a list of [radius, height]
    const lathe = (pts, n = 18) => new THREE.LatheGeometry(new THREE.SplineCurve(pts.map(p => new THREE.Vector2(...p))).getPoints(26), n);
    const limb = (pts, m) => add(lathe(pts), m);

    this.torso = new THREE.Group(); this.body.add(this.torso);
    const shape = [[0.001, -0.1], [0.178, -0.105], [0.19, -0.06], [0.172, 0.05], [0.176, 0.17], [0.196, 0.3], [0.2, 0.39], [0.165, 0.47], [0.09, 0.525], [0.078, 0.57], [0.001, 0.572]];
    const coat = add(lathe(shape, 26), jacket, this.torso); coat.scale.set(1, 1, 0.74);
    const yoke = add(lathe([[0.199, 0.325], [0.205, 0.39], [0.169, 0.474], [0.094, 0.53], [0.083, 0.578]], 26), jacket2, this.torso); yoke.scale.set(1, 1, 0.75);
    const zip = add(new THREE.BoxGeometry(0.012, 0.42, 0.01), black, this.torso); zip.position.set(0, 0.14, -0.137);
    const hood = add(new THREE.SphereGeometry(0.105, 16, 12), jacket2, this.torso); hood.scale.set(1.05, 0.75, 0.6); hood.position.set(0, 0.47, 0.115);
    this.hips = add(new THREE.SphereGeometry(0.17, 18, 14), pants);

    this.head = new THREE.Group(); this.body.add(this.head);
    const shell = new THREE.SphereGeometry(0.142, 28, 20, 0, Math.PI * 2, 0, 1.95), H = this.head;
    const helmet = add(shell, mat('#e9ecef', 0.28), H); helmet.scale.set(0.93, 1.03, 1.14); helmet.rotation.x = 0.16;
    for (const x of [-0.05, 0, 0.05]) { const v = add(new THREE.CapsuleGeometry(0.006, 0.13, 3, 8), black, H); v.position.set(x, 0.135 - Math.abs(x) * 0.25, 0.02); v.rotation.x = Math.PI / 2; }
    add(new THREE.SphereGeometry(0.108, 18, 14), skin, H).position.set(0, -0.035, -0.04);
    const gaiter = add(lathe([[0.088, -0.2], [0.096, -0.13], [0.105, -0.085], [0.096, -0.045]], 20), jacket2, H); gaiter.scale.z = 1.12; gaiter.position.z = -0.03;
    const lens = add(new THREE.SphereGeometry(0.129, 26, 12, Math.PI * 1.17, Math.PI * 0.66, 1.2, 0.56), new THREE.MeshPhysicalMaterial({ color: '#c0541a', roughness: 0.06, metalness: 0.85, clearcoat: 1 }), H); lens.position.set(0, -0.005, -0.04); lens.scale.z = 1.03; lens.material.side = THREE.DoubleSide;
    const strap = add(new THREE.TorusGeometry(0.139, 0.013, 8, 36), black, H); strap.rotation.x = Math.PI / 2 + 0.05; strap.scale.set(0.95, 1.12, 1.5); strap.position.y = 0.012;

    const top = new THREE.MeshPhysicalMaterial({ map: skiTop(), roughness: 0.3, clearcoat: 0.7, clearcoatRoughness: 0.2 }), base = mat('#20262b', 0.4);
    this.sides = [-1, 1].map(s => {
      const ski = new THREE.Group(); this.body.add(ski);
      const g = new THREE.BoxGeometry(0.098, 0.016, 1.8, 4, 1, 36), p = g.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const z = p.getZ(i), f = Math.max(0, (-z - 0.62) / 0.28), b = Math.max(0, (z - 0.7) / 0.2);
        p.setY(i, p.getY(i) + 0.13 * f * f + 0.08 * b * b);
        p.setX(i, p.getX(i) * (0.9 + 0.28 * Math.min(1, Math.abs(z) / 0.7) - 0.8 * f * f * f - 0.55 * b * b * b));
      }
      g.computeVertexNormals();
      const board = add(g, [steel, steel, top, base, steel, steel], ski); board.position.y = 0.01;
      const part = (geo, m, x, y, z, rx = 0) => { const o = add(geo, m, ski); o.position.set(x, y, z); o.rotation.x = rx; return o; };
      part(new THREE.BoxGeometry(0.075, 0.035, 0.09), black, 0, 0.035, -0.2); part(new THREE.BoxGeometry(0.075, 0.06, 0.1), black, 0, 0.045, 0.17); part(new THREE.BoxGeometry(0.05, 0.02, 0.13), steel, 0, 0.03, 0.06);
      part(new THREE.CapsuleGeometry(0.052, 0.19, 5, 14), black, 0, 0.095, -0.02, Math.PI / 2).scale.set(1, 1, 0.95);
      part(new THREE.BoxGeometry(0.088, 0.03, 0.3), base, 0, 0.055, -0.01);
      part(new THREE.CylinderGeometry(0.075, 0.06, 0.23, 16), black, 0, 0.23, 0.03, -0.16);
      for (const [y, z] of [[0.13, -0.09], [0.2, -0.045], [0.275, -0.06]]) part(new THREE.BoxGeometry(0.085, 0.012, 0.02), steel, 0, y, z);
      const pole = new THREE.Mesh(merge([[new THREE.CylinderGeometry(0.0085, 0.006, 1.12, 8).translate(0, -0.5, 0), '#2a3036'], [new THREE.CylinderGeometry(0.0095, 0.0085, 0.34, 8).translate(0, -0.42, 0), '#d8dde2'], [new THREE.CylinderGeometry(0.016, 0.015, 0.13, 8), '#111418'], [new THREE.CylinderGeometry(0.03, 0.045, 0.014, 12).translate(0, -0.98, 0), '#15181d']]), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35, metalness: 0.4 }));
      pole.castShadow = true; this.body.add(pole);
      return {
        s, ski, pole,
        shin: limb([[0.001, -0.53], [0.094, -0.52], [0.098, -0.4], [0.086, -0.15], [0.09, 0.15], [0.084, 0.4], [0.06, 0.52], [0.001, 0.54]], pants),
        thigh: limb([[0.001, -0.56], [0.07, -0.52], [0.09, -0.38], [0.097, -0.05], [0.112, 0.25], [0.108, 0.45], [0.001, 0.56]], pants),
        upper: limb([[0.001, -0.56], [0.06, -0.52], [0.083, -0.38], [0.072, 0], [0.066, 0.35], [0.05, 0.5], [0.001, 0.56]], jacket2),
        fore: limb([[0.001, -0.56], [0.052, -0.5], [0.064, -0.35], [0.059, 0.05], [0.053, 0.35], [0.05, 0.44], [0.001, 0.45]], jacket),
        cuff: add(new THREE.CylinderGeometry(0.049, 0.044, 0.07, 12), glove), hand: add(new THREE.SphereGeometry(0.052, 12, 10), glove),
        handAt: V(s * 0.4, 0.9, -0.4), foot: V(), ankle: V(), pitch: 0, yaw: 0,
      };
    });
    this.crouch = 0; this.pull = 0; this.cross = 0; this.mv = { x: 0, y: 0, tail: 0, spread: 0 }; this.q = new THREE.Quaternion(); this.center = V(); this.first = true;
    this.initSpray(); this.initTracks();
  }

  place(o, a, b) {                                     // puts a limb between two joints
    t1.subVectors(b, a); const l = t1.length();
    o.position.copy(a).addScaledVector(t1, 0.5); o.quaternion.setFromUnitVectors(UP, t1.divideScalar(l || 1)); o.scale.set(1, l, 1);
  }
  joint(a, b, l1, l2, bend, out) {                     // elbow / knee position
    t1.subVectors(b, a); const d = Math.min(t1.length(), l1 + l2 - 0.005) || 0.01; t1.normalize();
    const x = (d * d + l1 * l1 - l2 * l2) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
    t2.copy(bend).addScaledVector(t1, -bend.dot(t1)).normalize();
    return out.copy(a).addScaledVector(t1, x).addScaledVector(t2, h);
  }

  update(s, dt, time) {
    const air = s.mode === 'air', rail = s.mode === 'rail', fallen = s.mode === 'crash', ground = s.mode === 'ground';
    const flipping = air && (Math.abs(s.flipV) > 1.2 || Math.abs(s.tilt) > 0.5), g = s.grab, m = this.mv;
    const fast = Math.min(1, s.speed / 28);
    const wantCrouch = s.holding || (s.tucking && ground) ? 0.95 : fallen ? 0.6 : air ? (g ? 0.98 : flipping ? 0.72 : 0.3) : rail ? 0.5 : s.done ? 0.12 : 0.3 + fast * 0.22 + s.land * 1.6 * s.impact + s.edge * 0.16;
    this.crouch = ease(this.crouch, Math.min(1, wantCrouch), s.land > 0 ? 22 : 9, dt);
    this.pull = ease(this.pull, air && g ? 1 : flipping ? 0.7 : 0, 9, dt);
    this.cross = ease(this.cross, g === 'mute' || g === 'japan' ? 1 : 0, 9, dt);
    m.x = ease(m.x, air ? s.twX : 0, 9, dt); m.y = ease(m.y, air ? s.twY : 0, 9, dt);
    m.tail = ease(m.tail, g === 'tail' ? 1 : 0, 9, dt);
    m.spread = ease(m.spread, air && !g ? 1 : 0, 6, dt);
    const c = this.crouch, tuck = (s.holding || s.tucking) && ground ? 1 : 0;
    this.tuck = ease(this.tuck || 0, tuck, 8, dt);
    const bump = ground ? Math.sin(time * 31) * 0.008 * fast + Math.sin(time * 17) * 0.006 * fast : 0;
    const sw = Math.cos(s.off) < 0 ? -1 : 1, lean = ground ? s.lean * sw : 0;

    // hips move into the turn while the shoulders stay over the outside ski
    const hip = V(lean * 0.1, 0.93 - c * 0.42 + bump, 0.05 + c * 0.24);
    const fold = 0.28 + c * 0.72 + this.tuck * 0.25 - (s.done ? 0.2 : 0) - m.y * 0.15;
    const roll = -lean * 0.55 - m.x * 0.2;
    const chest = hip.clone().add(V(Math.sin(roll) * 0.42, Math.cos(fold) * 0.46, -Math.sin(fold) * 0.46));
    this.hips.position.copy(hip); this.hips.scale.set(1.04, 0.92, 0.84);
    const spine = V().subVectors(chest, hip).normalize();
    const twist = air ? mid(s.spinV * 0.07, -0.45, 0.45) : -s.steer * 0.2 * sw;      // shoulders lead the spin
    this.torso.position.copy(hip); this.torso.quaternion.setFromUnitVectors(UP, spine).multiply(new THREE.Quaternion().setFromAxisAngle(UP, -twist));
    this.head.position.copy(chest).addScaledVector(spine, 0.2).add(V(0, 0.055, -0.035));
    this.head.rotation.set(-0.05 - this.tuck * 0.1 + (s.flipV > 1 ? 0.5 : 0), air ? mid(-s.spinV * 0.14, -0.8, 0.8) : (sw < 0 ? 1.0 : -s.steer * 0.25), -roll * 0.6);

    for (const L of this.sides) {
      const e = L.s, wide = 0.15 + s.edge * 0.07 + (rail ? 0.1 : 0) + m.spread * 0.05 + (s.buttering ? 0.06 : 0);
      const lead = -s.steer * e * 0.11 * s.edge;                           // inside ski a bit ahead
      const drift = Math.sin(time * 3.1 + e * 1.3) * 0.06 * m.spread;      // legs are never quite still in the air
      L.foot.set(e * wide * (1 - this.cross * 0.55) + m.x * 0.12, this.pull * (0.25 + 0.05 * e * this.cross) + Math.max(0, m.x * e) * 0.1, lead + this.pull * 0.06 - m.y * 0.16 + drift * 0.8);
      // keep both skis on the snow when the body leans into the turn
      if (ground) L.foot.y += mid(e * wide * Math.tan(s.lean) * sw, -0.2, 0.24) + Math.sin(time * 26 + e) * 0.006 * fast;
      const plow = ground ? s.brake * 0.42 : 0;
      if (plow) L.foot.x += e * plow * 0.35;
      L.pitch = ease(L.pitch, this.pull * 0.14 * (1 - m.tail) - m.tail * 0.75 + m.y * 0.5 + drift + (air && !g ? mid(s.vy * 0.018, -0.12, 0.14) : 0), 16, dt);
      L.yaw = ease(L.yaw, e * plow + this.cross * e * 0.46 - m.x * 0.6 - e * m.spread * 0.05 + (air ? mid(s.spinV * 0.02, -0.12, 0.12) : 0), 16, dt);
      L.ski.position.copy(L.foot); L.ski.rotation.set(L.pitch, L.yaw, -e * plow * 0.5 - m.x * 0.25);
      L.ski.updateMatrix();
    }
    for (const L of this.sides) {
      const e = L.s, ankle = L.ankle.set(0, 0.31, 0.01).applyMatrix4(L.ski.matrix), hipJ = hip.clone().add(V(e * 0.09, -0.04, 0)), knee = V();
      this.joint(ankle, hipJ, 0.37, 0.43, V(e * 0.13 + lean * 0.45 + m.x * 0.2, 0.1, -1), knee);
      this.place(L.shin, ankle, knee); this.place(L.thigh, knee, hipJ);

      const sh = V(e * 0.185, 0.4, 0).applyQuaternion(this.torso.quaternion).add(hip);
      const want = V(e * (0.42 + s.edge * 0.08) + lean * 0.1, hip.y + 0.18 + s.steer * e * 0.1, chest.z - 0.22);
      if (this.tuck > 0.01) want.lerp(V(e * 0.09, chest.y - 0.04, chest.z - 0.36), this.tuck);
      if (air && !g) want.set(e * (0.52 - Math.min(0.2, Math.abs(s.spinV) * 0.04)), chest.y + 0.05 + 0.1 * Math.sin(time * 5 + e), chest.z - 0.12);
      if (rail) want.set(e * 0.55, chest.y + 0.1 * Math.sin(time * 9) * e + 0.02, chest.z - 0.05);
      if (s.done && !fallen) want.set(e * 0.42, chest.y + 0.52, chest.z - 0.05);
      if (fallen) want.set(e * 0.6, chest.y + 0.2 * Math.sin(time * 14 + e), chest.z);
      if (g) {
        // the grabbing hand follows a point on the ski itself, so it stays on when the ski moves
        const [hand, ski, x, z] = { safety: [1, 1, 0.055, -0.06], mute: [1, 0, 0.05, -0.33], japan: [-1, 0, -0.055, 0.3], tail: [1, 1, 0.04, 0.74] }[g];
        if (hand === e) want.set(x, 0.03, z).applyMatrix4(this.sides[ski].ski.matrix);
        else want.set(e * 0.6, chest.y + 0.28, chest.z + 0.12);
      }
      L.handAt.lerp(want, 1 - Math.exp(-15 * dt));
      const reach = t3.subVectors(L.handAt, sh); if (reach.length() > 0.62) L.handAt.copy(sh).addScaledVector(reach.normalize(), 0.62);
      const elbow = V(); this.joint(sh, L.handAt, 0.31, 0.315, V(e * 0.8, -0.6, 0.5), elbow);
      this.place(L.upper, sh, elbow); this.place(L.fore, elbow, L.handAt);
      L.hand.position.copy(L.handAt); L.hand.quaternion.copy(L.fore.quaternion); L.hand.scale.set(0.95, 1.25, 0.8);
      L.cuff.position.copy(L.handAt).lerp(elbow, 0.2); L.cuff.quaternion.copy(L.fore.quaternion);
      L.pole.position.copy(L.handAt);
      L.pole.rotation.set(-0.75 - this.tuck * 0.75 - (air ? 0.35 : 0) - fast * 0.25 + (s.done ? 2.6 : 0), 0, e * 0.16 * (1 - this.tuck));
    }

    // whole-body rotation: travel direction, spin, cork and flip
    const travel = air ? Math.atan2(s.vx, Math.max(0.5, s.vd)) : s.a;
    const yaw = new THREE.Quaternion().setFromAxisAngle(UP, -(travel + s.off + (air ? s.spin : 0)));
    const align = new THREE.Quaternion();
    if (!air) align.setFromUnitVectors(UP, t1.set(s.nx * 0.9, s.ny, -s.nd * 0.9).normalize());
    else { const p = mid(Math.atan2(s.vy, Math.max(4, s.vd)), -0.5, 0.4) * 0.45; align.setFromAxisAngle(t1.set(Math.cos(travel), 0, Math.sin(travel)), p); }
    const flipQ = new THREE.Quaternion().setFromEuler(new THREE.Euler(fallen ? s.crashSpin : s.flip, 0, 0));
    const sg = Math.sign(s.tilt) || 1;
    if (air && s.axis === 'flat') t1.set(-sg, 0, 0); else if (air && s.axis === 'bio') t1.set(sg * 0.8, 0, -0.6); else t1.set(0, 0, 1);
    const leanQ = new THREE.Quaternion().setFromAxisAngle(t1, -(air ? s.tilt : s.lean * sw));
    if (s.buttering) leanQ.multiply(new THREE.Quaternion().setFromAxisAngle(t1.set(1, 0, 0), -0.2));   // weight on the tips
    if (rail) align.identity();
    const Q = align.multiply(yaw).multiply(leanQ).multiply(flipQ);
    if (this.first) this.q.copy(Q); else this.q.slerp(Q, 1 - Math.exp(-(air || fallen ? 40 : 16) * dt));
    const com = 0.85, upv = t2.copy(UP).applyQuaternion(this.q).multiplyScalar(com);
    this.free = ease(this.free || 0, air || fallen ? 1 : 0, 10, dt);
    const pos = V(s.x, s.y + 0.015, -s.d);
    if (fallen) pos.y -= 0.45;
    this.center.copy(pos).add(upv).lerp(t3.copy(pos).setY(pos.y + com), this.free);
    this.root.position.copy(this.center); this.root.quaternion.copy(this.q); this.body.position.y = -com;
    this.first = false;
    this.spray(s, dt); this.track(s);
  }

  initSpray() {
    const n = this.N = 700, g = new THREE.BufferGeometry();
    this.sp = { pos: new Float32Array(n * 3), vel: new Float32Array(n * 3), life: new Float32Array(n), a: new Float32Array(n), size: new Float32Array(n), i: 0, acc: 0 };
    g.setAttribute('position', new THREE.BufferAttribute(this.sp.pos, 3)); g.setAttribute('a', new THREE.BufferAttribute(this.sp.a, 1)); g.setAttribute('size', new THREE.BufferAttribute(this.sp.size, 1));
    this.spMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { k: { value: 600 } },
      vertexShader: 'attribute float a,size; uniform float k; varying float o; void main(){ o=a; vec4 p=modelViewMatrix*vec4(position,1.); gl_PointSize=min(90.,size*k/-p.z); gl_Position=projectionMatrix*p; }',
      fragmentShader: 'varying float o; void main(){ float r=length(gl_PointCoord-.5)*2.; float m=smoothstep(1.,.1,r)*o; if(m<.01) discard; gl_FragColor=vec4(.96,.98,1.,m); }',
    });
    this.points = new THREE.Points(g, this.spMat); this.points.frustumCulled = false; this.scene.add(this.points);
  }
  puff(x, y, z, vx, vy, vz, size, life) {
    const p = this.sp, i = p.i = (p.i + 1) % this.N;
    p.pos.set([x, y, z], i * 3); p.vel.set([vx, vy, vz], i * 3); p.life[i] = life; p.a[i] = 0.6; p.size[i] = size;
  }
  burst(s, k) {
    for (let i = 0; i < 60 * k + 12; i++) {
      const a = Math.random() * 6.28, r = Math.random() * 4 * (0.4 + k);
      this.puff(s.x + Math.cos(a) * 0.4, s.y + 0.1, -s.d + Math.sin(a) * 0.4, s.vx * 0.5 + Math.cos(a) * r, 0.8 + Math.random() * 3 * k, -s.vd * 0.5 + Math.sin(a) * r, 0.16 + Math.random() * 0.25, 0.5 + Math.random() * 0.6);
    }
  }
  spray(s, dt) {
    const p = this.sp;
    if (s.mode === 'ground' && s.speed > 3) {
      p.acc += dt * (10 + s.slip * 55 + s.edge * s.speed * 6 + s.brake * s.speed * 14);
      const out = -Math.sign(s.steer || 1);
      while (p.acc > 1) {
        p.acc--;
        const b = s.brake > 0.3 ? (Math.random() < 0.5 ? -1 : 1) : out, q = 1 + s.speed * 0.09;
        this.puff(s.x + b * 0.25 + (Math.random() - 0.5) * 0.3, s.y + 0.05, -s.d + Math.random() * 0.9, s.vx * 0.45 + b * Math.random() * q * 1.8, 0.4 + Math.random() * q * 1.1, -s.vd * 0.45, 0.05 + Math.random() * 0.15, 0.35 + Math.random() * 0.5);
      }
    }
    if (s.mode === 'crash' && s.speed > 2 && Math.random() < 0.7) this.burst(s, 0.05);
    for (let i = 0; i < this.N; i++) {
      if (p.life[i] <= 0) { p.a[i] = 0; continue; }
      p.life[i] -= dt; p.vel[i * 3 + 1] -= 7 * dt;
      const k = Math.exp(-1.6 * dt);
      for (let j = 0; j < 3; j++) { p.vel[i * 3 + j] *= k; p.pos[i * 3 + j] += p.vel[i * 3 + j] * dt; }
      p.a[i] = Math.min(0.6, p.life[i] * 1.3); p.size[i] += dt * 0.35;
    }
    for (const k of ['position', 'a', 'size']) this.points.geometry.attributes[k].needsUpdate = true;
  }

  initTracks() {
    const n = this.T = 420, g = new THREE.BufferGeometry();
    this.tp = new Float32Array(n * 4 * 3 * 2); this.ti = 0; this.lastT = null;
    g.setAttribute('position', new THREE.BufferAttribute(this.tp, 3));
    const idx = []; for (let i = 0; i < n * 2; i++) { const o = i * 4; idx.push(o, o + 2, o + 1, o + 1, o + 2, o + 3); }
    g.setIndex(idx);
    this.tracks = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: '#7f9cc4', transparent: true, opacity: 0.32, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    this.tracks.frustumCulled = false; this.scene.add(this.tracks);
  }
  track(s) {
    if (s.mode !== 'ground') { this.lastT = null; return; }
    const w = 0.04 + Math.min(0.06, s.slip * 0.012), cx = Math.cos(s.a), sx = Math.sin(s.a), now = [];
    for (const e of [-1, 1]) for (const o of [-w, w]) {
      const k = e * 0.16 + o, x = s.x + cx * k, d = s.d - sx * k;
      now.push(x, s.map.height(x, d) + 0.03, -d);
    }
    if (this.lastT) {
      const l = this.lastT;
      if (Math.hypot(now[0] - l[0], now[2] - l[2]) < 0.55) return;
      for (const e of [0, 1]) {
        const o = (this.ti * 2 + e) * 12;
        this.tp.set(l.slice(e * 6, e * 6 + 6), o); this.tp.set(now.slice(e * 6, e * 6 + 6), o + 6);
      }
      this.ti = (this.ti + 1) % this.T; this.tracks.geometry.attributes.position.needsUpdate = true;
    }
    this.lastT = now;
  }
  clear() { this.tp.fill(0); this.tracks.geometry.attributes.position.needsUpdate = true; this.lastT = null; this.sp.life.fill(0); this.first = true; }
}
