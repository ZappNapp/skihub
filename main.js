// Game loop, controls, camera, sound and menus.
import * as THREE from './three.module.min.js';
import { buildMap, mapInfo, clamp } from './maps.js?v=2';
import { Skier, GRABS, AXES } from './physics.js?v=2';
import { World } from './world.js?v=2';
import { Rider } from './rider.js?v=2';

const $ = q => document.querySelector(q), $$ = q => [...document.querySelectorAll(q)];
const touch = matchMedia('(pointer:coarse)').matches || navigator.maxTouchPoints > 1 && !matchMedia('(pointer:fine)').matches;
document.body.classList.toggle('touch', touch);

const renderer = new THREE.WebGLRenderer({ canvas: $('#c'), antialias: true, powerPreference: 'high-performance' });
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.0;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
let ratio = Math.min(devicePixelRatio || 1, touch ? 1.6 : 2);
const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(62, 1, 0.1, 5000);

let map, world, rider, s, state = 'menu', countdown = 0, clock = 0;
const cv = { pos: new THREE.Vector3(), look: new THREE.Vector3(), a: 0, shake: 0, set: false };

/* ---------- saved results ---------- */
const store = { get(k) { try { return JSON.parse(localStorage.getItem('skispill.' + k)); } catch { return null; } }, set(k, v) { try { localStorage.setItem('skispill.' + k, JSON.stringify(v)); } catch { /* private mode */ } } };
const fmtT = t => { const m = Math.floor(t / 60), r = t - m * 60; return (m ? m + ':' + String(Math.floor(r)).padStart(2, '0') : String(Math.floor(r))) + ',' + String(Math.floor((r % 1) * 100)).padStart(2, '0'); };
const fmtP = p => Math.round(p).toLocaleString('nb-NO');
function showBests() {
  $$('.map').forEach(b => { const id = b.dataset.map, v = store.get(id); b.querySelector('i').textContent = v == null ? 'Ikke kjørt ennå' : 'Rekord: ' + (mapInfo[id].timed ? fmtT(v) : fmtP(v) + ' poeng'); });
}

/* ---------- sound ---------- */
const audio = {
  on: store.get('sound') !== false,
  start() {
    if (this.ctx) { this.ctx.resume(); return; }
    const C = window.AudioContext || window.webkitAudioContext; if (!C) return;
    const c = this.ctx = new C(), buf = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.buf = buf; this.out = c.createGain(); this.out.gain.value = this.on ? 1 : 0; this.out.connect(c.destination);
    const loop = (type, f, q) => { const n = c.createBufferSource(); n.buffer = buf; n.loop = true; const b = c.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; const g = c.createGain(); g.gain.value = 0; n.connect(b).connect(g).connect(this.out); n.start(); return { b, g }; };
    this.wind = loop('bandpass', 500, 0.6); this.snow = loop('highpass', 2200, 0.4);
  },
  update(s, live) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, v = live ? s.speed : 0;
    this.wind.g.gain.setTargetAtTime(Math.min(0.32, v * v * 0.0004), t, 0.1); this.wind.b.frequency.setTargetAtTime(300 + v * 32, t, 0.1);
    this.snow.g.gain.setTargetAtTime(live && s.mode === 'ground' ? Math.min(0.24, v * 0.002 + s.edge * 0.09 + s.slip * 0.035 + s.brake * v * 0.012) : live && s.mode === 'rail' ? 0.1 : 0, t, 0.05);
    this.snow.b.frequency.setTargetAtTime(s.mode === 'rail' ? 4200 : 1700 + v * 30, t, 0.05);
  },
  hit(f, len, vol) { if (!this.ctx) return; const c = this.ctx, n = c.createBufferSource(), b = c.createBiquadFilter(), g = c.createGain(), t = c.currentTime; n.buffer = this.buf; b.type = 'lowpass'; b.frequency.value = f; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + len); n.connect(b).connect(g).connect(this.out); n.start(t, Math.random()); n.stop(t + len); },
  tone(f, len, vol, at = 0) { if (!this.ctx) return; const c = this.ctx, o = c.createOscillator(), g = c.createGain(), t = c.currentTime + at; o.type = 'triangle'; o.frequency.value = f; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + len); o.connect(g).connect(this.out); o.start(t); o.stop(t + len); },
};

/* ---------- controls ---------- */
const tw = { x: 0, y: 0 };                                         // moves the skis in the air
const keys = new Set(), held = new Set();                          // held = trick buttons on screen
const ptr = { steerId: null, sx: 0, sy: 0, steer: 0, jumpId: null, brakeId: null };
const KEY = { ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', ArrowUp: 'front', KeyW: 'front', ArrowDown: 'back', KeyS: 'back', KeyE: 'cork', KeyQ: 'bio', KeyF: 'flat', KeyB: 'butter', KeyJ: 'safety', KeyK: 'mute', KeyL: 'japan', KeyI: 'tail', Space: 'jump' };
addEventListener('keydown', e => {
  if (e.code === 'Escape' || e.code === 'KeyP') { if (state === 'play') pause(true); else if (state === 'paused') pause(false); return; }
  if (e.code === 'KeyR' && (state === 'play' || state === 'over')) return begin();
  if (KEY[e.code] && state === 'play') { keys.add(KEY[e.code]); e.preventDefault(); }
});
addEventListener('keyup', e => { if (KEY[e.code]) keys.delete(KEY[e.code]); });
const letGo = () => { keys.clear(); held.clear(); $$('.trick').forEach(b => b.classList.remove('on')); $('#brake').classList.remove('on'); Object.assign(ptr, { steerId: null, jumpId: null, brakeId: null, steer: 0, ty: 0 }); tw.x = tw.y = 0; $('#stick').hidden = true; };
addEventListener('blur', () => { letGo(); if (state === 'play') pause(true); });
document.addEventListener('visibilitychange', () => { if (document.hidden && state === 'play') pause(true); });

const canvas = $('#c');
canvas.addEventListener('pointerdown', e => {
  if (state !== 'play') return;
  e.preventDefault(); audio.start();
  if (e.pointerType === 'mouse') { if (e.button === 0) ptr.jumpId = e.pointerId; return; }
  if (e.clientX < innerWidth * 0.5 && ptr.steerId === null) {
    Object.assign(ptr, { steerId: e.pointerId, sx: e.clientX, sy: e.clientY, steer: 0 });
    const k = $('#stick'); k.hidden = false; k.style.left = e.clientX + 'px'; k.style.top = e.clientY + 'px'; k.firstElementChild.style.transform = '';
  } else if (ptr.jumpId === null) ptr.jumpId = e.pointerId;
});
addEventListener('pointermove', e => {
  if (e.pointerType === 'mouse') { if (state === 'play') { tw.x = clamp(tw.x + (e.movementX || 0) / 130, -1, 1); tw.y = clamp(tw.y + (e.movementY || 0) / 130, -1, 1); } return; }
  // slide the thumb from one trick button to the next without lifting it
  const from = $$('.trick').find(b => b._p === e.pointerId);
  if (from) {
    const to = document.elementFromPoint(e.clientX, e.clientY)?.closest?.('.trick');
    if (to && to !== from && to._p == null) { from._p = null; held.delete(from.dataset.t); to._p = e.pointerId; held.add(to.dataset.t); }
    return;
  }
  if (e.pointerId !== ptr.steerId) return;
  const dy = clamp((e.clientY - ptr.sy) / 60, -1, 1); ptr.ty = Math.abs(dy) < 0.15 ? 0 : dy;
  const dx = clamp((e.clientX - ptr.sx) / 52, -1, 1);
  ptr.steer = Math.abs(dx) < 0.08 ? 0 : dx;
  $('#stick').firstElementChild.style.transform = `translate(${dx * 40}px,${dy * 40}px)`;
});
const up = e => {
  if (e.pointerId === ptr.steerId && e.pointerType !== 'mouse') { ptr.steerId = null; ptr.steer = ptr.ty = 0; $('#stick').hidden = true; }
  if (e.pointerId === ptr.jumpId) ptr.jumpId = null;
  if (e.pointerId === ptr.brakeId) { ptr.brakeId = null; $('#brake').classList.remove('on'); }
  $$('.trick').forEach(b => { if (b._p === e.pointerId) { b._p = null; b.classList.remove('on'); held.delete(b.dataset.t); } });
};
addEventListener('pointerup', up); addEventListener('pointercancel', up);
$$('.trick').forEach(b => {
  b.addEventListener('pointerdown', e => { e.preventDefault(); b._p = e.pointerId; if (b.hasPointerCapture?.(e.pointerId)) b.releasePointerCapture(e.pointerId); b.classList.add('on'); held.add(b.dataset.t); });
  b.addEventListener('contextmenu', e => e.preventDefault());
});
$('#brake').addEventListener('pointerdown', e => { e.preventDefault(); ptr.brakeId = e.pointerId; $('#brake').classList.add('on'); });
for (const ev of ['contextmenu', 'gesturestart', 'dblclick']) document.addEventListener(ev, e => e.preventDefault());

const on = k => keys.has(k) || held.has(k);
let bot = null;                                                    // used by the tests
function readInput() {
  if (bot) return bot(s);
  const air = s.mode === 'air';
  return {
    steer: clamp((keys.has('right') ? 1 : 0) - (keys.has('left') ? 1 : 0) + ptr.steer, -1, 1),
    hold: keys.has('jump') || ptr.jumpId !== null,
    brake: !air && (keys.has('back') || ptr.brakeId !== null),
    flip: (on('back') ? 1 : 0) - (on('front') ? 1 : 0),
    tuck: !air && keys.has('front'),
    butter: map.id === 'freestyle' && on('butter'),
    axis: Object.keys(AXES).find(on) || null,
    grab: Object.keys(GRABS).find(on) || null,
    twX: tw.x, twY: clamp(tw.y + (ptr.ty || 0), -1, 1),
  };
}

/* ---------- game flow ---------- */
function load(id) {
  if (map?.id !== id) {
    world?.dispose();
    map = buildMap(id); world = new World(scene, map, touch, renderer);
  }
  if (!rider) rider = new Rider(scene);
  s = new Skier(map, onEvent);
  rider.clear(); world.resetGates(); cv.set = false; cv.shake = 0;
}
function begin(id = map.id) {
  load(id);
  audio.start(); letGo();
  state = 'play'; countdown = 3; lastCount = 0;
  for (const q of ['#menu', '#over', '#paused']) $(q).hidden = true;
  $('#hud').hidden = false; $('#tricks').hidden = map.id !== 'freestyle';
  $('#pop').className = '';
  hint({
    utfor: touch ? 'Hold inne på høyre side for hockey: lavere luftmotstand, mer fart' : 'Hold W for hockey: lavere luftmotstand, mer fart',
    slalom: 'Kjør mellom stolpene i samme farge',
    freestyle: touch ? 'Hold inne på vei opp hoppet, slipp på kanten, og hold en triksknapp' : 'Hold mellomrom på vei opp hoppet, slipp på kanten, og hold en triksknapp',
  }[map.id], 7000);
}
let hintT; function hint(t, ms) { const h = $('#hint'); h.textContent = t; h.style.opacity = 1; clearTimeout(hintT); hintT = setTimeout(() => { h.style.opacity = 0; }, ms); }
function pause(p) { state = p ? 'paused' : 'play'; $('#paused').hidden = !p; letGo(); if (p) $('#resume').focus({ preventScroll: true }); }
function menu() { state = 'menu'; letGo(); $('#hud').hidden = $('#over').hidden = $('#paused').hidden = true; $('#menu').hidden = false; showBests(); }

function pop(a, b) { const p = $('#pop'); p.firstElementChild.textContent = a; p.lastElementChild.textContent = b; p.className = ''; void p.offsetWidth; p.className = 'on'; }
const GRADE = { perfect: 'Perfekt landing', clean: 'Ren landing', sketchy: 'Vinglete landing' };
function onEvent(type, v) {
  if (type === 'trick') { if (map.timed) return; $('#hint').style.opacity = 0; pop(v.name, '+' + fmtP(v.pts) + (v.mult > 1 ? '  ×' + v.mult.toLocaleString('nb-NO') : '') + '  ' + (/slide|Butter/.test(v.name) ? '' : GRADE[v.grade])); audio.tone(520, 0.18, 0.09); audio.tone(v.grade === 'perfect' ? 1040 : 780, 0.3, 0.09, 0.09); }
  else if (type === 'land') { cv.shake = v * 0.5; if (v > 0.1) rider.burst(s, v * 0.7); audio.hit(260, 0.25, 0.25 + v * 0.5); }
  else if (type === 'crash') { cv.shake = 0.8; rider.burst(s, 1); pop('Fall', map.timed ? '' : 'Slipp triksknappen før du lander'); audio.hit(180, 0.6, 0.8); }
  else if (type === 'jump') audio.hit(900, 0.12, 0.18);
  else if (type === 'rail') audio.hit(5000, 0.08, 0.3);
  else if (type === 'gate') { world.gateDone(v.i, v.ok); if (!v.ok) { pop('Bom', '+2 sekunder'); audio.tone(190, 0.3, 0.14); } else audio.tone(880, 0.07, 0.035); }
  else if (type === 'finish') finish(v);
}
function finish(r) {
  const val = map.timed ? r.time : r.score, old = store.get(map.id), rec = old == null || (map.timed ? val < old : val > old);
  if (rec) store.set(map.id, val);
  const i = map.medals.findIndex(m => map.timed ? val <= m : val >= m), names = ['Gull', 'Sølv', 'Bronse'];
  const goal = i === 0 ? null : map.medals[i < 0 ? 2 : i - 1], next = goal && `${names[i < 0 ? 2 : i - 1]}: ${map.timed ? 'under ' + fmtT(goal) : fmtP(goal) + ' poeng'}`;
  audio.tone(660, 0.25, 0.1); audio.tone(880, 0.25, 0.1, 0.13); audio.tone(1320, 0.5, 0.1, 0.26);
  const me = s;
  setTimeout(() => {
    if (s !== me || state === 'menu') return;
    state = 'over'; $('#hud').hidden = true; $('#over').hidden = false;
    $('#ovTitle').textContent = map.name + (rec ? ' – ny rekord' : '');
    $('#ovMain').textContent = map.timed ? fmtT(val) : fmtP(val);
    $('#ovMedal').textContent = (i >= 0 ? names[i] + '! ' : '') + (next ? 'Neste mål – ' + next : 'Du tok toppmedaljen.');
    const rows = map.timed
      ? [['Porter', `${s.passed} av ${map.gates.length}`], ['Tillegg', r.penalty + ' s'], ['Toppfart', Math.round(s.topSpeed * 3.6) + ' km/t']]
      : [...s.tricks].sort((a, b) => b.pts - a.pts).slice(0, 5).map(t => [t.name, fmtP(t.pts)]);
    $('#ovList').replaceChildren(...rows.map(r => { const li = document.createElement('li'); li.append(...r.map(t => Object.assign(document.createElement('span'), { textContent: t }))); return li; }));
    $('#again').focus({ preventScroll: true });
  }, 2200);
}

$$('.map').forEach(b => b.addEventListener('click', () => begin(b.dataset.map)));
$('#again').onclick = $('#restart').onclick = () => begin();
$('#toMenu').onclick = $('#quit').onclick = menu;
$('#pause').onclick = () => { if (state === 'play') pause(true); };
$('#resume').onclick = () => pause(false);
const soundText = () => { $('#sound').textContent = 'Lyd: ' + (audio.on ? 'på' : 'av'); };
$('#sound').onclick = () => { audio.on = !audio.on; store.set('sound', audio.on); if (audio.out) audio.out.gain.value = audio.on ? 1 : 0; soundText(); }; soundText();

/* ---------- camera ---------- */
const V1 = new THREE.Vector3(), V2 = new THREE.Vector3();
function moveCam(dt) {
  const portrait = cam.aspect < 0.8, sp = s.speed, air = s.mode === 'air';
  const dir = sp > 2 ? Math.atan2(s.vx, Math.max(1, s.vd)) : s.a * 0.5;
  const k = r => cv.set ? 1 - Math.exp(-r * dt) : 1;
  cv.a += (dir * 0.75 - cv.a) * k(3.6);
  let dist = 6.1 + Math.min(1.6, sp * 0.05) + (air ? 1.3 : 0) + (portrait ? 1.4 : 0), hgt = 2.35 + (air ? 0.5 : 0);
  let a = cv.a;
  if (state === 'menu') { a = 2.5 + clock * 0.09; dist = 5.6; hgt = 1.5; }
  else if (s.done) { a = cv.a + Math.min(2.6, (cv.doneT = (cv.doneT || 0) + dt) * 1.1); dist = 6; hgt = 1.8; } else cv.doneT = 0;
  V1.set(s.x - Math.sin(a) * dist, 0, -s.d + Math.cos(a) * dist);
  const g = map.height(V1.x, -V1.z);
  V1.y = Math.max(s.y + hgt + (s.done || state === 'menu' ? 0 : 0.6), g + 1.1);
  if (cv.set) { cv.pos.x += (V1.x - cv.pos.x) * k(16); cv.pos.z += (V1.z - cv.pos.z) * k(24); cv.pos.y += (V1.y - cv.pos.y) * k(9); } else cv.pos.copy(V1);
  cv.pos.y = Math.max(cv.pos.y, map.height(cv.pos.x, -cv.pos.z) + 0.8);
  V2.set(s.x, s.y + 1.15, -s.d);
  if (state !== 'menu' && !s.done) V2.add(V1.set(Math.sin(a) * 4, -0.7, -Math.cos(a) * 4));
  if (cv.set) cv.look.lerp(V2, k(18)); else cv.look.copy(V2);
  cv.set = true;
  cv.shake *= Math.exp(-6 * dt);
  const q = cv.shake * 0.22 + (s.mode === 'ground' ? Math.max(0, sp - 18) * 0.0009 : 0);
  cam.position.copy(cv.pos).add(V1.set((Math.random() - 0.5) * q, (Math.random() - 0.5) * q, 0));
  cam.lookAt(cv.look);
  const fov = (portrait ? 74 : 58) + Math.min(20, sp * 0.55);
  cam.fov += (fov - cam.fov) * k(4); cam.updateProjectionMatrix();
}

/* ---------- loop ---------- */
function resize() { const w = innerWidth, h = innerHeight; renderer.setPixelRatio(ratio); renderer.setSize(w, h, false); cam.aspect = w / h; if (rider) rider.spMat.uniforms.k.value = h * ratio * 0.9; }
addEventListener('resize', resize);
let last = 0, acc = 0, lastCount = 0, slow = 0, frames = 0;
const H = 1 / 120;
function hud() {
  $('#main').textContent = map.timed ? fmtT(s.time + s.penalty) : fmtP(s.score);
  $('#under').textContent = map.timed ? `Porter ${s.passed}/${map.gates.length}` + (s.missed ? `, bom ${s.missed}` : '') : s.chain > 1 ? `Kombo ×${(1 + 0.25 * (s.chain - 1)).toLocaleString('nb-NO')}` : s.switchRide ? 'Switch' : 'Poeng';
  $('#speed').firstElementChild.textContent = Math.round(s.speed * 3.6);
  $('#bar').firstElementChild.style.transform = `scaleX(${clamp(s.d / map.length, 0, 1)})`;
  $('#charge').style.opacity = s.holding ? 1 : 0; $('#charge').firstElementChild.style.transform = `scaleX(${s.charge})`;
  for (const b of $$('.trick')) b.classList.toggle('on', on(b.dataset.t));
}
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000 || 0.016); last = now;
  tick(dt);
  // lower the resolution if the device can't keep up
  if (state === 'play' && !document.hidden) { frames++; slow += dt > 0.027 ? 1 : 0; if (frames > 90) { if (slow > 50 && ratio > 0.75) { ratio = Math.max(0.75, ratio * 0.82); resize(); } frames = slow = 0; } }
}
function tick(dt, draw = true) {
  if (state === 'paused') { audio.update(s, false); if (draw) renderer.render(scene, cam); return; }
  clock += dt;
  if (s.mode !== 'air') tw.x = tw.y = 0; else { tw.x *= Math.exp(-1.6 * dt); tw.y *= Math.exp(-1.6 * dt); }
  if (state === 'play' || state === 'over') {
    if (countdown > 0) {
      countdown -= dt;
      const n = Math.ceil(countdown);
      if (n !== lastCount) { lastCount = n; $('#count').textContent = n > 0 ? n : 'Kjør!'; audio.tone(n > 0 ? 440 : 880, 0.2, 0.12); if (n <= 0) setTimeout(() => { $('#count').textContent = ''; }, 700); }
      if (countdown <= 0) { s.running = true; s.vd = 3; }
    } else {
      acc += dt; const inp = readInput();
      while (acc >= H) { s.step(H, inp); acc -= H; }
      if (map.id === 'slalom' && s.mode === 'ground' && world.hitPoles(s)) audio.hit(1400, 0.07, 0.35);
    }
    if (state === 'play') hud();
  }
  rider.update(s, dt, clock); moveCam(dt); world.update(s, cam, dt);
  audio.update(s, state === 'play' && s.running);
  if (draw) renderer.render(scene, cam);
}

showBests(); load('freestyle'); resize();
requestAnimationFrame(frame);

// hooks for automatic testing
window.SKI = { begin, tick, Skier, buildMap, get s() { return s; }, get map() { return map; }, get state() { return state; }, get info() { return renderer.info.render; }, set bot(f) { bot = f; }, set state(v) { state = v; }, cam, cv, renderer, scene };
