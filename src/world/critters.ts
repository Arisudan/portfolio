/**
 * The small living things in the world: a cat, a dog that fetches, magpies,
 * gulls, a rat to catch, a cab on a short loop, a ferry, dust puffs and rain.
 * Everything is built from clay primitives and driven by simple state machines.
 */
import { Group, Mesh, MeshBasicMaterial, SphereGeometry, BufferGeometry, Float32BufferAttribute, LineSegments, LineBasicMaterial } from 'three';
import { PAL, ball, box, cone, cyl } from './clay';
import { islandPos, HALF, type Solid } from './places';
import type { Audio } from './audio';

export type BallLike = { mode: 'rest' | 'held' | 'fly' | 'carried'; x: number; y: number; z: number; vx: number; vy: number; vz: number; thrown: boolean };
export type Env = {
  dt: number; t: number;
  px: number; pz: number; pspeed: number; skating: boolean; pmode: 'walk' | 'pilot';
  ball: BallLike; ballHome: { x: number; z: number };
  walkable(x: number, z: number): boolean;
  solids: Solid[];
  say(x: number, y: number, z: number, text: string, ms?: number): void;
  audio: Audio;
  onRat(): void;
};
export type CritterItem = { kind: 'cat' | 'dog' | 'rat' | 'ferry'; id: string; x: number; z: number; r: number; label: string; index: number };

const angDiff = (a: number, b: number) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
const rnd = (a: number, b: number) => a + Math.random() * (b - a);

type Walker = { g: Group; x: number; z: number; face: number };
const spot = (env: Env, x: number, z: number, r: number) => env.walkable(x, z) && !env.solids.some((s) => Math.hypot(x - s.x, z - s.z) < s.r + r);
/** Walk towards a target; returns the remaining distance. */
function steer(w: Walker, env: Env, tx: number, tz: number, speed: number, turn: number, r = 0.18) {
  const dx = tx - w.x, dz = tz - w.z, d = Math.hypot(dx, dz);
  if (d < 0.02) return d;
  w.face += angDiff(w.face, Math.atan2(dx, dz)) * (1 - Math.exp(-env.dt * turn));
  const step = Math.min(d, speed * env.dt);
  const nx = w.x + Math.sin(w.face) * step, nz = w.z + Math.cos(w.face) * step;
  if (spot(env, nx, nz, r)) { w.x = nx; w.z = nz; }
  else if (spot(env, nx, w.z, r)) w.x = nx;
  else if (spot(env, w.x, nz, r)) w.z = nz;
  return d;
}
const place = (w: Walker, y = 0) => { w.g.position.set(w.x, y, w.z); w.g.rotation.y = w.face; };

/* ---------- models (all face +z) ---------- */
function leg(parent: Group, x: number, z: number, h: number, w: number, color: number) {
  const p = new Group(); p.position.set(x, h, z);
  const l = box(w, h, w, color, 0, -h, 0, w * 0.4); l.castShadow = true; p.add(l);
  parent.add(p); return p;
}
function catModel() {
  const g = new Group(), c = 0xd98a3d, dk = 0xa9611f;
  const body = new Group(); g.add(body);
  body.add(box(0.24, 0.2, 0.5, c, 0, 0.2, 0, 0.09), box(0.25, 0.04, 0.08, dk, 0, 0.31, 0.05, 0.01), box(0.25, 0.04, 0.08, dk, 0, 0.31, -0.1, 0.01));
  const head = new Group(); head.position.set(0, 0.3, 0.3); body.add(head);
  head.add(ball(0.13, c, 0, 0, 0), cone(0.045, 0.1, c, 0.08, 0.13, 0, 4), cone(0.045, 0.1, c, -0.08, 0.13, 0, 4),
    ball(0.02, 0x2a2521, 0.05, 0.02, 0.115), ball(0.02, 0x2a2521, -0.05, 0.02, 0.115), ball(0.025, 0xf0a8a0, 0, -0.03, 0.125));
  const tail = new Group(); tail.position.set(0, 0.26, -0.26); body.add(tail);
  const tl = cyl(0.03, 0.03, 0.32, c, 0, 0, 0, 8); tl.rotation.x = -0.9; tl.position.set(0, 0.1, -0.08); tail.add(tl);
  const legs = [leg(g, 0.07, 0.17, 0.12, 0.06, dk), leg(g, -0.07, 0.17, 0.12, 0.06, dk), leg(g, 0.07, -0.17, 0.12, 0.06, dk), leg(g, -0.07, -0.17, 0.12, 0.06, dk)];
  return { g, body, head, tail, legs };
}
function dogModel() {
  const g = new Group(), c = 0x8f8b86, wh = 0xf3ecd9;
  const body = new Group(); g.add(body);
  body.add(box(0.28, 0.26, 0.6, c, 0, 0.34, 0, 0.1), box(0.2, 0.18, 0.3, wh, 0, 0.27, 0.12, 0.08));
  const head = new Group(); head.position.set(0, 0.5, 0.38); body.add(head);
  head.add(box(0.22, 0.2, 0.22, c, 0, 0, 0, 0.08), box(0.12, 0.1, 0.14, wh, 0, -0.04, 0.14, 0.04), ball(0.035, 0x2a2521, 0, 0, 0.22),
    cone(0.05, 0.13, c, 0.09, 0.15, 0, 4), cone(0.05, 0.13, c, -0.09, 0.15, 0, 4), ball(0.022, 0x2a2521, 0.06, 0.04, 0.115), ball(0.022, 0x2a2521, -0.06, 0.04, 0.115));
  const tail = new Group(); tail.position.set(0, 0.46, -0.3); body.add(tail);
  const tl = box(0.07, 0.07, 0.24, c, 0, 0.06, -0.08, 0.03); tl.rotation.x = 0.7; tail.add(tl);
  const mouth = new Group(); mouth.position.set(0, 0.42, 0.62); g.add(mouth); mouth.visible = false;
  mouth.add(ball(0.1, PAL.red, 0, 0, 0));
  const legs = [leg(g, 0.09, 0.2, 0.22, 0.07, c), leg(g, -0.09, 0.2, 0.22, 0.07, c), leg(g, 0.09, -0.2, 0.22, 0.07, c), leg(g, -0.09, -0.2, 0.22, 0.07, c)];
  return { g, body, head, tail, legs, mouth };
}
function birdModel(c1: number, c2: number, s: number) {
  const g = new Group();
  g.add(ball(0.1 * s, c1, 0, 0.14 * s, 0), ball(0.065 * s, c1, 0, 0.22 * s, 0.09 * s), cone(0.025 * s, 0.07 * s, 0xf2b25a, 0, 0.215 * s, 0.17 * s, 6), box(0.07 * s, 0.03 * s, 0.22 * s, c2, 0, 0.14 * s, -0.16 * s, 0.01));
  g.children[2].rotation.x = Math.PI / 2;
  const wl = new Group(), wr = new Group();
  wl.position.set(0.08 * s, 0.17 * s, 0); wr.position.set(-0.08 * s, 0.17 * s, 0);
  wl.add(box(0.2 * s, 0.02 * s, 0.14 * s, c2, 0.1 * s, 0, 0, 0.01)); wr.add(box(0.2 * s, 0.02 * s, 0.14 * s, c2, -0.1 * s, 0, 0, 0.01));
  g.add(wl, wr);
  return { g, wl, wr };
}
function ratModel() {
  const g = new Group(), c = 0x8e8a86;
  const body = ball(0.11, c, 0, 0.12, 0); body.scale.set(0.85, 0.8, 1.5); g.add(body);
  g.add(ball(0.07, c, 0, 0.14, 0.17), ball(0.03, 0xe9b3b0, 0.05, 0.2, 0.15), ball(0.03, 0xe9b3b0, -0.05, 0.2, 0.15), ball(0.015, 0x2a2521, 0.03, 0.16, 0.23), ball(0.015, 0x2a2521, -0.03, 0.16, 0.23), ball(0.02, 0xe9b3b0, 0, 0.14, 0.245));
  const tail = cyl(0.012, 0.012, 0.3, 0xe9b3b0, 0, 0.1, -0.3, 6); tail.rotation.x = Math.PI / 2; g.add(tail);
  const pizza = new Group(); pizza.position.set(0, 0.17, 0.3);
  const slice = cone(0.09, 0.03, 0xf2b25a, 0, 0, 0, 3); slice.rotation.x = Math.PI / 2; slice.rotation.z = Math.PI;
  pizza.add(slice, ball(0.015, PAL.red, 0.02, 0.02, 0.0), ball(0.015, PAL.red, -0.02, 0.02, 0.0)); g.add(pizza);
  return { g, pizza, body };
}
function cabModel() {
  const g = new Group(), y = 0xf3b41b;
  g.add(box(0.7, 0.26, 1.5, y, 0, 0.3, 0, 0.1), box(0.62, 0.24, 0.8, y, 0, 0.56, -0.08, 0.1), box(0.5, 0.05, 0.22, 0x2a2521, 0, 0.7, -0.08, 0.02));
  g.add(box(0.58, 0.14, 0.02, 0x9fb8c0, 0, 0.58, 0.33, 0.02), box(0.58, 0.14, 0.02, 0x9fb8c0, 0, 0.58, -0.49, 0.02));
  g.add(ball(0.05, 0xfff1d6, 0.22, 0.32, 0.76), ball(0.05, 0xfff1d6, -0.22, 0.32, 0.76), ball(0.045, PAL.red, 0.22, 0.32, -0.76), ball(0.045, PAL.red, -0.22, 0.32, -0.76));
  for (const [x, z] of [[0.37, 0.5], [-0.37, 0.5], [0.37, -0.5], [-0.37, -0.5]]) { const w = cyl(0.14, 0.14, 0.1, 0x2a2521, x, 0.14, z, 14); w.rotation.z = Math.PI / 2; g.add(w); }
  return g;
}
function boatModel() {
  const g = new Group();
  g.add(box(1.5, 0.3, 3.6, 0xf3ecd9, 0, 0, 0, 0.14), box(1.54, 0.08, 3.64, PAL.red, 0, 0.26, 0, 0.03), box(1.0, 0.7, 1.4, PAL.white, 0, 0.55, -0.4, 0.1), box(1.1, 0.08, 1.5, PAL.apricot, 0, 0.92, -0.4, 0.04));
  g.add(cyl(0.1, 0.1, 0.5, PAL.red, 0, 1.0, -0.7, 14), box(0.9, 0.18, 0.02, 0x9fb8c0, 0, 0.62, 0.32, 0.02));
  [-0.7, 0.7].forEach((x) => g.add(box(0.05, 0.3, 1.8, PAL.cream, x, 0.3, 1.0, 0.02)));
  g.traverse((o) => { if (o instanceof Mesh) o.castShadow = true; });
  return g;
}

/* ---------- dust puffs ---------- */
function makeDust(parent: Group) {
  const geo = new SphereGeometry(1, 8, 6);
  const mat = new MeshBasicMaterial({ color: 0xfff1d6, transparent: true, opacity: 0.8, depthWrite: false });
  const pool = Array.from({ length: 48 }, () => { const m = new Mesh(geo, mat.clone()); m.visible = false; parent.add(m); return { m, life: 0, max: 1, vx: 0, vy: 0, vz: 0, s: 0.05 }; });
  let n = 0;
  return {
    emit(x: number, y: number, z: number, count: number, spread = 0.3, up = 0.6) {
      for (let i = 0; i < count; i++) {
        const p = pool[n++ % pool.length];
        p.max = p.life = rnd(0.45, 0.75); p.s = rnd(0.035, 0.065);
        p.vx = rnd(-spread, spread); p.vz = rnd(-spread, spread); p.vy = rnd(0.2, up);
        p.m.position.set(x + rnd(-0.1, 0.1), y, z + rnd(-0.1, 0.1)); p.m.visible = true;
      }
    },
    update(dt: number) {
      for (const p of pool) {
        if (p.life <= 0) continue;
        p.life -= dt;
        if (p.life <= 0) { p.m.visible = false; continue; }
        const k = p.life / p.max;
        p.m.position.x += p.vx * dt; p.m.position.y += p.vy * dt; p.m.position.z += p.vz * dt;
        p.vy *= 0.96; p.m.scale.setScalar(p.s * (1.6 - k * 0.8));
        (p.m.material as MeshBasicMaterial).opacity = 0.75 * k;
      }
    },
  };
}

/* ---------- rain over one island ---------- */
function makeRain(parent: Group) {
  const N = 90;
  const pos = new Float32Array(N * 6);
  const geo = new BufferGeometry();
  geo.setAttribute('position', new Float32BufferAttribute(pos, 3));
  const mat = new LineBasicMaterial({ color: 0xf4f7fb, transparent: true, opacity: 0, depthWrite: false });
  const ls = new LineSegments(geo, mat); ls.frustumCulled = false; parent.add(ls);
  const drops = Array.from({ length: N }, () => ({ x: rnd(-6, 6), y: rnd(0, 7), z: rnd(-6, 6), v: rnd(7, 10) }));
  return {
    update(dt: number, cx: number, cz: number, level: number) {
      mat.opacity = 0.5 * level; ls.visible = level > 0.02;
      if (!ls.visible) return;
      const a = geo.attributes.position as Float32BufferAttribute;
      drops.forEach((d, i) => {
        d.y -= d.v * dt; if (d.y < 0) { d.y = 7; d.x = rnd(-6, 6); d.z = rnd(-6, 6); }
        a.setXYZ(i * 2, cx + d.x, d.y, cz + d.z); a.setXYZ(i * 2 + 1, cx + d.x - 0.05, d.y + 0.35, cz + d.z - 0.05);
      });
      a.needsUpdate = true;
    },
  };
}

/* ---------- the cast ---------- */
export function createCritters(parent: Group, nIslands: number) {
  const items: CritterItem[] = [];
  const at = (i: number, x: number, z: number) => ({ x: islandPos(i).x + x, z: islandPos(i).z + z });

  /* cat on the workshop island */
  const cat = catModel(); parent.add(cat.g);
  const catW: Walker = { ...at(1, -1.2, 3.1), face: 2.2, g: cat.g };
  const catHome = { x: catW.x, z: catW.z };
  const catIt: CritterItem = { kind: 'cat', id: 'cat', x: catW.x, z: catW.z, r: 1.5, label: 'Pet the cat', index: 1 };
  items.push(catIt);
  let catState: 'sleep' | 'wake' | 'flee' | 'back' = 'sleep', catT = 0, trust = 0.2, purrT = 0, petFx = 0;

  /* dog on the hangar island */
  const dog = dogModel(); parent.add(dog.g);
  const dogW: Walker = { ...at(0, -2.5, 3.0), face: 0, g: dog.g };
  const dogHome = { x: dogW.x, z: dogW.z };
  const dogIt: CritterItem = { kind: 'dog', id: 'dog', x: dogW.x, z: dogW.z, r: 1.6, label: 'Pet the dog', index: 0 };
  items.push(dogIt);
  let dogState: 'idle' | 'greet' | 'fetch' | 'return' | 'chase' | 'kneel' = 'idle', dogT = 0, greetCd = 4, chaseCd = 0, dogWag = 0, wander = { x: dogW.x, z: dogW.z }, wanderT = 0, dogSpeed = 0;

  /* magpies on the sjce island */
  const mags = [0, 1].map((k) => {
    const m = birdModel(0x2a2521, 0xf3ecd9, 1.1); parent.add(m.g);
    const home = at(2, -2.6 + k * 1.1, 2.7 - k * 0.6);
    return { ...m, w: { ...home, face: rnd(0, 6), g: m.g } as Walker, home, t: rnd(0, 3), hop: 0, fly: 0, to: { ...home }, y: 0 };
  });

  /* gulls circling the middle of the chain */
  const gulls = [0, 1, 2].map((k) => {
    const b = birdModel(0xf6f3ec, 0x9aa6b4, 1.5); parent.add(b.g);
    return { ...b, ang: k * 2.1, rad: 5.2 + k * 0.9, h: 3.2 + k * 0.7, sp: 0.35 + k * 0.05 };
  });

  /* the rat on the last island */
  const rat = ratModel(); parent.add(rat.g);
  const ratHome = at(nIslands - 1, 2.6, -2.7);
  const ratW: Walker = { ...ratHome, face: 3.9, g: rat.g };
  let ratState: 'sniff' | 'flee' | 'winded' | 'hidden' = 'sniff', ratT = 0, stamina = 4, ratCd = 0, ratTarget = { ...ratHome };
  const ratIt: CritterItem = { kind: 'rat', id: 'rat', x: ratW.x, z: ratW.z, r: 0, label: '', index: nIslands - 1 };

  /* a cab on the bridge before the last island */
  const cab = cabModel(); parent.add(cab);
  const cp = islandPos(nIslands - 2), cq = islandPos(nIslands - 1), zb = (cp.z + cq.z) / 2;
  const cabX0 = cp.x + HALF - 1.6, cabX1 = cq.x - HALF + 1.6;
  const cabS = { x: cabX0, dir: 1, v: 0, wait: 0, honkCd: 0, turn: 0 };
  cab.position.set(cabS.x, 0, zb);

  /* the ferry */
  const boat = boatModel(); parent.add(boat);
  const D1 = { x: islandPos(nIslands - 1).x + HALF + 1.9, z: islandPos(nIslands - 1).z };
  const D0 = { x: islandPos(0).x - HALF - 1.9, z: islandPos(0).z };
  const route = [D1, { x: D1.x + 1.6, z: D1.z + 3.6 }, { x: D1.x - 1, z: 7.6 }, { x: D0.x + 2, z: 7.6 }, { x: D0.x - 1.6, z: D0.z + 3.6 }, D0];
  const segLen = route.slice(1).map((p, i) => Math.hypot(p.x - route[i].x, p.z - route[i].z));
  const total = segLen.reduce((a, b) => a + b, 0);
  boat.position.set(D1.x, -0.25, D1.z); boat.rotation.y = Math.PI / 2;
  const ferryIt: CritterItem = { kind: 'ferry', id: 'ferry', x: D1.x - 1.4, z: D1.z, r: 2.4, label: 'Take the ferry home', index: nIslands - 1 };
  items.push(ferryIt);
  const ferry = { phase: 'docked' as 'docked' | 'boarding' | 'sailing' | 'landing', dist: 0, v: 0, t: 0, px: 0, py: 0, pz: 0, arrive: false };
  const posAt = (d: number) => {
    let r = d;
    for (let i = 0; i < segLen.length; i++) {
      if (r <= segLen[i]) { const k = r / segLen[i], a = route[i], b = route[i + 1]; return { x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k, h: Math.atan2(b.x - a.x, b.z - a.z) }; }
      r -= segLen[i];
    }
    const a = route[route.length - 2], b = route[route.length - 1];
    return { x: b.x, z: b.z, h: Math.atan2(b.x - a.x, b.z - a.z) };
  };

  const dust = makeDust(parent), rain = makeRain(parent);
  const rainIsland = Math.min(3, nIslands - 1);
  let rainLevel = 0;

  /* flat list of everything the world should treat as a pickable item */
  const heartAt = (w: Walker, y: number, env: Env, text: string, ms = 1700) => env.say(w.x, y, w.z, text, ms);

  function update(env: Env) {
    const { dt, t } = env;
    const pd = (x: number, z: number) => Math.hypot(env.px - x, env.pz - z);

    /* ----- cat ----- */
    {
      const d = pd(catW.x, catW.z);
      petFx = Math.max(0, petFx - dt);
      if (catState === 'sleep') {
        if (d < 2.6 && env.pspeed < 2.2) { catT += dt; if (catT > 0.9) { catState = 'wake'; catT = 0; } } else catT = 0;
        if (env.pspeed > 4 && d < 2.3) { catState = 'flee'; catT = 0; heartAt(catW, 0.9, env, '!'); env.audio.voice('meow'); }
      } else if (catState === 'wake') {
        catW.face += angDiff(catW.face, Math.atan2(env.px - catW.x, env.pz - catW.z)) * (1 - Math.exp(-dt * 4));
        if (d > 4.2 || env.pspeed > 4) { catState = d > 4.2 ? 'sleep' : 'flee'; if (catState === 'flee') heartAt(catW, 0.9, env, '!'); }
        if (t % 7 < dt) { heartAt(catW, 0.9, env, 'mrrp'); env.audio.voice('meow'); }
      } else if (catState === 'flee') {
        catT += dt;
        const ax = catW.x - env.px, az = catW.z - env.pz, am = Math.hypot(ax, az) || 1;
        steer(catW, env, catW.x + (ax / am) * 2, catW.z + (az / am) * 2, 2.6, 10);
        if (catT > 1.6) { catState = 'back'; catT = 0; }
      } else {
        const rem = steer(catW, env, catHome.x, catHome.z, 0.9, 5);
        if (rem < 0.05) { catState = d < 3 ? 'wake' : 'sleep'; }
      }
      const asleep = catState === 'sleep';
      const walking = catState === 'flee' || catState === 'back';
      cat.head.position.y += ((asleep ? 0.2 : 0.3) - cat.head.position.y) * (1 - Math.exp(-dt * 6));
      cat.head.position.z += ((asleep ? 0.26 : 0.3) - cat.head.position.z) * (1 - Math.exp(-dt * 6));
      cat.head.rotation.x += ((asleep ? 0.6 : 0) - cat.head.rotation.x) * (1 - Math.exp(-dt * 6));
      cat.body.scale.y += ((asleep ? 0.78 : 1) - cat.body.scale.y) * (1 - Math.exp(-dt * 6));
      cat.tail.rotation.y = Math.sin(t * (walking ? 6 : 1.6)) * (asleep ? 0.2 : 0.5);
      cat.body.position.y = asleep ? Math.sin(t * 1.8) * 0.006 : 0;
      cat.legs.forEach((l, i) => { l.rotation.x = walking ? Math.sin(t * 14 + (i % 2) * Math.PI) * 0.7 : 0; l.visible = !asleep; });
      if (petFx > 0 && t % 0.4 < dt) { dust.emit(catW.x, 0.5, catW.z, 1, 0.05, 0.5); }
      place(catW);
      catIt.x = catW.x; catIt.z = catW.z;
      purrT = Math.max(0, purrT - dt);
    }

    /* ----- dog ----- */
    {
      const d = pd(dogW.x, dogW.z);
      const b = env.ball;
      greetCd = Math.max(0, greetCd - dt); chaseCd = Math.max(0, chaseCd - dt); dogT += dt; dogWag = Math.max(0, dogWag - dt);
      const ballLoose = (b.mode === 'fly' || (b.mode === 'rest' && b.thrown)) && env.walkable(b.x, b.z);
      let moving = false, spd = 0;
      if (dogState === 'kneel') {
        if (dogT > 2.2) dogState = 'idle';
      } else if (dogState === 'fetch') {
        if (!ballLoose && b.mode !== 'carried') dogState = 'idle';
        else {
          const rem = steer(dogW, env, b.x, b.z, 4.4, 9, 0.2); moving = true; spd = 4.4;
          if (rem < 0.4 && b.mode !== 'fly') { b.mode = 'carried'; b.thrown = false; dogState = 'return'; dogT = 0; env.audio.voice('woof'); heartAt(dogW, 0.9, env, 'Woof!'); }
        }
      } else if (dogState === 'return') {
        if (b.mode !== 'carried') dogState = 'idle';
        else {
          steer(dogW, env, env.px, env.pz, 3.6, 8, 0.2); moving = true; spd = 3.6;
          if (d < 1.1) {
            b.mode = 'rest'; b.thrown = false; b.x = dogW.x + Math.sin(dogW.face) * 0.5; b.z = dogW.z + Math.cos(dogW.face) * 0.5; b.y = 0.17; b.vx = b.vy = b.vz = 0;
            dogState = 'idle'; dogT = 0; dogWag = 3; heartAt(dogW, 0.9, env, '♥'); env.audio.voice('woof');
          }
        }
      } else if (dogState === 'chase') {
        steer(dogW, env, env.px, env.pz, 3.4, 8, 0.2); moving = true; spd = 3.4;
        if (dogT > 3 || env.pspeed < 2) { dogState = 'idle'; dogT = 0; }
      } else if (dogState === 'greet') {
        const rem = steer(dogW, env, env.px, env.pz, 2.4, 7, 0.2); moving = rem > 1.2; spd = 2.4; dogWag = 1;
        if (rem < 1.2 || dogT > 4) { dogState = 'idle'; dogT = 0; }
      } else {
        if (ballLoose && d < 9 && b.mode !== 'carried') { dogState = 'fetch'; dogT = 0; }
        else if (env.skating && env.pspeed > 4 && d < 4 && chaseCd <= 0) { dogState = 'chase'; dogT = 0; chaseCd = 12; env.audio.voice('woof'); heartAt(dogW, 0.9, env, '!'); }
        else if (d < 3.6 && greetCd <= 0 && b.mode !== 'held') { dogState = 'greet'; dogT = 0; greetCd = 20; env.audio.voice('woof'); heartAt(dogW, 0.9, env, 'Woof!'); }
        else {
          wanderT -= dt;
          if (wanderT <= 0) { wanderT = rnd(2.5, 6); wander = { x: dogHome.x + rnd(-1.4, 1.4), z: dogHome.z + rnd(-0.4, 0.5) }; }
          const rem = steer(dogW, env, wander.x, wander.z, 0.9, 5, 0.2); moving = rem > 0.08; spd = 0.9;
        }
      }
      dogSpeed += (spd - dogSpeed) * (1 - Math.exp(-dt * 8));
      dog.mouth.visible = b.mode === 'carried';
      if (b.mode === 'carried') { const mw = dog.mouth.getWorldPosition(dog.mouth.position.clone()); b.x = mw.x; b.y = mw.y; b.z = mw.z; }
      const gallop = dogSpeed > 3;
      dog.legs.forEach((l, i) => { l.rotation.x = moving ? Math.sin(t * (gallop ? 18 : 10) + (i % 2 ? Math.PI : 0) + (i > 1 ? 0.6 : 0)) * (gallop ? 0.8 : 0.5) : 0; });
      dog.body.position.y = moving ? Math.abs(Math.sin(t * (gallop ? 18 : 10))) * (gallop ? 0.045 : 0.012) : 0;
      dog.body.rotation.x = gallop ? -0.08 : 0;
      dog.tail.rotation.y = Math.sin(t * 14) * (dogWag > 0 ? 0.7 : 0.12);
      dog.head.rotation.x = dogState === 'kneel' ? 0.3 : 0;
      place(dogW);
      dogIt.x = dogW.x; dogIt.z = dogW.z;
      if (dogState === 'chase' && dogT < dt * 2) dust.emit(dogW.x, 0.05, dogW.z, 2);
    }

    /* ----- magpies ----- */
    mags.forEach((m, k) => {
      const d = pd(m.w.x, m.w.z);
      m.t -= dt;
      if (m.fly > 0) {
        m.fly -= dt;
        const rem = steer(m.w, env, m.to.x, m.to.z, 2.6, 10, 0.05);
        m.y = Math.sin((1 - m.fly / 1.2) * Math.PI) * 0.8;
        const f = Math.sin(t * 40) * 0.9; m.wl.rotation.z = f; m.wr.rotation.z = -f;
        if (m.fly <= 0 || rem < 0.05) { m.fly = 0; m.y = 0; }
      } else {
        m.wl.rotation.z = m.wr.rotation.z = 0.05;
        if (d < 1.5 || (env.skating && d < 2.6)) {
          m.fly = 1.2; const a = Math.atan2(m.w.x - env.px, m.w.z - env.pz);
          const to = { x: m.w.x + Math.sin(a) * 2.8, z: m.w.z + Math.cos(a) * 2.8 };
          m.to = env.walkable(to.x, to.z) ? to : { ...m.home }; env.audio.voice('chirp');
        } else if (m.t <= 0) {
          m.t = rnd(0.5, 1.8);
          const tx = m.home.x + rnd(-1.2, 1.2), tz = m.home.z + rnd(-0.8, 0.8);
          if (spot(env, tx, tz, 0.1)) { m.to = { x: tx, z: tz }; m.hop = 0.25; }
          if (d < 5 && Math.random() < 0.3) env.audio.voice('chirp');
        }
        if (m.hop > 0) { m.hop -= dt; steer(m.w, env, m.to.x, m.to.z, 0.9, 12, 0.05); m.y = Math.abs(Math.sin(m.hop * 12)) * 0.06; } else m.y = 0;
      }
      place(m.w, m.y);
      void k;
    });

    /* ----- gulls ----- */
    const mid = islandPos(Math.floor(nIslands / 2));
    gulls.forEach((g, k) => {
      g.ang += dt * g.sp;
      const x = mid.x + Math.cos(g.ang) * g.rad * 1.5, z = mid.z + Math.sin(g.ang) * g.rad;
      g.g.position.set(x, g.h + Math.sin(t * 0.7 + k) * 0.35, z);
      g.g.rotation.y = -g.ang;
      g.g.rotation.z = -0.25;
      const f = Math.sin(t * (7 + k)) * 0.5;
      g.wl.rotation.z = f; g.wr.rotation.z = -f;
      if (Math.abs(g.g.position.x - env.px) < 5 && Math.random() < dt * 0.05) env.audio.voice('gull');
    });

    /* ----- rat ----- */
    {
      const d = pd(ratW.x, ratW.z);
      ratCd = Math.max(0, ratCd - dt); ratT -= dt;
      rat.g.visible = ratState !== 'hidden';
      if (ratState === 'hidden') {
        if (ratT <= 0 && d > 5) { ratState = 'sniff'; ratW.x = ratHome.x; ratW.z = ratHome.z; stamina = 4; ratT = 0; }
      } else if (ratState === 'sniff') {
        if (ratT <= 0) { ratT = rnd(1.2, 3); ratTarget = { x: ratHome.x + rnd(-1.4, 1.2), z: ratHome.z + rnd(-1, 1.4) }; if (!spot(env, ratTarget.x, ratTarget.z, 0.1)) ratTarget = { ...ratHome }; }
        steer(ratW, env, ratTarget.x, ratTarget.z, 0.6, 8, 0.1);
        if (d < 2.4) { ratState = 'flee'; env.audio.voice('squeak'); heartAt(ratW, 0.5, env, '!', 900); }
      } else if (ratState === 'flee') {
        const base = Math.atan2(ratW.x - env.px, ratW.z - env.pz);
        let moved = false;
        for (const off of [0, 0.7, -0.7, 1.4, -1.4, 2.1, -2.1]) {
          const a = base + off, tx = ratW.x + Math.sin(a) * 0.6, tz = ratW.z + Math.cos(a) * 0.6;
          if (spot(env, tx, tz, 0.1)) { steer(ratW, env, tx, tz, stamina > 0 ? 1.9 : 0.5, 14, 0.1); moved = true; break; }
        }
        void moved;
        stamina -= dt;
        if (stamina <= 0) { ratState = 'winded'; ratT = 2.5; heartAt(ratW, 0.6, env, 'huff… huff…', 2300); }
        else if (d > 4.5) { ratState = 'sniff'; ratT = 0; }
        if (Math.sin(t * 20) > 0.99) env.audio.voice('squeak');
      } else if (ratState === 'winded') {
        if (ratT <= 0) { ratState = 'flee'; stamina = 2; }
        if (d > 5) { ratState = 'sniff'; stamina = 4; }
      }
      if (ratState !== 'hidden' && d < 0.55 && env.pmode === 'walk') {
        ratState = 'hidden'; ratT = 12; rat.g.visible = false; dust.emit(ratW.x, 0.1, ratW.z, 6, 0.5); env.onRat();
      }
      rat.body.position.y = ratState === 'flee' ? Math.abs(Math.sin(t * 26)) * 0.02 : 0;
      rat.pizza.position.y = 0.17 + (ratState === 'winded' ? -0.02 : 0);
      place(ratW);
      ratIt.x = ratW.x; ratIt.z = ratW.z;
    }

    /* ----- cab ----- */
    {
      const c = cabS;
      c.honkCd = Math.max(0, c.honkCd - dt);
      const ahead = (env.px - c.x) * c.dir;
      const inLane = Math.abs(env.pz - zb) < 0.75 && ahead > -0.2 && ahead < 2.6 && env.pmode === 'walk';
      const edge = (c.dir > 0 ? cabX1 - c.x : c.x - cabX0);
      let target = inLane ? 0 : 1.7;
      if (edge < 1.2) target = Math.min(target, Math.max(0, edge) * 1.2 + 0.2);
      c.v += (target - c.v) * (1 - Math.exp(-dt * (target < c.v ? 4 : 1.6)));
      if (inLane && c.v < 0.15) { c.wait += dt; if (c.wait > 1.4 && c.honkCd <= 0) { c.honkCd = 4; env.audio.voice('honk'); env.say(c.x, 1.1, zb, 'Beep!', 1200); } } else c.wait = 0;
      c.x += c.dir * c.v * dt;
      if (edge < 0.15 && !inLane) { c.turn += dt; if (c.turn > 1) { c.dir = -c.dir; c.turn = 0; } } else c.turn = 0;
      const wantH = c.dir > 0 ? Math.PI / 2 : -Math.PI / 2;
      cab.rotation.y += angDiff(cab.rotation.y, wantH) * (1 - Math.exp(-dt * 5));
      cab.position.set(c.x, 0.02 + Math.sin(t * 9) * 0.004 * c.v, zb);
    }

    /* ----- ferry ----- */
    {
      const f = ferry;
      boat.position.y = -0.25 + Math.sin(t * 1.3) * 0.04;
      boat.rotation.z = Math.sin(t * 0.9) * 0.015;
      if (f.phase === 'boarding') {
        f.t += dt;
        const k = Math.min(1, f.t / 0.9), e = k * k * (3 - 2 * k);
        f.px = f.px + (boat.position.x - f.px) * e * 0.35; f.pz = f.pz + (boat.position.z - f.pz) * e * 0.35; f.py = Math.sin(k * Math.PI) * 0.4 + 0.1 * k;
        if (k >= 1) { f.phase = 'sailing'; f.t = 0; f.dist = 0; f.v = 0; env.audio.voice('horn'); }
      } else if (f.phase === 'sailing') {
        const remain = total - f.dist;
        const vMax = 2.4;
        f.v = Math.min(f.v + 0.9 * dt, vMax, Math.sqrt(2 * 0.9 * Math.max(0, remain)) + 0.15);
        f.dist = Math.min(total, f.dist + f.v * dt);
        const p = posAt(f.dist);
        boat.position.x = p.x; boat.position.z = p.z;
        boat.rotation.y += angDiff(boat.rotation.y, p.h) * (1 - Math.exp(-dt * 4));
        f.px = p.x; f.pz = p.z; f.py = 0.3;
        if (f.dist >= total - 0.01) { f.phase = 'landing'; f.t = 0; env.audio.voice('horn'); }
      } else if (f.phase === 'landing') {
        f.t += dt;
        if (f.t > 0.9) { f.arrive = true; }
      }
    }

    dust.update(dt);
    rainLevel += ((Math.abs(env.px - islandPos(rainIsland).x) < HALF + 1 ? 1 : 0) - rainLevel) * (1 - Math.exp(-dt * 1.2));
    rain.update(dt, env.px, env.pz, rainLevel);
    env.audio.rain(rainLevel);
  }

  return {
    items, ferry, boat, dust, ferryDock: D1, ferryHome: { x: islandPos(0).x - 0.8, z: islandPos(0).z + 1.8 },
    startFerry(px: number, pz: number) { ferry.phase = 'boarding'; ferry.t = 0; ferry.px = px; ferry.pz = pz; ferry.py = 0; ferry.arrive = false; },
    endFerry() { ferry.phase = 'docked'; ferry.arrive = false; boat.position.set(D1.x, -0.25, D1.z); boat.rotation.y = Math.PI / 2; },
    petCat(env: Env) {
      trust = Math.min(1, trust + 0.15); petFx = 1.5;
      if (catState === 'sleep') catState = 'wake';
      env.audio.voice('purr'); purrT = 1; env.say(catW.x, 0.9, catW.z, trust > 0.6 ? '♥' : 'mrrp', 1700);
    },
    petDog(env: Env) {
      dogState = 'kneel'; dogT = 0; dogWag = 3; env.audio.voice('woof'); env.say(dogW.x, 0.9, dogW.z, '♥', 1700);
    },
    update,
  };
}

export type Critters = ReturnType<typeof createCritters>;
