import {
  CylinderGeometry, DoubleSide, Group, Mesh, MeshBasicMaterial, PlaneGeometry, BufferAttribute,
  BufferGeometry, Points, PointsMaterial, Color,
} from 'three';
import {
  PAL, ball, blob, box, clay, cone, createQuad, cyl, flatTexture, pine, redMat, ring, tree, type Quad,
} from './clay';

export const SIZE = 8;
export const SPACING = 10;
export const HALF = 3.75; // walkable half-width of an island
const BRIDGE_HALF = 0.6;

export type ItemKind = 'pin' | 'postcard' | 'drone' | 'pigeons' | 'ball' | 'bench' | 'cat' | 'dog' | 'rat' | 'ferry';
export type Item = {
  kind: ItemKind;
  id: string;
  x: number;
  z: number;
  r: number;
  label: string;
  /** Bench facing, radians (seat looks along this heading). */
  rot?: number;
  marker?: Group;
};
export type Solid = { x: number; z: number; r: number; h: number };
type Local = { group: Group; solids: Solid[]; items: Item[]; update(t: number, dt: number): void };

export const islandPos = (i: number) => ({ x: i * SPACING, z: i % 2 ? 0.45 : -0.45 });

/* ---------- shared pieces ---------- */

function slab(): Group {
  const g = new Group();
  g.add(box(SIZE, 0.7, SIZE, PAL.cream, 0, -0.7, 0, 0.18));
  g.add(box(SIZE - 0.6, 0.55, SIZE - 0.6, PAL.sand, 0, -1.25, 0, 0.14));
  const tip = new Mesh(new CylinderGeometry(2.8, 0.6, 1.2, 4, 1), clay(PAL.rock));
  tip.rotation.y = Math.PI / 4;
  tip.position.y = -1.85;
  tip.castShadow = true;
  g.add(tip);
  return g;
}

function pinMarker(): Group {
  const g = new Group();
  const body = cone(0.2, 0.5, redMat, 0, 0, 0, 20);
  body.rotation.x = Math.PI;
  body.position.y = 0.3;
  g.add(body, ball(0.26, redMat, 0, 0.72, 0));
  const dot = ball(0.09, PAL.white, 0, 0.74, 0.2);
  g.add(dot);
  g.position.y = 1.05;
  const wrap = new Group();
  wrap.add(g);
  const base = ring(0.5, 0.035, redMat, 0, 0.03, 0);
  base.castShadow = false;
  wrap.add(base);
  wrap.userData.bobber = g;
  return wrap;
}

function postcardMarker(stamp: string): Group {
  const tex = flatTexture(160, 210, (c, w, h) => {
    c.fillStyle = '#fff4dc';
    c.fillRect(0, 0, w, h);
    c.strokeStyle = '#c4452f';
    c.lineWidth = 6;
    c.strokeRect(10, 10, w - 20, h - 20);
    c.fillStyle = '#c4452f';
    c.font = 'bold 26px sans-serif';
    c.textAlign = 'center';
    c.fillText(stamp, w / 2, 112);
    c.font = '15px sans-serif';
    c.fillText('POSTCARD', w / 2, 140);
    c.fillRect(w - 50, 22, 28, 34);
    c.fillStyle = '#fff4dc';
    c.fillRect(w - 46, 26, 20, 26);
  });
  const g = new Group();
  const post = cyl(0.04, 0.05, 0.7, PAL.rock, 0, 0, 0, 10);
  const card = new Group();
  card.add(box(0.62, 0.8, 0.05, PAL.cream, 0, 0, 0, 0.02));
  const face = new Mesh(new PlaneGeometry(0.56, 0.74), new MeshBasicMaterial({ map: tex }));
  face.position.set(0, 0.4, 0.03);
  card.add(face);
  card.position.y = 0.7;
  g.add(post, card);
  g.userData.bobber = card;
  const base = ring(0.5, 0.035, redMat, 0, 0.03, 0);
  base.castShadow = false;
  g.add(base);
  return g;
}

function bench(x: number, z: number, rot: number): Group {
  const g = new Group();
  g.add(box(1.5, 0.1, 0.5, PAL.apricot, 0, 0.42, 0, 0.04));
  g.add(box(1.5, 0.4, 0.08, PAL.apricot, 0, 0.55, -0.24, 0.04));
  [-0.6, 0.6].forEach((dx) => g.add(box(0.1, 0.42, 0.44, PAL.rockDark, dx, 0, 0, 0.03)));
  g.position.set(x, 0, z);
  g.rotation.y = rot;
  return g;
}

function building(w: number, h: number, d: number, wall: number, roof: number | null, x: number, z: number) {
  const g = new Group();
  g.add(box(w, h, d, wall, 0, 0, 0, 0.1));
  if (roof !== null) {
    const r = new Mesh(new CylinderGeometry(Math.max(w, d) * 0.62, Math.max(w, d) * 0.62, w > d ? w + 0.2 : d + 0.2, 3), clay(roof));
    r.castShadow = true;
    if (w > d) { r.rotation.z = Math.PI / 2; r.scale.set(d / Math.max(w, d) * 0.9, 1, 0.9); }
    else { r.rotation.x = Math.PI / 2; r.scale.set(0.9, 1, w / Math.max(w, d) * 0.9); }
    r.rotation.y = 0;
    r.position.y = h + 0.18;
    g.add(r);
  }
  g.position.set(x, 0, z);
  return g;
}

/** Window strips on the +z face. */
function windows(g: Group, n: number, w: number, h: number, y: number, z: number, span: number, color: number = PAL.sea) {
  for (let i = 0; i < n; i++) g.add(box(w, h, 0.05, color, -span / 2 + (span / (n - 1 || 1)) * i, y, z, 0.02));
}

type Ctx = { solids: Solid[]; items: Item[]; group: Group; anim: ((t: number, dt: number) => void)[] };
const mk = (): Ctx => ({ solids: [], items: [], group: (() => { const g = new Group(); g.add(slab()); return g; })(), anim: [] });
const done = (c: Ctx): Local => ({ group: c.group, solids: c.solids, items: c.items, update: (t, dt) => c.anim.forEach((f) => f(t, dt)) });

function addPin(c: Ctx, id: string, x: number, z: number, label: string, r = 1.3) {
  const m = pinMarker();
  m.position.set(x, 0, z);
  c.group.add(m);
  c.items.push({ kind: 'pin', id, x, z, r, label, marker: m });
}
function addCard(c: Ctx, id: string, stamp: string, x: number, z: number) {
  const m = postcardMarker(stamp);
  m.position.set(x, 0, z);
  c.group.add(m);
  c.items.push({ kind: 'postcard', id, x, z, r: 1.2, label: 'Read the postcard', marker: m });
}
function addBench(c: Ctx, x: number, z: number, rot: number) {
  c.group.add(bench(x, z, rot));
  c.items.push({ kind: 'bench', id: 'bench', x, z, r: 1.2, label: 'Sit', rot });
}
const solid = (c: Ctx, x: number, z: number, r: number, h: number) => c.solids.push({ x, z, r, h });

/* ---------- islands ---------- */

function hangar(): Local & { quadHome: { x: number; z: number } } {
  const c = mk();
  const shed = building(2.8, 1.5, 2.2, PAL.white, PAL.apricot, -2.1, -2.2);
  shed.add(box(1.1, 1.1, 0.06, PAL.ink, 0, 0, 1.12, 0.03), box(0.6, 0.4, 0.06, PAL.sea, -0.9, 0.7, 1.12, 0.02));
  c.group.add(shed);
  solid(c, -2.1, -2.2, 1.7, 2.6);
  c.group.add(cyl(1.55, 1.6, 0.08, PAL.white, 1.0, 0, 0.9, 48), ring(1.3, 0.04, redMat, 1.0, 0.09, 0.9), ring(1.0, 0.025, redMat, 1.0, 0.09, 0.9));
  c.items.push({ kind: 'drone', id: 'drone', x: 1.0, z: 0.9, r: 2.3, label: 'Fly the drone' });
  // Survey patch with a dashed boundary and a flown path.
  const field = group2(box(2.6, 0.05, 2.0, PAL.sage, 0, 0, 0, 0.03), [2.0, -1.9]);
  c.group.add(field);
  for (let i = 0; i < 6; i++) c.group.add(box(2.2, 0.02, 0.05, PAL.orange, 2.0, 0.05, -2.6 + i * 0.34, 0));
  [[-1.2, -1], [1.2, -1], [1.2, 1], [-1.2, 1]].forEach(([dx, dz]) => c.group.add(cyl(0.04, 0.04, 0.5, PAL.ink, 2.0 + dx, 0, -1.9 + dz, 8), box(0.22, 0.13, 0.02, PAL.red, 2.13 + dx, 0.34, -1.9 + dz, 0)));
  addPin(c, 'sweepsar', 2.0, -1.9, 'Open SweepSAR');
  // Ground station.
  const gs = new Group();
  gs.add(box(1.8, 0.1, 0.9, PAL.sand, 0, 0.5, 0, 0.04));
  [[-0.8, -0.35], [0.8, -0.35], [-0.8, 0.35], [0.8, 0.35]].forEach(([x, z]) => gs.add(cyl(0.05, 0.05, 0.5, PAL.rock, x, 0, z, 8)));
  gs.add(box(0.9, 0.6, 0.06, PAL.ink, -0.3, 0.6, -0.2, 0.03), box(0.78, 0.46, 0.02, PAL.sea, -0.3, 0.67, -0.16, 0.01));
  gs.add(box(0.6, 0.12, 0.3, PAL.white, 0.5, 0.6, 0.1, 0.05), cyl(0.02, 0.02, 0.3, PAL.ink, 0.38, 0.72, 0.1, 6), cyl(0.02, 0.02, 0.3, PAL.ink, 0.62, 0.72, 0.1, 6));
  gs.position.set(-2.5, 0, 2.0);
  c.group.add(gs);
  c.group.add(cyl(0.07, 0.1, 2.0, PAL.white, -3.3, 0, 1.0, 12));
  const dish = new Group();
  const bowl = new Mesh(new CylinderGeometry(0.5, 0.1, 0.22, 24, 1, true), clay(PAL.cream).clone());
  (bowl.material as { side: number }).side = DoubleSide;
  bowl.rotation.x = Math.PI / 2;
  bowl.castShadow = true;
  dish.add(bowl, ball(0.05, redMat, 0, 0, 0.4));
  dish.position.set(-3.3, 2.1, 1.0);
  c.group.add(dish);
  c.anim.push((t) => { dish.rotation.y = Math.sin(t * 0.5) * 0.8 - 0.3; });
  solid(c, -2.5, 2.0, 1.0, 1.1);
  addPin(c, 'walle', -2.5, 2.0, 'Open Walle GCS');
  addCard(c, 'hangar', 'HANGAR', -0.7, -0.9);
  addBench(c, 0.5, -3.1, 0);
  c.items.push({ kind: 'pigeons', id: 'pigeons', x: 3.0, z: 2.4, r: 1.6, label: 'Feed the pigeons' });
  c.items.push({ kind: 'ball', id: 'ball', x: 3.0, z: 0.0, r: 1.0, label: 'Pick up the ball' });
  c.group.add(tree(-3.2, -0.2, 1), pine(3.2, -3.2, 1.1), pine(3.5, -2.6, 0.8), tree(-1.0, 3.3, 0.8));
  return { ...done(c), quadHome: { x: 1.0, z: 0.9 } };
}

function group2(m: Mesh, pos: [number, number]): Mesh {
  m.position.x = pos[0];
  m.position.z = pos[1];
  return m;
}

function workshop(): Local {
  const c = mk();
  // The bench: a flight-controller board and a Jetson side by side.
  c.group.add(box(5.6, 0.12, 1.5, PAL.sand, 0, 0.55, -2.4, 0.05));
  [-2.5, 2.5].forEach((x) => c.group.add(box(0.14, 0.55, 1.3, PAL.rockDark, x, 0, -2.4, 0.04)));
  const pcb = new Group();
  pcb.add(box(1.5, 0.08, 1.2, PAL.sage, 0, 0, 0, 0.03), box(0.5, 0.1, 0.5, PAL.ink, -0.1, 0.08, 0, 0.03));
  for (let i = 0; i < 4; i++) pcb.add(box(0.14, 0.1, 0.3, PAL.white, -0.62, 0.08, -0.4 + i * 0.27, 0.02));
  for (let i = 0; i < 5; i++) pcb.add(cyl(0.06, 0.06, 0.14, PAL.orange, 0.3 + (i % 3) * 0.16, 0.08, -0.3 + Math.floor(i / 3) * 0.2, 10));
  pcb.position.set(-1.6, 0.67, -2.4);
  c.group.add(pcb);
  const jet = new Group();
  jet.add(box(1.5, 0.08, 1.2, PAL.sageDark, 0, 0, 0, 0.03), box(1.0, 0.16, 0.8, PAL.rock, 0, 0.08, 0, 0.03));
  for (let i = 0; i < 7; i++) jet.add(box(0.04, 0.22, 0.7, PAL.rockDark, -0.4 + i * 0.13, 0.24, 0, 0.01));
  const fan = cyl(0.25, 0.25, 0.04, PAL.ink, 0, 0.46, 0, 20);
  fan.add(box(0.4, 0.03, 0.08, PAL.red, 0, 0.03, 0, 0.01));
  jet.add(fan);
  jet.position.set(1.0, 0.67, -2.4);
  c.group.add(jet);
  const cam = new Group();
  cam.add(box(0.8, 0.18, 0.2, PAL.ink, 0, 0, 0, 0.06));
  [-0.25, 0, 0.25].forEach((x, i) => cam.add(cyl(0.05, 0.05, 0.03, i === 1 ? PAL.red : PAL.sea, x, 0.05, 0.11, 12)));
  cam.position.set(2.2, 0.67, -2.0);
  c.group.add(cam);
  c.anim.push((_t, dt) => { fan.rotation.y += dt * 9; });
  solid(c, 0, -2.4, 3.0, 1.2);
  addPin(c, 'toolkit', -1.6, -1.45, 'Open droneforge-toolkit');
  addPin(c, 'drone15', 1.0, -1.45, 'Open Drone 1.5');
  // SLAM room that scans itself into points.
  c.group.add(box(3.4, 0.06, 3.0, PAL.white, 0.6, 0, 1.6, 0.02), box(3.4, 1.4, 0.1, PAL.sand, 0.6, 0, 0.15, 0.03), box(0.1, 1.4, 3.0, PAL.sand, -1.05, 0, 1.6, 0.03));
  const N = 1800;
  const pos = new Float32Array(N * 3), col = new Float32Array(N * 3);
  let s = 9;
  const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  const pts: number[][] = [];
  for (let i = 0; i < N; i++) {
    const k = rnd();
    let x = 0, y = 0, z = 0;
    if (k < 0.3) { x = -1 + rnd() * 3.2; z = 0.2 + rnd() * 2.8; }
    else if (k < 0.62) { x = -1 + rnd() * 3.2; z = 0.2; y = rnd() * 1.3; }
    else if (k < 0.86) { x = -1; z = 0.2 + rnd() * 2.8; y = rnd() * 1.3; }
    else { x = 0.6 + rnd() * 0.8; z = 1.6 + rnd() * 0.8; y = rnd() * 0.6; }
    pts.push([x + 0.0, y + 0.08, z, Math.hypot(x + 1, z - 0.2) + rnd() * 0.3]);
  }
  pts.sort((a, b) => a[3] - b[3]);
  const c1 = new Color(PAL.orange), c2 = new Color(PAL.red);
  pts.forEach((p, i) => {
    pos.set([p[0], p[1], p[2]], i * 3);
    const cc = c1.clone().lerp(c2, Math.min(1, p[1] / 1.3) * 0.7);
    col.set([cc.r, cc.g, cc.b], i * 3);
  });
  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(pos, 3));
  geo.setAttribute('color', new BufferAttribute(col, 3));
  const cloud = new Points(geo, new PointsMaterial({ size: 4, sizeAttenuation: false, vertexColors: true, transparent: true, opacity: 0.95, depthWrite: false }));
  cloud.frustumCulled = false;
  c.group.add(cloud);
  c.anim.push((t) => geo.setDrawRange(0, Math.floor(N * Math.min(1, (t * 0.14) % 1.3))));
  solid(c, -1.05, 1.6, 0.6, 1.4);
  addPin(c, 'slam', 0.9, 2.2, 'Open Visual SLAM');
  addCard(c, 'workshop', 'BENCH', -2.8, 0.6);
  addBench(c, -2.8, 3.0, Math.PI / 2);
  c.group.add(pine(3.2, 0.4, 1), tree(3.1, 3.2, 0.9));
  return done(c);
}

function sjce(): Local {
  const c = mk();
  const main = building(4.2, 1.7, 1.8, PAL.white, null, 0, -2.2);
  windows(main, 4, 0.5, 0.6, 0.7, 0.92, 3.0);
  main.add(box(1.0, 1.1, 0.5, PAL.sand, 0, 0, 1.1, 0.05), box(0.6, 0.8, 0.06, PAL.ink, 0, 0, 1.36, 0.03));
  main.add(box(1.2, 0.9, 1.2, PAL.peach, 0, 1.7, 0, 0.06), cone(0.85, 0.7, PAL.apricot, 0, 2.6, 0, 4));
  main.add(cyl(0.025, 0.025, 0.9, PAL.ink, 0, 3.2, 0, 6), box(0.5, 0.28, 0.03, PAL.red, 0.27, 3.75, 0, 0));
  c.group.add(main);
  solid(c, 0, -2.2, 2.2, 3.2);
  c.group.add(cyl(0.9, 0.95, 0.2, PAL.sand, 0.0, 0, 0.9, 32), cyl(0.12, 0.2, 0.6, PAL.white, 0, 0.2, 0.9, 12), ring(0.6, 0.06, PAL.sea, 0, 0.4, 0.9));
  solid(c, 0, 0.9, 1.0, 0.8);
  // IEEE signboard: the pin sits next to it.
  c.group.add(box(1.0, 0.6, 0.06, PAL.white, 2.3, 0.5, 1.1, 0.03), cyl(0.04, 0.04, 0.5, PAL.ink, 2.0, 0, 1.1, 6), cyl(0.04, 0.04, 0.5, PAL.ink, 2.6, 0, 1.1, 6));
  c.group.add(box(0.7, 0.14, 0.02, PAL.red, 2.3, 0.72, 1.14, 0));
  addPin(c, 'ieee', 2.3, 1.7, 'Open IEEE and leadership');
  addCard(c, 'sjce', 'SJCE', -2.5, 1.2);
  addBench(c, -2.6, -0.3, Math.PI / 2);
  c.group.add(tree(-3.2, -3.0, 1), tree(3.2, -3.0, 1.1), pine(3.3, 3.2, 1), tree(-3.1, 3.0, 0.9));
  return done(c);
}

function jayem(): Local {
  const c = mk();
  const hall = new Group();
  hall.add(box(4.2, 1.5, 2.2, PAL.white, 0, 0, 0, 0.08));
  for (let i = 0; i < 3; i++) {
    const t = box(1.4, 0.6, 2.2, PAL.apricot, -1.4 + i * 1.4, 1.5, 0, 0.04);
    t.rotation.z = 0; hall.add(t);
    hall.add(box(1.4, 0.04, 2.1, PAL.sea, -1.4 + i * 1.4 + 0.05, 1.7, 0, 0));
  }
  hall.add(box(1.4, 1.0, 0.06, PAL.ink, 0.2, 0, 1.12, 0.03), cyl(0.2, 0.26, 2.6, PAL.rock, 1.9, 0, -0.6, 16), cyl(0.28, 0.2, 0.2, PAL.red, 1.9, 2.6, -0.6, 16));
  hall.position.set(-1.0, 0, -2.1);
  c.group.add(hall);
  solid(c, -1.0, -2.1, 2.5, 2.6);
  const car = new Group();
  car.add(box(1.7, 0.45, 0.8, PAL.red, 0, 0.18, 0, 0.14), box(0.9, 0.4, 0.7, PAL.white, -0.1, 0.6, 0, 0.12));
  [[-0.55, 0.38], [0.55, 0.38], [-0.55, -0.38], [0.55, -0.38]].forEach(([x, z]) => {
    const w = cyl(0.2, 0.2, 0.14, PAL.ink, x, 0.0, z, 18);
    w.rotation.x = Math.PI / 2;
    w.position.y = 0.2;
    car.add(w);
  });
  car.position.set(1.6, 0, 1.0);
  car.rotation.y = -0.5;
  c.group.add(car);
  solid(c, 1.6, 1.0, 1.0, 1.0);
  addPin(c, 'embedded', 0.3, 1.8, 'Open automotive embedded');
  [[2.6, -0.6], [3.0, 0.0]].forEach(([x, z]) => c.group.add(box(0.5, 0.5, 0.5, PAL.sand, x, 0, z, 0.05)));
  addCard(c, 'jayem', 'JAYEM', -2.6, 1.4);
  addBench(c, -2.2, 3.1, 0);
  c.group.add(tree(3.3, 3.2, 1), pine(-3.3, -0.3, 1), pine(3.4, -3.3, 0.9));
  return done(c);
}

function psg(): Local {
  const c = mk();
  const block = new Group();
  block.add(box(4.0, 1.4, 1.6, PAL.white, 0, 0, 0, 0.08), box(1.1, 3.0, 1.1, PAL.peach, -1.7, 0, 0.0, 0.06));
  windows(block, 3, 0.5, 0.55, 0.55, 0.82, 2.4);
  const face = cyl(0.36, 0.36, 0.06, PAL.white, -1.7, 2.1, 0.58, 24);
  face.rotation.x = Math.PI / 2;
  face.position.y = 2.1;
  face.position.z = 0.58;
  block.add(face, box(0.04, 0.26, 0.03, PAL.ink, -1.7, 2.08, 0.63, 0), cone(0.8, 0.7, PAL.apricot, -1.7, 3.0, 0, 4));
  block.position.set(0.2, 0, -2.3);
  c.group.add(block);
  solid(c, 0.2, -2.3, 2.3, 3.5);
  // An open book as the pin's prop.
  c.group.add(box(0.8, 0.08, 0.6, PAL.white, 1.8, 0.2, 1.1, 0.03), box(0.04, 0.1, 0.6, PAL.red, 1.8, 0.2, 1.1, 0), cyl(0.5, 0.55, 0.2, PAL.sand, 1.8, 0, 1.1, 24));
  addPin(c, 'stack', 1.8, 1.1, 'Open my stack');
  addCard(c, 'psg', 'PSG', -2.5, 1.4);
  addBench(c, -0.4, 2.4, 0);
  c.group.add(tree(-3.2, -0.4, 1.1), tree(3.2, -0.4, 1), pine(3.3, 3.2, 1), tree(-3.2, 3.2, 0.9));
  return done(c);
}

function htic(): Local {
  const c = mk();
  const tower = new Group();
  tower.add(box(2.4, 3.2, 2.0, PAL.white, 0, 0, 0, 0.1));
  for (let r = 0; r < 4; r++) tower.add(box(2.0, 0.22, 0.05, PAL.sea, 0, 0.5 + r * 0.7, 1.02, 0.02));
  tower.add(cyl(0.03, 0.03, 1.2, PAL.ink, 0.6, 3.2, 0, 6), ball(0.07, redMat, 0.6, 4.4, 0), box(1.0, 0.3, 1.0, PAL.apricot, -0.5, 3.2, 0, 0.05));
  tower.position.set(-1.8, 0, -2.0);
  c.group.add(tower);
  solid(c, -1.8, -2.0, 1.8, 3.4);
  // Beacon for open source.
  c.group.add(cyl(0.45, 0.55, 0.3, PAL.white, 1.6, 0, -1.6, 28), cyl(0.22, 0.32, 1.6, PAL.white, 1.6, 0.3, -1.6, 24), cyl(0.34, 0.34, 0.12, PAL.red, 1.6, 1.9, -1.6, 24));
  const lamp = ball(0.2, new MeshBasicMaterial({ color: 0xffd9a8 }), 1.6, 2.25, -1.6);
  c.group.add(lamp);
  c.anim.push((t) => lamp.scale.setScalar(1 + Math.sin(t * 2.4) * 0.15));
  solid(c, 1.6, -1.6, 0.6, 2.2);
  addPin(c, 'oss', 1.6, -0.5, 'Open my open-source work');
  // Mailbox for contact.
  c.group.add(cyl(0.05, 0.05, 0.7, PAL.rockDark, 1.8, 0, 1.9, 8), box(0.6, 0.4, 0.4, PAL.red, 1.8, 0.7, 1.9, 0.12), box(0.4, 0.04, 0.04, PAL.white, 1.8, 0.92, 2.1, 0));
  addPin(c, 'hello', 1.8, 1.9, 'Say hello');
  addCard(c, 'htic', 'HTIC', -2.5, 1.2);
  addBench(c, -2.6, 3.0, 0);
  c.group.add(tree(-3.3, -0.2, 1), pine(3.3, 3.3, 1), tree(0.2, 3.3, 0.8));
  return done(c);
}

/* ---------- world assembly ---------- */

export type WorldItem = Item & { index: number };
export type Pigeon = { g: Group; home: { x: number; z: number }; to: { x: number; z: number }; t: number; fly: number; phase: number };

export type World = {
  group: Group;
  count: number;
  solids: Solid[];
  items: WorldItem[];
  quad: Quad;
  quadHome: { x: number; z: number };
  ballMesh: Group;
  ballHome: { x: number; z: number };
  pigeons: Pigeon[];
  update(t: number, dt: number): void;
  islandAt(x: number, z: number): number;
  walkable(x: number, z: number): boolean;
  route(from: { x: number; z: number }, to: { x: number; z: number }): { x: number; z: number }[];
  bounds(): { minX: number; maxX: number };
};

export function createWorld(): World {
  const group = new Group();
  const builders = [hangar, workshop, sjce, jayem, psg, htic];
  const locals = builders.map((b) => b());
  const solids: Solid[] = [];
  const items: WorldItem[] = [];
  locals.forEach((l, i) => {
    const p = islandPos(i);
    l.group.position.set(p.x, 0, p.z);
    group.add(l.group);
    l.solids.forEach((s) => solids.push({ x: s.x + p.x, z: s.z + p.z, r: s.r, h: s.h }));
    l.items.forEach((it) => items.push({ ...it, x: it.x + p.x, z: it.z + p.z, index: i }));
    const sh = blob(9.2, 0.15);
    sh.position.set(p.x + 1.2, -3.4, p.z + 1.2);
    group.add(sh);
    if (i < locals.length - 1) {
      const q = islandPos(i + 1);
      const zb = (p.z + q.z) / 2;
      for (let s = 0; s < 6; s++) {
        const step = box(0.62, 0.14, 1.3, PAL.white, p.x + 4.0 + 0.2 + s * 0.37, -0.1, zb, 0.04);
        step.position.y = -0.06;
        group.add(step);
      }
      [-0.7, 0.7].forEach((dz) => {
        group.add(box(2.2, 0.06, 0.06, PAL.red, p.x + 5, 0.5, zb + dz, 0));
        [-1, 0, 1].forEach((k) => group.add(box(0.08, 0.5, 0.08, PAL.rockDark, p.x + 5 + k * 1.0, 0, zb + dz, 0.02)));
      });
    }
  });

  // The quad that waits on the pad (flown from the game loop).
  const quad = createQuad(0.8);
  const hq = locals[0] as Local & { quadHome: { x: number; z: number } };
  const quadHome = { x: hq.quadHome.x + islandPos(0).x, z: hq.quadHome.z + islandPos(0).z };
  quad.group.position.set(quadHome.x, 0.16, quadHome.z);
  group.add(quad.group);

  const ballMesh = new Group();
  ballMesh.add(ball(0.17, redMat, 0, 0, 0), ring(0.17, 0.02, PAL.white, 0, 0, 0));
  const bi = items.find((i) => i.kind === 'ball')!;
  const ballHome = { x: bi.x, z: bi.z };
  ballMesh.position.set(ballHome.x, 0.17, ballHome.z);
  group.add(ballMesh);

  // Pigeons near the hangar.
  const pi = items.find((i) => i.kind === 'pigeons')!;
  const pigeons: Pigeon[] = Array.from({ length: 5 }, (_, k) => {
    const g = new Group();
    g.add(ball(0.12, PAL.cream, 0, 0.16, 0), ball(0.075, PAL.cream, 0, 0.27, 0.1), cone(0.03, 0.08, PAL.orange, 0, 0.26, 0.2, 6));
    g.children[2].rotation.x = Math.PI / 2;
    g.add(box(0.22, 0.04, 0.12, PAL.rock, 0, 0.18, -0.12, 0.01));
    const a = (k / 5) * Math.PI * 2;
    const home = { x: pi.x + Math.cos(a) * 0.7, z: pi.z + Math.sin(a) * 0.7 };
    g.position.set(home.x, 0, home.z);
    group.add(g);
    return { g, home, to: { ...home }, t: k * 0.7, fly: 0, phase: k };
  });

  const rects = (x: number, z: number) => {
    for (let i = 0; i < locals.length; i++) {
      const p = islandPos(i);
      if (Math.abs(x - p.x) <= HALF && Math.abs(z - p.z) <= HALF) return i;
    }
    return -1;
  };
  const bridgeAt = (x: number, z: number) => {
    for (let i = 0; i < locals.length - 1; i++) {
      const p = islandPos(i), q = islandPos(i + 1);
      const zb = (p.z + q.z) / 2;
      if (x >= p.x + HALF - 0.2 && x <= q.x - HALF + 0.2 && Math.abs(z - zb) <= BRIDGE_HALF) return i;
    }
    return -1;
  };

  return {
    group, count: locals.length, solids, items, quad, quadHome, ballMesh, ballHome, pigeons,
    update(t, dt) {
      locals.forEach((l, i) => {
        l.group.position.y = Math.sin(t * 0.9 + i * 1.3) * 0.05;
        l.update(t, dt);
      });
      items.forEach((it) => {
        const m = it.marker;
        if (!m) return;
        const b = m.userData.bobber as Group | undefined;
        if (b) b.position.y = (it.kind === 'pin' ? 1.05 : 0.7) + Math.sin(t * 2.2 + it.x) * 0.08;
        m.rotation.y = it.kind === 'pin' ? t * 1.0 : 0;
      });
    },
    islandAt: (x, z) => rects(x, z),
    walkable: (x, z) => rects(x, z) >= 0 || bridgeAt(x, z) >= 0,
    route(from, to) {
      const a = rects(from.x, from.z), b = rects(to.x, to.z);
      const out: { x: number; z: number }[] = [];
      if (a < 0 && b < 0) return [to];
      const fa = a >= 0 ? a : bridgeAt(from.x, from.z);
      const fb = b >= 0 ? b : bridgeAt(to.x, to.z);
      if (fa === fb || fa < 0 || fb < 0) return [to];
      const dir = fb > fa ? 1 : -1;
      for (let i = fa; i !== fb; i += dir) {
        const p = islandPos(i), q = islandPos(i + 1), zb = (p.z + q.z) / 2;
        if (dir > 0) out.push({ x: p.x + HALF - 0.1, z: zb }, { x: q.x - HALF + 0.1, z: zb });
        else out.push({ x: q.x - HALF + 0.1, z: zb }, { x: p.x + HALF - 0.1, z: zb });
      }
      out.push(to);
      return out;
    },
    bounds: () => ({ minX: islandPos(0).x - 4, maxX: islandPos(locals.length - 1).x + 4 }),
  };
}
