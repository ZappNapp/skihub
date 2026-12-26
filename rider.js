// The skier's body, snow spray and ski tracks.
import * as THREE from './three.module.min.js';
import { merge } from './world.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0), t1 = V(), t2 = V(), t3 = V();
const ease = (a, b, r, dt) => a + (b - a) * (1 - Math.exp(-r * dt));

export class Rider {
  constructor(scene) {
    this.scene = scene;
    this.root = new THREE.Group(); this.body = new THREE.Group(); this.root.add(this.body); scene.add(this.root);
    const mat = (c, r = 0.75, m = 0) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m });
    const jacket = mat('#e4572e'), pants = mat('#22304a'), black = mat('#14171d', 0.5), glove = mat('#1b1f27'), skin = mat('#d9a077');
    const add = (g, m) => { const o = new THREE.Mesh(g, m); o.castShadow = true; this.body.add(o); return o; };
    const limb = (r0, r1, m) => add(new THREE.CapsuleGeometry((r0 + r1) / 2, 1, 4, 10), m);
    this.torso = add(new THREE.SphereGeometry(1, 18, 14), jacket);
    this.belly = add(new THREE.SphereGeometry(1, 16, 12), jacket);
    this.hips = add(new THREE.SphereGeometry(0.165, 14, 12), pants);
    this.head = new THREE.Group(); this.body.add(this.head);
    const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.145, 20, 16), mat('#f4f5f7', 0.3)); helmet.scale.set(0.95, 1.02, 1.12);
    const face = new THREE.Mesh(new THREE.SphereGeometry(0.115, 14, 12), skin); face.position.set(0, -0.045, -0.045);
    const gog = new THREE.Mesh(new THREE.SphereGeometry(0.128, 18, 10, 0, Math.PI * 2, 1.15, 0.65), new THREE.MeshStandardMaterial({ color: '#ff8c2b', roughness: 0.1, metalness: 0.7 })); gog.position.set(0, 0, -0.045);
    this.head.add(helmet, face, gog); this.head.children.forEach(o => { o.castShadow = true; });
    this.sides = [-1, 1].map(s => {
      const ski = new THREE.Group(); this.body.add(ski);
      const g = new THREE.BoxGeometry(0.1, 0.022, 1.78, 2, 1, 20), p = g.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const z = p.getZ(i), f = Math.max(0, (-z - 0.62) / 0.27), b = Math.max(0, (z - 0.7) / 0.19);
        p.setY(i, p.getY(i) + 0.13 * f * f + 0.07 * b * b);
        p.setX(i, p.getX(i) * (1 + 0.22 * Math.min(1, Math.abs(z) / 0.7) - 0.75 * f * f));
      }
      g.computeVertexNormals();
      const board = new THREE.Mesh(g, mat('#13b5a6', 0.35)), boot = new THREE.Mesh(new THREE.BoxGeometry(0.115, 0.2, 0.3), black), cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.07, 0.2, 10), black);
      board.position.y = 0.011; boot.position.set(0, 0.12, -0.01); cuff.position.set(0, 0.27, 0.02); cuff.rotation.x = -0.2;
      ski.add(board, boot, cuff); ski.children.forEach(o => { o.castShadow = true; });
      const pole = new THREE.Mesh(merge([[new THREE.CylinderGeometry(0.009, 0.006, 1.12, 6).translate(0, -0.5, 0), '#c9ced8'], [new THREE.CylinderGeometry(0.04, 0.04, 0.012, 8).translate(0, -0.98, 0), '#14171d']]), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4 }));
      pole.castShadow = true; this.body.add(pole);
      return { s, ski, pole, shin: limb(0.075, 0.075, pants), thigh: limb(0.095, 0.095, pants), upper: limb(0.062, 0.062, jacket), fore: limb(0.053, 0.053, jacket), hand: add(new THREE.SphereGeometry(0.062, 10, 8), glove), handAt: V(s * 0.4, 0.9, -0.4), foot: V() };
    });
    this.crouch = 0; this.pull = 0; this.cross = 0; this.q = new THREE.Quaternion(); this.center = V(); this.first = true;
    this.initSpray(); this.initTracks();
  }

  place(o, a, b) {                                     // puts a limb between two joints
    t1.subVectors(b, a); const l = t1.length();
    o.position.copy(a).addScaledVector(t1, 0.5); o.quaternion.setFromUnitVectors(UP, t1.divideScalar(l || 1)); o.scale.set(1, l / 1.15, 1);
  }
  joint(a, b, l1, l2, bend, out) {                     // elbow / knee position
    t1.subVectors(b, a); const d = Math.min(t1.length(), l1 + l2 - 0.005) || 0.01; t1.normalize();
    const x = (d * d + l1 * l1 - l2 * l2) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
    t2.copy(bend).addScaledVector(t1, -bend.dot(t1)).normalize();
    return out.copy(a).addScaledVector(t1, x).addScaledVector(t2, h);
  }

  update(s, dt, time) {
    const air = s.mode === 'air', rail = s.mode === 'rail', fallen = s.mode === 'crash';
    const flipping = air && (Math.abs(s.flipV) > 1.2 || Math.abs(s.tilt) > 0.5);
    const fast = Math.min(1, s.speed / 28);
    const wantCrouch = s.holding || (s.tucking && s.mode === 'ground') ? 0.95 : fallen ? 0.6 : air ? (s.grab ? 0.95 : flipping ? 0.8 : 0.3) : rail ? 0.5 : s.done ? 0.12 : 0.3 + fast * 0.22 + s.land * 1.6 * s.impact + s.edge * 0.12;
    this.crouch = ease(this.crouch, Math.min(1, wantCrouch), s.land > 0 ? 22 : 9, dt);
    this.pull = ease(this.pull, air && (s.grab || flipping) ? 1 : 0, 9, dt);
    this.cross = ease(this.cross, s.grab === 'mute' || s.grab === 'japan' ? 1 : 0, 9, dt);
    const c = this.crouch, tuck = (s.holding || s.tucking) && s.mode === 'ground' ? 1 : 0;
    this.tuck = ease(this.tuck || 0, tuck, 8, dt);
    const bump = s.mode === 'ground' ? Math.sin(time * 31) * 0.008 * fast + Math.sin(time * 17) * 0.006 * fast : 0;

    const hip = V(0, 0.93 - c * 0.42 + bump, 0.05 + c * 0.24);
    const fold = 0.28 + c * 0.75 + this.tuck * 0.25 - (s.done ? 0.2 : 0);
    const roll = -s.lean * 0.0 + s.lean * 0.35;                          // upper body stays more upright than the legs
    const chest = hip.clone().add(V(Math.sin(roll) * 0.42, Math.cos(fold) * 0.46, -Math.sin(fold) * 0.46));
    this.hips.position.copy(hip); this.hips.scale.set(1.08, 0.95, 1);
    const spine = t3.subVectors(chest, hip).normalize().clone();
    this.belly.position.copy(hip).addScaledVector(spine, 0.17); this.belly.scale.set(0.165, 0.2, 0.125);
    this.torso.position.copy(hip).addScaledVector(spine, 0.35); this.torso.scale.set(0.205, 0.225, 0.145);
    for (const o of [this.belly, this.torso]) o.quaternion.setFromUnitVectors(UP, spine);
    this.head.position.copy(chest).addScaledVector(spine, 0.2).add(V(0, 0.05, -0.03));
    this.head.rotation.set(-0.05 - this.tuck * 0.1 + (s.flipV > 1 ? 0.5 : 0), air ? Math.max(-0.8, Math.min(0.8, -s.spinV * 0.14)) : -s.steer * 0.25, 0);

    for (const L of this.sides) {
      const e = L.s, wide = 0.15 + s.edge * 0.06 + (rail ? 0.1 : 0);
      const lead = -s.steer * e * 0.09 * s.edge;                           // inside ski a bit ahead
      L.foot.set(e * wide * (1 - this.cross * 0.6), 0 + this.pull * (0.24 + 0.05 * e * this.cross), lead + this.pull * 0.06);
      // keep both skis on the snow when the body leans into the turn
      if (!air && !rail && !fallen) L.foot.y += Math.max(-0.2, Math.min(0.24, e * wide * Math.tan(s.lean) * (Math.cos(s.off) < 0 ? -1 : 1)));
      L.ski.position.copy(L.foot);
      const plow = s.brake * (s.mode === 'ground' ? 0.42 : 0);
      L.ski.rotation.set(this.pull * (s.grab === 'tail' ? 0.45 : 0.12), e * plow + this.cross * e * 0.42, -e * plow * 0.5);
      if (plow) L.foot.x += e * plow * 0.35, L.ski.position.x = L.foot.x;
      const ankle = L.foot.clone().add(V(0, 0.33, 0.0)), hipJ = hip.clone().add(V(e * 0.095, -0.04, 0)), knee = V();
      this.joint(ankle, hipJ, 0.36, 0.42, t3.set(e * 0.15, 0.1, -1).clone(), knee);
      this.place(L.shin, ankle, knee); this.place(L.thigh, knee, hipJ);

      const sh = chest.clone().add(V(e * 0.2, 0.0, 0.01));
      const want = V(e * (0.42 + s.edge * 0.06), hip.y + 0.18 + s.steer * e * 0.08, chest.z - 0.22);
      if (this.tuck > 0.01) want.lerp(V(e * 0.09, chest.y - 0.04, chest.z - 0.36), this.tuck);
      if (air && !s.grab) want.set(e * (0.52 - Math.min(0.2, Math.abs(s.spinV) * 0.04)), chest.y + 0.05 + 0.1 * Math.sin(time * 5 + e), chest.z - 0.12);
      if (rail) want.set(e * 0.55, chest.y + 0.1 * Math.sin(time * 9) * e + 0.02, chest.z - 0.05);
      if (s.done && !fallen) want.set(e * 0.42, chest.y + 0.52, chest.z - 0.05);
      if (fallen) want.set(e * 0.6, chest.y + 0.2 * Math.sin(time * 14 + e), chest.z);
      const g = s.grab;
      if (g === 'safety' && e > 0) want.set(0.24, L.foot.y + 0.08, 0.02);
      if (g === 'mute' && e > 0) want.set(-0.13, this.sides[0].foot.y + 0.08, -0.32);
      if (g === 'japan' && e < 0) want.set(0.02, L.foot.y + 0.1, 0.16);
      if (g === 'tail' && e > 0) want.set(0.2, L.foot.y - 0.1, 0.5);
      if (g && ((g === 'japan') === (e > 0))) want.set(e * 0.62, chest.y + 0.25, chest.z + 0.1);
      L.handAt.lerp(want, 1 - Math.exp(-13 * dt));
      const reach = t3.subVectors(L.handAt, sh); if (reach.length() > 0.6) L.handAt.copy(sh).addScaledVector(reach.normalize(), 0.6);
      const elbow = V(); this.joint(sh, L.handAt, 0.31, 0.3, t3.set(e * 0.8, -0.6, 0.5).clone(), elbow);
      this.place(L.upper, sh, elbow); this.place(L.fore, elbow, L.handAt);
      L.hand.position.copy(L.handAt); L.pole.position.copy(L.handAt);
      L.pole.rotation.set(-0.75 - this.tuck * 0.75 - (air ? 0.35 : 0) - fast * 0.25 + (s.done ? 2.6 : 0), 0, e * 0.16 * (1 - this.tuck));
    }

    // whole-body rotation: travel direction, spin, cork and flip
    const travel = air ? Math.atan2(s.vx, Math.max(0.5, s.vd)) : s.a;
    const yaw = new THREE.Quaternion().setFromAxisAngle(UP, -(travel + s.off + (air ? s.spin : 0)));
    const align = new THREE.Quaternion();
    if (!air) align.setFromUnitVectors(UP, t1.set(s.nx * 0.9, s.ny, -s.nd * 0.9).normalize());
    else { const p = Math.max(-0.5, Math.min(0.4, Math.atan2(s.vy, Math.max(4, s.vd)))) * 0.45; align.setFromAxisAngle(t1.set(Math.cos(travel), 0, Math.sin(travel)), p); }
    const flipQ = new THREE.Quaternion().setFromEuler(new THREE.Euler(fallen ? s.crashSpin : s.flip, 0, 0));
    const side = Math.cos(s.off) < 0 ? -1 : 1;
    const sg = Math.sign(s.tilt) || 1;
    if (air && s.axis === 'flat') t1.set(-sg, 0, 0); else if (air && s.axis === 'bio') t1.set(sg * 0.8, 0, -0.6); else t1.set(0, 0, 1);
    const leanQ = new THREE.Quaternion().setFromAxisAngle(t1, -(air ? s.tilt : s.lean * side));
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
