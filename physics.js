// Skier physics, tricks, gates and points. No drawing here, so it can be tested on its own.
import { clamp, smooth } from './maps.js?v=2';

const G = 9.81, PI = Math.PI, TAU = PI * 2, DEG = 180 / PI;
export const GRABS = { safety: 'Safety', mute: 'Mute', japan: 'Japan', tail: 'Tail' };
export const AXES = { cork: 'Cork', bio: 'Bio', flat: 'Flatspin' };
const near = (v, step) => Math.round(v / step) * step;
const ease = (v, to, rate, dt) => v + (to - v) * (1 - Math.exp(-rate * dt));

export class Skier {
  constructor(map, emit = () => {}) { this.map = map; this.emit = emit; this.reset(); }

  reset() {
    const m = this.map;
    Object.assign(this, {
      x: m.cx(0), d: 0, y: m.height(m.cx(0), 0), vx: 0, vy: 0, vd: 0,
      a: 0, lean: 0, steer: 0, mode: 'ground', time: 0, running: false, done: false,
      charge: 0, holding: false, airT: 0, spin: 0, spinV: 0, flip: 0, flipV: 0, tilt: 0, corkMax: 0,
      off: 0, offTo: 0, switchRide: false, grab: null, grabs: {}, wasSwitch: false,
      crash: 0, crashSpin: 0, rail: null, railT: 0, gate: 0, passed: 0, missed: 0, penalty: 0,
      score: 0, chain: 0, chainT: 0, tricks: [], history: {}, best: 0, slip: 0, edge: 0, brake: 0, impact: 0, topSpeed: 0, land: 0,
      nx: 0, ny: 1, nd: 0, axis: null, pop: 0, butter: 0, buttering: false, twX: 0, twY: 0, carry: 0, tweak: 0,
    });
  }

  get speed() { return Math.hypot(this.vx, this.vy, this.vd); }

  normal() {
    const m = this.map, e = 0.35;
    const gx = (m.height(this.x + e, this.d) - m.height(this.x - e, this.d)) / (2 * e);
    const gd = (m.height(this.x, this.d + e) - m.height(this.x, this.d - e)) / (2 * e);
    const l = Math.hypot(gx, 1, gd);
    this.nx = -gx / l; this.ny = 1 / l; this.nd = -gd / l;
  }

  // input: { steer -1..1, brake, hold, tuck, butter, flip -1|0|1, axis cork|bio|flat, grab, twX, twY }
  step(dt, input) {
    if (this.running && !this.done) this.time += dt;
    this.chainT = Math.max(0, this.chainT - dt);
    if (this.chainT === 0) this.chain = 0;
    this.impact = ease(this.impact, 0, 5, dt);
    this.land = Math.max(0, this.land - dt);
    const steerTo = this.done ? 0 : clamp(input.steer || 0, -1, 1);
    this.steer = ease(this.steer, steerTo, steerTo ? 6.5 : 10, dt);
    const d0 = this.d, x0 = this.x;
    if (this.mode === 'crash') this.stepCrash(dt);
    else if (this.mode === 'air') this.stepAir(dt, input);
    else if (this.mode === 'rail') this.stepRail(dt, input);
    else this.stepGround(dt, input);
    this.topSpeed = Math.max(this.topSpeed, this.speed);
    this.checkGates(d0, x0);
    if (this.mode !== 'crash') this.checkTrees();
    if (!this.done && this.d >= this.map.length) this.finish();
  }

  stepGround(dt, input) {
    const m = this.map;
    this.normal();
    const { nx, ny, nd } = this;
    // jump: crouch while held, jump on release
    const hold = !!input.hold && !this.done;
    // butter: lean onto the tips and turn the body around while still sliding straight on
    const butter = !!input.butter && !this.done && this.speed > 3;
    if (butter) { this.buttering = true; this.off += this.steer * 5.2 * dt; this.butter += this.steer * 5.2 * dt; }
    else if (this.buttering) this.endButter();
    if (hold) this.charge = Math.min(1, this.charge + dt / 0.55);
    if (this.holding && !hold && this.charge > 0.05) {
      this.holding = false; this.pop = this.charge;
      return this.takeoff(m.jump * (0.45 + 0.55 * this.charge));
    }
    this.holding = hold;
    if (!hold) this.charge = 0;

    // gravity along the slope
    this.vx += G * ny * nx * dt; this.vd += G * ny * nd * dt; this.vy += (G * ny * ny - G) * dt;

    let sp = this.speed;
    // steering: how hard the skis can turn is limited by the grip
    const rate = Math.min(1.55, 0.7 + sp * 0.1, m.steer / Math.max(sp, 3));
    if (!butter) this.a += this.steer * rate * dt;
    if (butter || Math.abs(this.steer) < 0.05) this.a = ease(this.a, 0, sp < 3 ? 1.6 : m.align, dt)   // eases back towards straight down;
    this.a = clamp(this.a, -1.75, 1.75);

    // along and across the skis, in the plane of the snow
    let fx = Math.sin(this.a), fd = Math.cos(this.a), fy = -(fx * nx + fd * nd) / ny;
    const fl = Math.hypot(fx, fy, fd); fx /= fl; fy /= fl; fd /= fl;
    let f = this.vx * fx + this.vy * fy + this.vd * fd;
    let lx = this.vx - f * fx, ly = this.vy - f * fy, ld = this.vd - f * fd;
    const l0 = Math.hypot(lx, ly, ld), keep = Math.exp(-(input.brake ? 3 : 7.5) * dt), l1 = l0 * keep;
    lx *= keep; ly *= keep; ld *= keep;
    f = Math.sign(f || 1) * Math.sqrt(f * f + (l0 * l0 - l1 * l1) * 0.72);   // most of the turn carries over
    const tuck = hold || input.tuck ? 0.62 : 1, k = m.drag * tuck;
    const brake = this.done ? 9 : input.brake ? 7.5 : 0;
    this.brake = ease(this.brake, input.brake || this.done ? 1 : 0, 9, dt);
    let loss = (0.035 * G * ny + k * sp * sp + brake + (this.offPiste() ? 3.2 : 0)) * dt;
    f = f > 0 ? Math.max(0, f - loss) : Math.min(0, f + loss);
    if (f < 4.5 && !input.brake && !this.done && this.running) f += 3.2 * dt;   // pole push
    this.vx = f * fx + lx; this.vy = f * fy + ly; this.vd = f * fd + ld;
    this.slip = l1;
    this.edge = ease(this.edge, Math.min(1, Math.abs(this.steer) * sp / 14), 8, dt);
    sp = this.speed;
    this.lean = ease(this.lean, clamp(Math.atan(this.steer * rate * sp / G) * 0.85, -0.95, 0.95), 7, dt);
    if (!butter) this.off = ease(this.off, this.offTo, 9, dt);
    this.tucking = !!input.tuck;

    this.x += this.vx * dt; this.d += this.vd * dt; this.y += this.vy * dt;
    const g = m.height(this.x, this.d);
    if (this.tryRail(0)) return;
    if (this.y - g > 0.05 && this.y - g > sp * 0.004) return this.takeoff(0);
    // stay on the snow; follow the new slope without losing much speed
    this.y = g;
    this.normal();
    const into = this.vx * this.nx + this.vy * this.ny + this.vd * this.nd;
    if (into < 0) {
      const before = this.speed;
      this.vx -= into * this.nx; this.vy -= into * this.ny; this.vd -= into * this.nd;
      const after = this.speed;
      if (after > 0.5 && into > -4) { const q = 1 + (before / after - 1) * 0.9; this.vx *= q; this.vy *= q; this.vd *= q; }
    }
  }

  offPiste() { return Math.abs(this.x - this.map.cx(this.d)) > this.map.half + 1; }

  endButter() {
    const n = near(this.butter * DEG, 180);
    this.buttering = false; this.butter = 0;
    this.offTo = near(this.off, PI);
    this.switchRide = Math.abs(Math.round(this.offTo / PI)) % 2 === 1;
    if (n) this.award('Butter ' + Math.abs(n), 110 * Math.abs(n) / 180, 'clean', true);
  }

  takeoff(v) {
    if (this.buttering) { this.endButter(); this.off = this.offTo; }
    if (!v) this.pop = 0;
    this.vy += v;
    this.y = Math.max(this.y, this.map.height(this.x, this.d) + 0.02);
    Object.assign(this, { mode: 'air', airT: 0, spin: 0, spinV: 0, flip: 0, flipV: 0, tilt: 0, corkMax: 0, axis: null, grab: null, grabs: {},
      charge: 0, holding: false, wasSwitch: this.switchRide, carry: 0, tweak: 0 });
    if (v > 0) this.emit('jump');
  }

  stepAir(dt, input) {
    const m = this.map;
    this.airT += dt;
    this.vy -= G * dt;
    const drag = 1 - 0.0012 * this.speed * dt;
    this.vx *= drag; this.vd *= drag;
    this.x += this.vx * dt; this.d += this.vd * dt; this.y += this.vy * dt;

    const h = this.y - m.height(this.x, this.d);
    const rel = this.vy + this.vd * 0.18;
    const tLand = h > 0 ? (rel + Math.sqrt(rel * rel + 2 * G * h)) / G : 0;      // time left before landing

    // a cork, bio or flatspin keeps turning by itself when you let go of it to grab
    const grabbing = input.grab && this.airT > 0.12;
    if (input.axis) this.carry = 0.4;
    else this.carry = grabbing && this.carry > 0 && tLand > 0.62 ? 0.4 : Math.max(0, this.carry - dt);
    const cork = !!input.axis || (grabbing && this.carry > 0 && tLand > 0.62), quick = 0.95 + 0.2 * this.pop, flipIn = cork ? 0 : clamp(input.flip || 0, -1, 1);
    let spinIn = Math.abs(input.steer || 0) > 0.2 ? Math.sign(input.steer) : 0;
    if (cork && !spinIn) spinIn = this.spin + this.spinV * 0.2 < 0 ? -1 : 1;
    if (input.axis) this.axis ||= input.axis;                              // the axis is locked for the whole jump

    this.spinV = ease(this.spinV, spinIn * (cork ? 6.3 : 5.6) * quick, spinIn ? 7 : 3.5, dt);
    this.flipV = ease(this.flipV, flipIn * 5.1 * quick, flipIn ? 7 : 3.5, dt);
    this.spin += this.spinV * dt; this.flip += this.flipV * dt;
    if (!spinIn) this.spin = ease(this.spin, near(this.spin, PI), tLand < 0.6 ? 7 : 1.8, dt);
    if (!flipIn) {
      const to = near(this.flip, TAU);
      if (Math.abs(to - this.flip) < 1.9) this.flip = ease(this.flip, to, tLand < 0.6 ? 6 : 1.8, dt);
      else this.flipV += Math.sign(this.flip || 1) * 5 * dt;
    }
    this.tilt = ease(this.tilt, cork ? 1.75 * Math.sign(this.spinV || 1) : 0, cork ? 4.5 : 5.5, dt);
    this.corkMax = Math.max(this.corkMax, Math.abs(this.tilt));
    // moving the skis: they swing back in line just before landing
    const free = tLand < 0.35 ? 0 : 1;
    this.twX = ease(this.twX, clamp(input.twX || 0, -1, 1) * free, 10, dt); this.twY = ease(this.twY, clamp(input.twY || 0, -1, 1) * free, 10, dt);
    this.grab = grabbing ? input.grab : null;
    if (this.grab && Math.hypot(this.twX, this.twY) > 0.5) this.tweak += dt;
    if (this.grab) this.grabs[this.grab] = (this.grabs[this.grab] || 0) + dt;
    this.lean = ease(this.lean, 0, 5, dt);
    this.brake = ease(this.brake, 0, 6, dt); this.slip = 0; this.edge = 0;

    if (this.vy < 1 && this.tryRail(0.75)) return;
    if (h <= 0) this.touchDown();
  }

  tryRail(above) {
    for (const r of this.map.rails) {
      if (this.d < r.d0 - 0.4 || this.d > r.d1 - 1 || Math.abs(this.x - r.x) > 0.95) continue;
      const top = this.railY(r, this.d);
      if (this.y < top - 0.5 || this.y > top + 0.12 + above * 0.15) continue;
      if (this.mode === 'air' && this.airT > 0.35) { if (!this.judge(true)) return true; }
      this.off = this.bodyOff();
      this.offTo = near(this.off - PI / 2, PI) + PI / 2;
      const f = Math.hypot(this.vx, this.vd);
      Object.assign(this, { mode: 'rail', rail: r, railT: 0, spin: 0, flip: 0, tilt: 0, vx: 0, vd: Math.max(6, f), a: 0, charge: 0, holding: false, grab: null, lean: 0 });
      this.emit('rail');
      return true;
    }
    return false;
  }
  railY(r, d) {
    const m = this.map, q = clamp((d - r.d0) / (r.d1 - r.d0), 0, 1);
    return m.base(r.x, r.d0) * (1 - q) + m.base(r.x, r.d1) * q + r.h;
  }
  bodyOff() { return this.off + (this.mode === 'air' ? this.spin : 0); }

  stepRail(dt, input) {
    const r = this.rail;
    this.railT += dt;
    this.off = ease(this.off, this.offTo, 10, dt);
    this.x = ease(this.x, r.x, 14, dt);
    this.vd += (G * 0.16 - 0.5) * dt;
    this.d += this.vd * dt;
    this.y = this.railY(r, this.d);
    this.vy = -this.vd * (this.railY(r, r.d0) - this.railY(r, r.d1)) / (r.d1 - r.d0);
    if (input.hold) this.charge = Math.min(1, this.charge + dt / 0.55);
    const hop = this.holding && !input.hold && this.charge > 0.05;
    this.holding = !!input.hold;
    if (hop || this.d >= r.d1) {
      const pts = Math.round((80 + this.railT * 260) / 10) * 10;
      const name = r.kind === 'box' ? 'Box slide' : 'Rail slide';
      this.award(name, pts, 'clean', false);
      const side = this.off;
      this.takeoff(hop ? this.map.jump * (0.45 + 0.55 * this.charge) : 1.1);
      // from sideways back to forwards (or switch) counts as the start of the next spin
      this.off = near(side, PI); this.spin = side - this.off;
      this.offTo = this.off; this.rail = null;
    }
  }

  // decides whether the landing holds, and gives the points
  judge(onRail) {
    const spinDeg = this.spin * DEG, s180 = near(spinDeg, 180), flips = near(this.flip * DEG, 360) / 360;
    const offYaw = Math.abs(spinDeg - s180), offFlip = Math.abs(this.flip * DEG - flips * 360), offTilt = Math.abs(this.tilt) * DEG;
    if (offFlip > 62 || offTilt > 58 || (!onRail && offYaw > 62)) { this.fall(); return false; }
    const worst = Math.max(offFlip / 62, offTilt / 58, onRail ? 0 : offYaw / 62);
    const grade = worst < 0.3 ? 'perfect' : worst < 0.65 ? 'clean' : 'sketchy';
    const spins = Math.abs(s180), nf = Math.abs(flips), axis = this.corkMax > 0.95 && spins >= 360;
    let pts = 0; const name = [];
    if (this.wasSwitch && (spins || nf)) name.push('Switch');
    if (nf && spins >= 180 && !axis) {                               // flip and spin together
      pts += (450 * Math.pow(nf, 1.4) + 100 * Math.pow(spins / 180, 1.35)) * 1.35;
      name.push((nf === 1 ? '' : nf === 2 ? 'Double ' : 'Triple ') + (flips > 0 ? 'Rodeo ' : 'Misty ') + spins);
    } else if (nf) {
      pts += 450 * Math.pow(nf, 1.4);
      name.push((nf === 1 ? '' : nf === 2 ? 'Double ' : nf === 3 ? 'Triple ' : nf + 'x ') + (flips > 0 ? 'Backflip' : 'Frontflip'));
    }
    if (spins && (!nf || axis)) { pts += 100 * Math.pow(spins / 180, 1.35) * (axis ? 1.7 : 1); name.push((axis ? AXES[this.axis] + ' ' : '') + spins); }
    if (this.wasSwitch) pts *= 1.2;
    let ng = 0;
    for (const g in this.grabs) if (this.grabs[g] > 0.18) { ng++; pts += 120 + 190 * Math.min(2.5, this.grabs[g]); name.push(GRABS[g]); }
    if (ng && this.tweak > 0.15) pts += 150 + 150 * Math.min(1, this.tweak);   // the grab was tweaked
    if (ng > 1) pts += 150 * (ng - 1);
    if (name.length) pts += 45 * this.airT;
    else if (this.airT > 1.1) { pts = 60 * this.airT; name.push('Luft'); }
    if (name.length) this.award(name.join(' '), pts * (grade === 'perfect' ? 1.3 : grade === 'sketchy' ? 0.6 : 1), grade, true);
    this.off = near(this.off, PI) + this.spin;
    this.offTo = near(this.off, PI);
    this.switchRide = Math.abs(Math.round(this.offTo / PI)) % 2 === 1;
    return true;
  }

  award(name, pts, grade, chain) {
    const seen = this.history[name] || 0;
    this.history[name] = seen + 1;
    pts *= seen === 0 ? 1 : seen === 1 ? 0.6 : 0.35;              // doing the same trick again pays less
    this.chain = Math.min(8, this.chain + 1);
    this.chainT = 7;
    const mult = 1 + 0.25 * (this.chain - 1);
    pts = Math.round(pts * mult / 10) * 10;
    this.score += pts; this.best = Math.max(this.best, pts);
    this.tricks.push({ name, pts, grade, mult });
    this.emit('trick', { name, pts, grade, mult });
  }

  touchDown() {
    const m = this.map;
    this.y = m.height(this.x, this.d);
    this.normal();
    const into = -(this.vx * this.nx + this.vy * this.ny + this.vd * this.nd);
    if (this.airT > 0.3 && !this.judge(false)) return;
    if (this.airT <= 0.3) { this.off = near(this.off, PI) + this.spin; this.offTo = near(this.off, PI); }
    this.vx += into * this.nx; this.vy += into * this.ny; this.vd += into * this.nd;
    this.a = clamp(Math.atan2(this.vx, Math.max(0.01, this.vd)), -1.4, 1.4);
    Object.assign(this, { mode: 'ground', spin: 0, flip: 0, tilt: 0, spinV: 0, flipV: 0, grab: null, holding: false, charge: 0 });
    this.impact = clamp(into / 9, 0, 1); this.land = 0.35;
    this.emit('land', this.impact);
  }

  fall() {
    this.crash = 1.9; this.crashSpin = this.flip; this.mode = 'crash';
    this.chain = 0; this.chainT = 0; this.rail = null; this.holding = false; this.charge = 0; this.grab = null; this.slip = 0;
    this.emit('crash');
  }

  stepCrash(dt) {
    const m = this.map;
    this.crash -= dt;
    const k = Math.exp(-1.5 * dt);
    this.vx *= k; this.vd *= k; this.vy -= G * dt;
    this.x += this.vx * dt; this.d += this.vd * dt; this.y += this.vy * dt;
    const g = m.height(this.x, this.d);
    if (this.y < g) { this.y = g; this.vy = Math.abs(this.vy) * 0.25; }
    this.crashSpin += Math.min(9, this.speed) * dt * smooth(0.2, 1.2, this.crash);
    if (this.crash <= 0) {
      const cx = m.cx(this.d);
      this.x = clamp(this.x, cx - m.half * 0.6, cx + m.half * 0.6);
      // never restart in the middle of a jump or a rail
      for (const q of m.kickers) if (this.d > q.d - 2 && this.d < q.d + q.len && Math.abs(this.x - q.x) < q.W) this.d = q.d + q.len + 1;
      this.y = m.height(this.x, this.d);
      Object.assign(this, { mode: 'ground', vx: 0, vy: 0, vd: 8, a: 0, off: 0, offTo: 0, switchRide: false, spin: 0, flip: 0, tilt: 0, lean: 0 });
      this.emit('up');
    }
  }

  checkGates(d0, x0) {
    const gs = this.map.gates;
    while (this.gate < gs.length && this.d >= gs[this.gate].d) {
      const g = gs[this.gate], q = this.d === d0 ? 1 : clamp((g.d - d0) / (this.d - d0), 0, 1);
      const x = x0 + (this.x - x0) * q, ok = Math.abs(x - g.x) <= g.w / 2 + 0.25;
      if (ok) this.passed++; else { this.missed++; this.penalty += 2; }
      this.emit('gate', { i: this.gate, ok, x });
      this.gate++;
    }
  }

  checkTrees() {
    if (Math.abs(this.x - this.map.cx(this.d)) < this.map.half + 3) return;
    const ts = this.map.trees;
    let lo = 0, hi = ts.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (ts[mid].d < this.d - 1) lo = mid + 1; else hi = mid; }
    for (let i = lo; i < ts.length && ts[i].d < this.d + 1; i++) {
      const t = ts[i];
      if (Math.hypot(t.x - this.x, t.d - this.d) < 0.75 && this.y - this.map.base(t.x, t.d) < 6 * t.s) {
        this.vx *= -0.2; this.vd *= 0.1; this.x += Math.sign(this.x - t.x || 1) * 0.6;
        return this.fall();
      }
    }
  }

  finish() {
    this.done = true;
    this.emit('finish', { time: this.time + this.penalty, raw: this.time, penalty: this.penalty, score: this.score });
  }
}