import {
  AmbientLight, Box3, Color, DirectionalLight, Mesh, type Material, HemisphereLight, OrthographicCamera, Plane, Raycaster, Scene,
  NeutralToneMapping, SRGBColorSpace, Vector2, Vector3, WebGLRenderer, type Object3D,
} from 'three';
import { blob } from './clay';
import { createAudio } from './audio';
import { createCritters, type Env } from './critters';
import { createPlayer } from './player';
import { createWorld, islandPos, type WorldItem } from './places';

export type Place = { id: string; label: string; kicker: string; title: string; text: string; stamp: string };
export type Pin = {
  id: string; place: number; kicker: string; title: string; text: string; tags: string[];
  links: { label: string; href: string }[];
};
export type Data = { places: Place[]; pins: Pin[]; intro: { name: string; role: string; line: string } };
export type Options = { still?: boolean; at?: number; intro?: boolean; pilot?: boolean; card?: string; skate?: boolean; sit?: boolean; dusk?: number };

const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const angDiff = (a: number, b: number) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

export function start(canvas: HTMLCanvasElement, data: Data, opts: Options = {}) {
  const still = !!opts.still;
  if (still) document.documentElement.classList.add('still');
  const coarse = matchMedia('(pointer: coarse)').matches || innerWidth < 760;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance', preserveDrawingBuffer: still });
  const dprMax = Math.min(devicePixelRatio || 1, coarse ? 1.5 : 2);
  let dpr = still ? 1 : dprMax;
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.setClearColor(0x000000, 0);
  renderer.shadowMap.enabled = true;
  renderer.toneMapping = NeutralToneMapping;
  renderer.toneMappingExposure = 1;
  const sfx = createAudio();

  const scene = new Scene();
  const hemi = new HemisphereLight(0xf8f1e6, 0xc9b49c, 1.45);
  const fill = new DirectionalLight(0xb7c6e6, 0.42);
  scene.add(hemi, new AmbientLight(0xffffff, 0.12), fill, fill.target);
  const sun = new DirectionalLight(0xffe1bd, 2.5);
  sun.castShadow = true;
  const sres = coarse || still ? 2048 : 3072;
  sun.shadow.mapSize.set(sres, sres);
  const sc = sun.shadow.camera;
  sc.left = -16; sc.right = 16; sc.top = 16; sc.bottom = -16; sc.near = 1; sc.far = 70;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.04;
  scene.add(sun, sun.target);

  // Day to dusk: a slow cosine, held near each end (period 420 s).
  const C = (h: number) => new Color(h);
  const D = {
    sun: [C(0xffe1bd), C(0xffbe94)], fill: [C(0xb7c6e6), C(0x9aa2e2)], sky: [C(0xf8f1e6), C(0xf7d6c6)], gnd: [C(0xc9b49c), C(0x8c8296)],
    g0: [C(0xefd6bd), C(0xf2cbb0)], g1: [C(0xe1d6c3), C(0xcdb9bd)], g2: [C(0xb9cdd0), C(0xa9b6cf)],
  };
  const mix = (pair: Color[], t: number) => pair[0].clone().lerp(pair[1], t);
  let duskNow = -1;
  const setDusk = (c: number) => {
    const t = c * c * (3 - 2 * c);
    if (Math.abs(t - duskNow) < 0.002) return;
    duskNow = t;
    sun.color.copy(mix(D.sun, t)); sun.intensity = 2.5 - 0.8 * t;
    fill.color.copy(mix(D.fill, t)); fill.intensity = 0.42 + 0.18 * t;
    hemi.color.copy(mix(D.sky, t)); hemi.groundColor.copy(mix(D.gnd, t)); hemi.intensity = 1.45 - 0.3 * t;
    const st = document.documentElement.style;
    st.setProperty('--sk0', '#' + mix(D.g0, t).getHexString());
    st.setProperty('--sk1', '#' + mix(D.g1, t).getHexString());
    st.setProperty('--sk2', '#' + mix(D.g2, t).getHexString());
  };

  const world = createWorld();
  scene.add(world.group);
  // Tall solid meshes that can fade when they stand between the camera and you.
  const skipRoots = new Set<unknown>([world.quad.group, world.ballMesh, ...world.pigeons.map((p) => p.g), ...world.items.flatMap((i) => (i.marker ? [i.marker] : []))]);
  const xray: { mat: Material & { opacity: number; transparent: boolean }; corners: Vector3[]; c: Vector3; o: number }[] = [];
  world.group.updateMatrixWorld(true);
  world.group.traverse((o) => {
    if (!(o instanceof Mesh) || !(o.material as Material & { opacity?: number }).opacity) return;
    for (let n: Object3D | null = o; n; n = n.parent) if (skipRoots.has(n)) return;
    const b = new Box3().setFromObject(o);
    if (b.max.y - b.min.y < 1.1 || b.max.y < 1.5 || b.max.y - b.min.y > 6) return;
    o.material = (o.material as Material).clone();
    const corners: Vector3[] = [];
    for (const x of [b.min.x, b.max.x]) for (const y of [b.min.y, b.max.y]) for (const z of [b.min.z, b.max.z]) corners.push(new Vector3(x, y, z));
    xray.push({ mat: o.material as Material & { opacity: number; transparent: boolean }, corners, c: b.getCenter(new Vector3()), o: 1 });
  });
  const critters = createCritters(world.group, world.count);
  critters.items.forEach((ci) => world.items.push(ci as WorldItem));
  const player = createPlayer();
  scene.add(player.group);
  const pShadow = blob(0.9, 0.28);
  scene.add(pShadow);

  const camera = new OrthographicCamera(-1, 1, 1, -1, 1, 220);
  const TANH = 0.194; // half-height per unit of cam.dist, matches the old 22 degree lens
  const CAM_EL = 0.683; // view direction (1, 1.15, 1)
  let aspect = 1;

  /* ---------- state ---------- */
  const spawn = (i: number) => ({ x: islandPos(i).x - 0.8, z: islandPos(i).z + 1.8 });
  const sp0 = spawn(clamp(opts.at ?? 0, 0, world.count - 1));
  const P = { x: sp0.x, z: sp0.z, y: 0, vy: 0, vx: 0, vz: 0, face: 0.6, sitting: false, skateToggle: !!opts.skate };
  let island = world.islandAt(P.x, P.z);
  let intro = opts.intro ?? (opts.at === undefined);
  let mode: 'walk' | 'pilot' = 'walk';
  let cardOpen: 'card' | 'passport' | 'help' | null = null;
  let path: { x: number; z: number }[] = [];
  let pending: WorldItem | null = null;
  let riding: { x: number; z: number } | null = null;
  let holding = false;
  const ball = { mode: 'rest' as 'rest' | 'held' | 'fly' | 'carried', x: world.ballHome.x, y: 0.17, z: world.ballHome.z, vx: 0, vy: 0, vz: 0, thrown: false };
  const stamped = new Set<string>((() => { try { return JSON.parse(localStorage.getItem('wPassport') ?? '[]'); } catch { return []; } })());

  const cam = { az: Math.PI / 4, el: CAM_EL, dist: 17, tx: 0, ty: 0.6, tz: 0, distGoal: coarse ? 30 : 26, ox: 0, oz: 0, panAt: -9 };
  let overview = { tx: 0, ty: 0, tz: 0, dist: 60 };

  const keys = new Set<string>();
  const sq = { x: 0, v: 0 };
  let grind: { zr: number; zb: number; x0: number; x1: number; dir: number; v: number } | null = null;
  let pushT = 0;
  const joy = { x: 0, y: 0 };
  let time = 0;

  const dock = {
    pills: $('world-pills'), title: $('w-title'), start: $<HTMLButtonElement>('w-start'),
    hint: $('w-hint'), prompt: $('w-prompt'), card: $('w-card'), passport: $('w-passport-modal'),
    pbtn: $<HTMLButtonElement>('w-passport'), help: $('w-help'), ride: $('w-ride'), hud: $('w-pilot'),
    live: $('w-live'), touch: $('w-touch'),
  };
  const kbd = (k: string) => `<kbd>${k}</kbd>`;

  /* ---------- quadcopter ---------- */
  const Q = { x: world.quadHome.x, y: 0.16, z: world.quadHome.z, vx: 0, vy: 0, vz: 0, yaw: 0, yawRate: 0, tiltP: 0, tiltR: 0, bat: 100, spin: 0, landing: false };
  const droneItem = world.items.find((i) => i.kind === 'drone')!;
  const ground = (x: number, z: number) => (world.walkable(x, z) ? 0.16 : -3);

  /* ---------- camera ---------- */
  const resize = () => {
    renderer.setPixelRatio(dpr);
    renderer.setSize(innerWidth, innerHeight, false);
    aspect = innerWidth / innerHeight;
    overview = fitOverview();
  };
  function fitOverview() {
    const b = world.bounds();
    const cx = (b.minX + b.maxX) / 2;
    const el = CAM_EL, az = Math.PI / 4;
    const f = new Vector3(-Math.sin(az) * Math.cos(el), -Math.sin(el), -Math.cos(az) * Math.cos(el)).normalize();
    const right = new Vector3().crossVectors(f, new Vector3(0, 1, 0)).normalize();
    const up = new Vector3().crossVectors(right, f).normalize();
    let rMin = 1e9, rMax = -1e9, uMin = 1e9, uMax = -1e9;
    for (let i = 0; i < world.count; i++) {
      const p = islandPos(i);
      for (const dx of [-4.3, 4.3]) for (const dz of [-4.3, 4.3]) for (const y of [-3, 4]) {
        const v = new Vector3(p.x + dx - cx, y, p.z + dz);
        const r = v.dot(right), u = v.dot(up);
        rMin = Math.min(rMin, r); rMax = Math.max(rMax, r); uMin = Math.min(uMin, u); uMax = Math.max(uMax, u);
      }
    }
    const vt = TANH;
    const halfH = Math.max(((uMax - uMin) / 2) / 0.7, ((rMax - rMin) / 2) * 1.04 / aspect);
    const dist = halfH / vt;
    const shift = (uMin + uMax) / 2 - halfH * 0.18; // scene sits high, text below
    const t = new Vector3(cx, 0, 0).addScaledVector(up, shift);
    return { tx: t.x, ty: t.y, tz: t.z, dist };
  }

  /* ---------- path finding: A* on a 0.25 grid with line-of-sight smoothing ---------- */
  const GC = 0.25, GX0 = islandPos(0).x - 4.4, GZ0 = -5.4;
  const GW = Math.ceil((islandPos(world.count - 1).x + 4.4 - GX0) / GC), GH = Math.ceil(10.8 / GC);
  const gOk = new Uint8Array(GW * GH);
  for (let gz = 0; gz < GH; gz++) for (let gx = 0; gx < GW; gx++) {
    const x = GX0 + (gx + 0.5) * GC, z = GZ0 + (gz + 0.5) * GC;
    gOk[gz * GW + gx] = world.walkable(x, z) && !world.solids.some((o) => Math.hypot(x - o.x, z - o.z) < o.r + 0.3) ? 1 : 0;
  }
  const cellOf = (x: number, z: number) => ({ gx: clamp(Math.floor((x - GX0) / GC), 0, GW - 1), gz: clamp(Math.floor((z - GZ0) / GC), 0, GH - 1) });
  const free = (c: { gx: number; gz: number }) => {
    if (gOk[c.gz * GW + c.gx]) return c;
    for (let r = 1; r < 14; r++) for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
      const gx = c.gx + dx, gz = c.gz + dz;
      if (gx >= 0 && gz >= 0 && gx < GW && gz < GH && gOk[gz * GW + gx]) return { gx, gz };
    }
    return c;
  };
  const seen = (a: { x: number; z: number }, b: { x: number; z: number }) => {
    const n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.1);
    for (let i = 1; i < n; i++) {
      const c = cellOf(a.x + ((b.x - a.x) * i) / n, a.z + ((b.z - a.z) * i) / n);
      if (!gOk[c.gz * GW + c.gx]) return false;
    }
    return true;
  };
  const findPath = (from: { x: number; z: number }, to: { x: number; z: number }) => {
    const s0 = free(cellOf(from.x, from.z)), g0 = free(cellOf(to.x, to.z));
    const S = s0.gz * GW + s0.gx, G = g0.gz * GW + g0.gx;
    const gs = new Float32Array(GW * GH).fill(1e9), par = new Int32Array(GW * GH).fill(-1), closed = new Uint8Array(GW * GH);
    const heap: [number, number][] = [];
    const push = (f: number, i: number) => { heap.push([f, i]); let k = heap.length - 1; while (k > 0) { const u = (k - 1) >> 1; if (heap[u][0] <= heap[k][0]) break; [heap[u], heap[k]] = [heap[k], heap[u]]; k = u; } };
    const pop = () => { const top = heap[0], last = heap.pop()!; if (heap.length) { heap[0] = last; let k = 0; for (;;) { const l = 2 * k + 1, r = l + 1; let m = k; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === k) break; [heap[m], heap[k]] = [heap[k], heap[m]]; k = m; } } return top; };
    const hF = (i: number) => { const dx = Math.abs((i % GW) - g0.gx), dz = Math.abs(Math.floor(i / GW) - g0.gz); return Math.max(dx, dz) + 0.414 * Math.min(dx, dz); };
    gs[S] = 0; push(hF(S), S);
    let found = false;
    while (heap.length) {
      const [, i] = pop();
      if (closed[i]) continue;
      closed[i] = 1;
      if (i === G) { found = true; break; }
      const cx = i % GW, cz = Math.floor(i / GW);
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dz) continue;
        const nx = cx + dx, nz = cz + dz;
        if (nx < 0 || nz < 0 || nx >= GW || nz >= GH) continue;
        const j = nz * GW + nx;
        if (!gOk[j] || closed[j]) continue;
        if (dx && dz && (!gOk[cz * GW + nx] || !gOk[nz * GW + cx])) continue;
        const ng = gs[i] + (dx && dz ? 1.414 : 1);
        if (ng < gs[j]) { gs[j] = ng; par[j] = i; push(ng + hF(j), j); }
      }
    }
    if (!found) return world.route(from, to);
    const pts: { x: number; z: number }[] = [];
    for (let i = G; i !== -1; i = par[i]) pts.push({ x: GX0 + ((i % GW) + 0.5) * GC, z: GZ0 + (Math.floor(i / GW) + 0.5) * GC });
    pts.reverse();
    if (world.walkable(to.x, to.z) && gOk[G] && Math.hypot(to.x - pts[pts.length - 1].x, to.z - pts[pts.length - 1].z) < 0.6) pts[pts.length - 1] = { x: to.x, z: to.z };
    const out: { x: number; z: number }[] = [];
    let a = { x: from.x, z: from.z }, k = 0;
    while (k < pts.length) {
      let m = k;
      for (let j = pts.length - 1; j > k; j--) if (seen(a, pts[j])) { m = j; break; }
      out.push(pts[m]); a = pts[m]; k = m + 1;
    }
    return out;
  };

  /* ---------- helpers ---------- */
  const say = (s: string) => { dock.live.textContent = s; };
  let toastTimer = 0;
  const toast = (html: string, ms = 5200) => {
    dock.hint.innerHTML = html;
    dock.hint.classList.add('on');
    clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => dock.hint.classList.remove('on'), ms);
  };
  const buzz = (p: number | number[]) => { if (coarse) try { navigator.vibrate?.(p); } catch { /* unsupported */ } };
  const bubbleHost = document.createElement('div'); bubbleHost.className = 'w-bubbles'; $('world').appendChild(bubbleHost);
  const bubbles: { el: HTMLElement; x: number; y: number; z: number; until: number }[] = [];
  const bubble = (x: number, y: number, z: number, text: string, ms = 1700) => {
    if (Math.hypot(x - P.x, z - P.z) > 9) return;
    const el = document.createElement('div'); el.className = 'w-bubble'; el.textContent = text; bubbleHost.appendChild(el);
    bubbles.push({ el, x, y, z, until: time + ms / 1000 });
    if (bubbles.length > 6) bubbles.shift()!.el.remove();
  };
  const tip = document.createElement('div'); tip.className = 'w-tip'; $('world').appendChild(tip);
  const HINTS = [
    `${kbd('W')}${kbd('A')}${kbd('S')}${kbd('D')} or arrow keys to walk. Click anywhere to go there.`,
    'Drag to look around. Scroll to zoom.',
    `Hold ${kbd('Shift')} to skate`,
    `Press ${kbd('Space')} to jump`,
    `Walk up to the drone and press ${kbd('E')} to fly it`,
    `Press ${kbd('F')} near a bench to sit`,
  ];
  const TOUCH_HINTS = ['Drag the circle to walk. Tap anywhere to go there.', 'Drag to look around. Pinch to zoom.', 'Tap Skate to ride the board', 'Tap Jump to jump', 'Walk to the drone and tap Action to fly it', 'Tap Sit next to a bench'];
  let hintIdx = 0, hintTimer = 0;

  const setPassportBtn = () => { dock.pbtn.textContent = `Passport ${stamped.size}/${world.count}`; };
  const openCard = (kind: 'pin' | 'postcard', id: string) => {
    const card = dock.card;
    const q = (s: string) => card.querySelector<HTMLElement>(s)!;
    let title = '', kicker = '', text = '', tags: string[] = [], links: { label: string; href: string }[] = [], stampLine = '';
    if (kind === 'pin') {
      const p = data.pins.find((x) => x.id === id)!;
      ({ title, kicker, text, tags, links } = p);
    } else {
      const pl = data.places.find((x) => x.id === id)!;
      ({ title, kicker, text } = pl);
      if (!stamped.has(pl.id)) {
        stamped.add(pl.id);
        setTimeout(() => { sfx.stamp(); setTimeout(() => sfx.pin(), 250); }, 400);
        localStorage.setItem('wPassport', JSON.stringify([...stamped]));
        stampLine = stamped.size >= world.count ? 'Stamped. Your passport is full.' : `Stamped: ${pl.stamp}. ${stamped.size} of ${world.count}.`;
        setPassportBtn();
      } else stampLine = `${pl.stamp} is already in your passport.`;
    }
    q('.c-kicker').textContent = kicker;
    q('.c-title').textContent = title;
    q('.c-text').textContent = text;
    q('.c-stamp').textContent = stampLine;
    q('.c-stamp').hidden = !stampLine;
    const tg = q('.c-tags'); tg.replaceChildren();
    tags.forEach((t) => { const li = document.createElement('li'); li.textContent = t; tg.appendChild(li); });
    const lk = q('.c-links'); lk.replaceChildren();
    links.forEach((l) => {
      const a = document.createElement('a');
      a.href = l.href; a.textContent = l.label;
      if (!l.href.startsWith('mailto:')) { a.rel = 'noopener'; a.target = '_blank'; }
      lk.appendChild(a);
    });
    card.classList.add('on');
    sfx.open(); sfx.duck(true);
    cardOpen = 'card';
    q('.c-close').focus({ preventScroll: true });
  };
  const closeAll = () => {
    dock.card.classList.remove('on');
    dock.passport.classList.remove('on');
    dock.help.classList.remove('on');
    if (cardOpen) sfx.close();
    sfx.duck(false);
    cardOpen = null;
    canvas.focus({ preventScroll: true });
  };
  const openPassport = () => {
    const body = dock.passport.querySelector<HTMLElement>('.pp-grid')!;
    body.replaceChildren();
    data.places.forEach((pl) => {
      const d = document.createElement('div');
      const got = stamped.has(pl.id);
      d.className = 'stamp' + (got ? ' got' : '');
      d.innerHTML = '<b></b><span></span>';
      d.querySelector('b')!.textContent = got ? pl.stamp : '?';
      d.querySelector('span')!.textContent = pl.label;
      body.appendChild(d);
    });
    dock.passport.querySelector('.pp-note')!.textContent = stamped.size >= world.count
      ? 'Passport full. Thanks for visiting every place.'
      : `Read each place's postcard to get its stamp. ${stamped.size} of ${world.count} stamped.`;
    dock.passport.classList.add('on');
    sfx.open(); sfx.duck(true);
    cardOpen = 'passport';
  };
  const toggleHelp = () => {
    if (cardOpen === 'help') return closeAll();
    closeAll();
    dock.help.classList.add('on');
    sfx.open(); sfx.duck(true);
    cardOpen = 'help';
  };

  /* ---------- interaction ---------- */
  let rats = 0; try { rats = Number(localStorage.getItem('wRats') ?? 0) || 0; } catch { /* storage may be blocked */ }
  const env: Env = {
    dt: 0, t: 0, px: 0, pz: 0, pspeed: 0, skating: false, pmode: 'walk', ball, ballHome: world.ballHome,
    walkable: world.walkable, solids: world.solids, say: bubble, audio: sfx,
    onRat: () => {
      rats++; try { localStorage.setItem('wRats', String(rats)); } catch { /* storage may be blocked */ }
      sfx.stamp(); buzz([12, 70, 18]);
      toast(`Rat moment. You caught the pizza rat, and the pizza stays with it. ${rats === 1 ? 'First catch.' : `Catch number ${rats}.`}`, 5200);
    },
  };
  const near = (): { it: WorldItem; d: number } | null => {
    let best: { it: WorldItem; d: number } | null = null;
    for (const it of world.items) {
      if (it.kind === 'bench' || (it.kind === 'ball' && (holding || ball.mode === 'fly' || ball.mode === 'carried')) || it.kind === 'rat') continue;
      const d = (Math.hypot(P.x - it.x, P.z - it.z) / it.r) * (it.kind === 'dog' || it.kind === 'cat' ? 1.3 : 1);
      if (d < 1 && (!best || d < best.d)) best = { it, d };
    }
    return best;
  };
  const nearBench = () => world.items.find((i) => i.kind === 'bench' && Math.hypot(P.x - i.x, P.z - i.z) < i.r) ?? null;

  const act = (it: WorldItem) => {
    if (it.kind === 'pin') openCard('pin', it.id);
    else if (it.kind === 'postcard') openCard('postcard', data.places[it.index].id);
    else if (it.kind === 'drone') enterPilot();
    else if (it.kind === 'pigeons') feedPigeons();
    else if (it.kind === 'ball') { ball.mode = 'held'; ball.thrown = false; holding = true; buzz(10); }
    else if (it.kind === 'cat') { critters.petCat(env); buzz(8); }
    else if (it.kind === 'dog') { critters.petDog(env); buzz(8); }
    else if (it.kind === 'ferry') {
      if (stamped.size < world.count) toast(`The ferry home runs once your passport is full (${stamped.size} of ${world.count}). Read every postcard.`, 5200);
      else { path = []; pending = null; if (P.sitting) standUp(); critters.startFerry(P.x, P.z); sfx.voice('whoosh'); say('Ferry home'); }
    }
  };
  const throwBall = () => {
    holding = false; ball.thrown = true; sfx.throwSwish();
    ball.mode = 'fly';
    ball.x = P.x + Math.sin(P.face) * 0.4; ball.z = P.z + Math.cos(P.face) * 0.4; ball.y = 0.75;
    ball.vx = Math.sin(P.face) * 7 + P.vx * 0.4; ball.vz = Math.cos(P.face) * 7 + P.vz * 0.4; ball.vy = 4.2;
  };
  let crumbT = 0, crumbAt = { x: 0, z: 0 };
  const feedPigeons = () => { crumbT = 4; crumbAt = { x: P.x + Math.sin(P.face) * 0.6, z: P.z + Math.cos(P.face) * 0.6 }; toast('The pigeons are hungry.', 2200); };
  const scatterPigeons = () => {
    crumbT = 0;
    world.pigeons.forEach((p) => {
      if (p.fly > 0) return;
      p.fly = 1.1 + Math.random() * 0.5;
      const a = Math.random() * 6.28;
      p.to = { x: p.home.x + Math.cos(a) * 2.2, z: p.home.z + Math.sin(a) * 2.2 };
    });
  };

  const press = (code: string) => {
    if (intro && !still) { if (['Enter', 'Space', 'KeyE', 'KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(code)) begin(); return; }
    if (critters.ferry.phase !== 'docked') { if (code === 'Escape') { critters.ferry.phase = 'landing'; critters.ferry.t = 1; } return; }
    if (code === 'Escape') {
      if (cardOpen) return closeAll();
      if (riding) return endRide(true);
      if (mode === 'pilot') return exitPilot();
      return;
    }
    if (code === 'Slash' || code === 'KeyH') return toggleHelp();
    if (cardOpen) { if (code === 'KeyE' || code === 'Enter') closeAll(); return; }
    if (mode === 'pilot') { if (code === 'KeyF') exitPilot(); return; }
    if (riding) return;
    if (code === 'Space') {
      if (P.sitting) return standUp();
      if (grind) { grind = null; sfx.grind(false); P.vy = 5.2; sfx.pop(); return; }
      if (P.y <= 0.001) { P.vy = 6.1; sq.v -= 1.6; buzz(6); sfx.pop(); scatterIfFast(); }
    } else if (code === 'KeyE') {
      if (holding) return throwBall();
      const n = near();
      if (n) { if (P.sitting) standUp(); act(n.it); }
    } else if (code === 'KeyF') {
      if (P.sitting) return standUp();
      const b = nearBench();
      if (b) sitDown(b);
    }
  };
  const scatterIfFast = () => { if (world.pigeons.some((p) => Math.hypot(p.g.position.x - P.x, p.g.position.z - P.z) < 2.2)) scatterPigeons(); };
  const sitDown = (b: WorldItem) => {
    P.sitting = true; path = []; pending = null;
    P.x = b.x - Math.sin(b.rot ?? 0) * 0.1; P.z = b.z - Math.cos(b.rot ?? 0) * 0.1;
    P.face = b.rot ?? 0; P.vx = P.vz = 0;
  };
  const standUp = () => { P.sitting = false; P.x += Math.sin(P.face) * 0.5; P.z += Math.cos(P.face) * 0.5; };

  /* ---------- pilot mode ---------- */
  function enterPilot() {
    mode = 'pilot';
    Q.bat = 100; Q.landing = false; Q.yaw = 0; Q.vy = 0.2;
    path = []; pending = null;
    dock.hud.classList.add('on');
    dock.touch.classList.add('pilot');
    dock.prompt.classList.remove('on');
    cam.distGoal = coarse ? 20 : 17;
    toast(`Pilot mode. ${kbd('W')}${kbd('A')}${kbd('S')}${kbd('D')} move, ${kbd('Space')} up, ${kbd('Shift')} down, ${kbd('Q')}${kbd('E')} turn, ${kbd('Esc')} land`, 7000);
    say('Piloting the drone');
  }
  function exitPilot() {
    Q.landing = true;
    toast('Landing…', 1500);
  }
  const finishLanding = () => {
    mode = 'walk';
    Q.landing = false; Q.vx = Q.vy = Q.vz = 0;
    if (!world.walkable(Q.x, Q.z)) { Q.x = world.quadHome.x; Q.z = world.quadHome.z; Q.yaw = 0; toast('The drone flew itself back to the pad.', 3000); }
    Q.y = 0.16;
    dock.hud.classList.remove('on');
    dock.touch.classList.remove('pilot');
    cam.distGoal = coarse ? 30 : 26;
    say('Landed');
  };
  const updatePilot = (dt: number) => {
    const k = (c: string) => (keys.has(c) ? 1 : 0);
    let fwd = k('KeyW') - k('KeyS') + (joy.y < -0.2 ? -joy.y : joy.y > 0.2 ? -joy.y : 0);
    let rgt = k('KeyD') - k('KeyA') + (Math.abs(joy.x) > 0.2 ? joy.x : 0);
    let thr = k('Space') - (k('ShiftLeft') || k('ShiftRight') ? 1 : 0) + k('ArrowUp') - k('ArrowDown');
    const yawIn = k('KeyE') - k('KeyQ') + k('ArrowRight') - k('ArrowLeft');
    if (Q.bat <= 0 || Q.landing) { fwd = rgt = 0; thr = Q.landing || Q.bat <= 0 ? -0.8 : thr; }
    if (Q.bat < 8 && !Q.landing) thr = Math.min(thr, -0.2);
    fwd = clamp(fwd, -1, 1); rgt = clamp(rgt, -1, 1);
    const sn = Math.sin(Q.yaw), cs = Math.cos(Q.yaw);
    const tvx = (sn * fwd + cs * rgt) * 6, tvz = (cs * fwd - sn * rgt) * 6;
    const a = 1 - Math.exp(-dt * 2.4);
    Q.vx += (tvx - Q.vx) * a; Q.vz += (tvz - Q.vz) * a;
    Q.vy += (thr * 3.6 - Q.vy) * (1 - Math.exp(-dt * 3.2));
    Q.yawRate += (yawIn * 1.9 - Q.yawRate) * (1 - Math.exp(-dt * 5));
    Q.yaw += Q.yawRate * dt;
    Q.x += Q.vx * dt; Q.z += Q.vz * dt; Q.y += Q.vy * dt;
    const g = ground(Q.x, Q.z);
    if (Q.y < g) {
      if (Q.y < g - 0.02 && Q.vy < -3) toast('Hard landing.', 1200);
      Q.y = g; Q.vy = Math.max(0, Q.vy); Q.vx *= 0.9; Q.vz *= 0.9;
      if (Q.landing) return finishLanding();
    }
    if (g < 0 && Q.y <= 0.7) { Q.y = 0.7; Q.vy = Math.max(0, Q.vy); if (Q.landing) return finishLanding(); }
    Q.y = Math.min(Q.y, 14);
    for (const s of world.solids) {
      const dx = Q.x - s.x, dz = Q.z - s.z, d = Math.hypot(dx, dz);
      if (d < s.r + 0.5 && Q.y < s.h + 0.3) {
        const push = (s.r + 0.5 - d) / (d || 1);
        Q.x += dx * push; Q.z += dz * push; Q.vx *= 0.5; Q.vz *= 0.5;
      }
    }
    const b = world.bounds();
    if (Q.x < b.minX - 6 || Q.x > b.maxX + 6) { Q.x = clamp(Q.x, b.minX - 6, b.maxX + 6); Q.vx = 0; }
    if (Math.abs(Q.z) > 14) { Q.z = clamp(Q.z, -14, 14); Q.vz = 0; }
    Q.bat = Math.max(0, Q.bat - dt * 0.55);
    const lf = sn * Q.vx + cs * Q.vz, lr = cs * Q.vx - sn * Q.vz;
    Q.tiltP += (clamp(lf / 6, -1, 1) * 0.35 - Q.tiltP) * (1 - Math.exp(-dt * 6));
    Q.tiltR += (clamp(lr / 6, -1, 1) * 0.35 - Q.tiltR) * (1 - Math.exp(-dt * 6));
    const el = dock.hud;
    el.querySelector('.p-alt')!.textContent = Math.max(0, Q.y - 0.16).toFixed(1);
    el.querySelector('.p-spd')!.textContent = Math.hypot(Q.vx, Q.vz).toFixed(1);
    el.querySelector('.p-bat')!.textContent = String(Math.round(Q.bat));
    el.querySelector('.p-hdg')!.textContent = String(Math.round(((Q.yaw * 180) / Math.PI + 360 * 10) % 360)).padStart(3, '0');
    el.classList.toggle('low', Q.bat < 15);
  };

  /* ---------- walking ---------- */
  const SKATE = () => keys.has('ShiftLeft') || keys.has('ShiftRight') || P.skateToggle;
  const camDirs = () => ({
    f: { x: -Math.sin(cam.az), z: -Math.cos(cam.az) },
    r: { x: Math.cos(cam.az), z: -Math.sin(cam.az) },
  });
  const tryMove = (dx: number, dz: number) => {
    const nx = P.x + dx, nz = P.z + dz;
    if (world.walkable(nx, nz)) { P.x = nx; P.z = nz; }
    else if (world.walkable(nx, P.z)) P.x = nx;
    else if (world.walkable(P.x, nz)) P.z = nz;
    else { P.vx = P.vz = 0; }
    for (const s of world.solids) {
      const ex = P.x - s.x, ez = P.z - s.z, d = Math.hypot(ex, ez), min = s.r + 0.22;
      if (d < min) { const k = (min - d) / (d || 1); const tx = P.x + ex * k, tz = P.z + ez * k; if (world.walkable(tx, tz)) { P.x = tx; P.z = tz; } }
    }
  };
  let stuckT = 0, stepT = 0;
  const onBridge = (x: number, z: number) => world.islandAt(x, z) < 0;
  const updateWalk = (dt: number) => {
    let ix = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0) + (Math.abs(joy.x) > 0.15 ? joy.x : 0);
    let iz = (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0) - (Math.abs(joy.y) > 0.15 ? joy.y : 0);
    const manual = Math.hypot(ix, iz) > 0.1;
    if (P.sitting && manual) standUp();
    let dx = 0, dz = 0, want = 0;
    if (!P.sitting && !cardOpen) {
      if (manual && !riding) {
        path = []; pending = null;
        const m = Math.hypot(ix, iz); ix /= Math.max(1, m); iz /= Math.max(1, m);
        const d = camDirs();
        dx = d.r.x * ix + d.f.x * iz; dz = d.r.z * ix + d.f.z * iz;
        want = Math.min(1, m);
      } else if (pending && Math.hypot(P.x - pending.x, P.z - pending.z) < pending.r * 0.72) {
        const it = pending; pending = null; path = []; act(it);
      } else if (path.length) {
        const w = path[0];
        const ex = w.x - P.x, ez = w.z - P.z, d = Math.hypot(ex, ez);
        if (d < 0.18) { path.shift(); if (!path.length) { if (riding) endRide(false); else if (pending) { const it = pending; pending = null; act(it); } } }
        else { dx = ex / d; dz = ez / d; want = 1; }
      }
    }
    const skating = SKATE() && !riding;
    const top = riding ? 9.5 : skating ? 7.2 : 2.7;
    const vxT = dx * top * want, vzT = dz * top * want;
    const a = 1 - Math.exp(-dt * (skating ? 2.4 : riding ? 6 : 9));
    const pvx = P.vx, pvz = P.vz;
    P.vx += (vxT - P.vx) * a; P.vz += (vzT - P.vz) * a;
    if (pvx * P.vx + pvz * P.vz < 0 && Math.hypot(pvx, pvz) > 1.5 && P.y < 0.02) critters.dust.emit(P.x, 0.04, P.z, 3);
    const sp = Math.hypot(P.vx, P.vz);
    stuckT = path.length && sp < 0.35 && !manual ? stuckT + dt : 0;
    if (stuckT > 0.7) { stuckT = 0; if (riding) endRide(true); else { path = []; const it = pending; pending = null; if (it && Math.hypot(P.x - it.x, P.z - it.z) < it.r * 1.3) act(it); } }
    if (sp > 0.02 && !P.sitting && !grind) {
      tryMove(P.vx * dt, P.vz * dt);
      const tgt = Math.atan2(P.vx, P.vz);
      P.face += angDiff(P.face, tgt) * (1 - Math.exp(-dt * (skating ? 6 : 14)));
    }
    const railAt = (x: number, z: number) => {
      for (let i = 0; i < world.count - 1; i++) {
        const p = islandPos(i), q = islandPos(i + 1), zb = (p.z + q.z) / 2;
        if (x < p.x + 3.8 || x > p.x + 6.2) continue;
        for (const sg of [-1, 1]) if (Math.abs(z - (zb + sg * 0.7)) < 0.4) return { zr: zb + sg * 0.7, zb, x0: p.x + 3.8, x1: p.x + 6.2 };
      }
      return null;
    };
    if (!grind && skating && P.y > 0.1 && P.vy < 3.5 && sp > 1.5 && !P.sitting) {
      const r = railAt(P.x, P.z);
      if (r) { grind = { ...r, dir: Math.sign(P.vx) || 1, v: Math.max(sp, 3.2) }; sfx.pop(); }
    }
    let impact = 0;
    if (grind) {
      grind.v = Math.max(0.85, grind.v - 2.1 * dt);
      const gv = Math.min(6.5, grind.v);
      P.x += grind.dir * gv * dt; P.z += (grind.zr - P.z) * (1 - Math.exp(-dt * 20)); P.y += (0.55 - P.y) * (1 - Math.exp(-dt * 20)); P.vy = 0;
      P.vx = grind.dir * gv; P.vz = 0;
      sfx.grind(true, gv / 6.5);
      if (Math.random() < dt * 24) critters.dust.emit(P.x, 0.5, P.z, 1, 0.4, 0.5);
      if (P.x < grind.x0 || P.x > grind.x1) { P.z = grind.zb + Math.sign(grind.zr - grind.zb) * 0.5; grind = null; sfx.grind(false); P.vy = 3.2; }
    } else {
      impact = -P.vy;
      P.vy -= (P.vy > 0 ? 22 : 38) * dt; P.y += P.vy * dt;
      if (P.y <= 0) {
        if (P.vy < 0 && impact > 1.5) { sfx.land(impact); sq.v += impact * 0.22; if (impact > 3) critters.dust.emit(P.x, 0.04, P.z, 6, 0.6); }
        P.y = 0; P.vy = 0;
      }
    }
    sq.v += (-260 * sq.x - 16 * sq.v) * dt; sq.x = clamp(sq.x + sq.v * dt, -0.18, 0.28);
    player.group.scale.set(1 - sq.x * 0.5, 1 + sq.x, 1 - sq.x * 0.5);
    if (!P.sitting && P.y < 0.02) {
      if (skating) { sfx.board(sp / 7.2); pushT -= dt; if (sp > 1 && pushT <= 0) { pushT = 0.7; critters.dust.emit(P.x, 0.04, P.z, 2, 0.3); } }
      else { sfx.board(0); stepT -= dt; if (sp > 0.4 && stepT <= 0) { stepT = 0.42 / Math.max(0.5, sp / 2.7) * 0.9; sfx.step(onBridge(P.x, P.z) ? 'wood' : 'stone'); if (sp > 2.2) critters.dust.emit(P.x, 0.04, P.z, 1, 0.15, 0.3); } }
    } else sfx.board(0);
    player.animate(dt, { speed: sp / 6.4, skating: skating && !P.sitting, airborne: P.y > 0.02, sitting: P.sitting, holding });
    player.group.position.set(P.x, P.y + (P.sitting ? 0.06 : 0), P.z);
    player.group.rotation.y = P.face;
    pShadow.position.set(P.x, 0.03, P.z);
    pShadow.scale.setScalar(1 - Math.min(0.5, P.y * 0.3));
    if (skating && sp > 4 && world.pigeons.some((p) => Math.hypot(p.g.position.x - P.x, p.g.position.z - P.z) < 1.6)) scatterPigeons();
  };

  const beginRide = (i: number) => {
    const p = islandPos(i);
    const dest = { x: p.x + 0.2, z: p.z + 2.3 };
    path = findPath({ x: P.x, z: P.z }, dest);
    riding = dest; pending = null;
    if (P.sitting) standUp();
    dock.ride.querySelector('b')!.textContent = data.places[i].label;
    dock.ride.classList.add('on');
  };
  function endRide(skip: boolean) {
    if (skip && riding) { P.x = riding.x; P.z = riding.z; P.vx = P.vz = 0; }
    riding = null; path = [];
    dock.ride.classList.remove('on');
  }

  /* ---------- world animation ---------- */
  const updateBall = (dt: number) => {
    const m = world.ballMesh;
    if (ball.mode === 'held') { m.visible = false; return; }
    m.visible = true;
    if (ball.mode === 'carried') { m.position.set(ball.x, ball.y, ball.z); return; }
    if (ball.mode === 'fly') {
      ball.vy -= 13 * dt;
      ball.x += ball.vx * dt; ball.y += ball.vy * dt; ball.z += ball.vz * dt;
      if (world.walkable(ball.x, ball.z) && ball.y < 0.17) {
        ball.y = 0.17;
        if (Math.abs(ball.vy) < 1.1) { ball.mode = 'rest'; ball.vx = ball.vz = ball.vy = 0; }
        else { sfx.bounce(Math.abs(ball.vy)); ball.vy *= -0.55; ball.vx *= 0.8; ball.vz *= 0.8; }
      }
      if (ball.y < -8) { ball.mode = 'rest'; ball.x = world.ballHome.x; ball.z = world.ballHome.z; ball.y = 0.17; }
    }
    m.position.set(ball.x, ball.y, ball.z);
    const it = world.items.find((i) => i.kind === 'ball')!;
    it.x = ball.x; it.z = ball.z;
  };
  const updatePigeons = (t: number, dt: number) => {
    crumbT = Math.max(0, crumbT - dt);
    world.pigeons.forEach((p) => {
      const g = p.g;
      const x = g.position.x, z = g.position.z;
      if (p.fly > 0) {
        p.fly -= dt;
        const dx = p.to.x - x, dz = p.to.z - z, d = Math.hypot(dx, dz) || 1;
        g.position.x += (dx / d) * 4.2 * dt; g.position.z += (dz / d) * 4.2 * dt;
        g.position.y = Math.sin(Math.min(1, Math.max(0, 1.4 - p.fly)) * Math.PI) * 1.4;
        g.rotation.y = Math.atan2(dx, dz);
        if (p.fly <= 0) { g.position.y = 0; p.t = 3 + Math.random() * 2; p.to = { ...p.home }; }
        return;
      }
      p.t -= dt;
      if (crumbT > 0) p.to = { x: crumbAt.x + Math.cos(p.phase * 1.3) * 0.35, z: crumbAt.z + Math.sin(p.phase * 1.3) * 0.35 };
      else if (p.t <= 0) { p.t = 1.2 + Math.random() * 2; p.to = { x: p.home.x + (Math.random() - 0.5) * 1.6, z: p.home.z + (Math.random() - 0.5) * 1.6 }; }
      const dx = p.to.x - x, dz = p.to.z - z, d = Math.hypot(dx, dz);
      if (d > 0.06) { g.position.x += (dx / d) * 0.9 * dt; g.position.z += (dz / d) * 0.9 * dt; g.rotation.y = Math.atan2(dx, dz); }
      g.rotation.x = d < 0.08 ? Math.max(0, Math.sin(t * 9 + p.phase)) * 0.5 : 0;
    });
  };

  /* ---------- pills ---------- */
  const pillEls = data.places.map((pl, i) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'pill';
    b.innerHTML = '<i></i><span></span>';
    b.querySelector('span')!.textContent = pl.label;
    b.addEventListener('click', () => { if (intro) begin(); closeAll(); if (mode === 'walk') beginRide(i); });
    dock.pills.appendChild(b);
    return b;
  });
  const anchor = (i: number) => new Vector3(islandPos(i).x + 2.8, -1.9, islandPos(i).z + 3.4);

  /* ---------- input ---------- */
  const ray = new Raycaster();
  const ndc = new Vector2();
  const ground0 = new Plane(new Vector3(0, 1, 0), 0);
  const hit = new Vector3();
  const pointers = new Map<number, { x: number; y: number }>();
  let downAt = { x: 0, y: 0, t: 0 }, dragged = false, pinch0 = 0;

  const markerOwner = (o: Object3D): WorldItem | null => {
    let n: Object3D | null = o;
    while (n) {
      const it = world.items.find((i) => i.marker === n);
      if (it) return it;
      if (n === world.quad.group) return droneItem;
      n = n.parent;
    }
    return null;
  };
  const clickWorld = (cx: number, cy: number) => {
    ndc.set((cx / innerWidth) * 2 - 1, -((cy / innerHeight) * 2 - 1));
    ray.setFromCamera(ndc, camera);
    if (mode !== 'walk' || cardOpen || riding) return;
    const marks = world.items.flatMap((i) => (i.marker ? [i.marker] : [])).concat([world.quad.group]);
    const h = ray.intersectObjects(marks, true)[0];
    if (h) {
      const it = markerOwner(h.object);
      if (it) { if (P.sitting) standUp(); path = findPath({ x: P.x, z: P.z }, { x: it.x, z: it.z }); pending = it; return; }
    }
    if (ray.ray.intersectPlane(ground0, hit) && world.walkable(hit.x, hit.z)) {
      if (P.sitting) standUp();
      path = findPath({ x: P.x, z: P.z }, { x: hit.x, z: hit.z }); pending = null;
    } else if (ray.ray.intersectPlane(ground0, hit)) toast("That's a long way down. The bridges connect each island.", 2800);
  };
  canvas.addEventListener('pointerdown', (e) => {
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    canvas.setPointerCapture?.(e.pointerId);
    downAt = { x: e.clientX, y: e.clientY, t: performance.now() };
    dragged = false;
    if (pointers.size === 2) { const [a, b] = [...pointers.values()]; pinch0 = Math.hypot(a.x - b.x, a.y - b.y); }
  });
  canvas.addEventListener('pointermove', (e) => {
    const p = pointers.get(e.pointerId);
    if (!p) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    p.x = e.clientX; p.y = e.clientY;
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinch0) cam.distGoal = clamp(cam.distGoal * (pinch0 / d), 10, 48);
      pinch0 = d; dragged = true; return;
    }
    if (Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y) > 5) dragged = true;
    if (dragged && !intro) {
      const upp = (2 * cam.dist * TANH) / innerHeight, ca = Math.cos(cam.az), sa = Math.sin(cam.az);
      cam.ox += -dx * upp * ca + (dy * upp / Math.sin(cam.el)) * -sa;
      cam.oz += dx * upp * sa + (dy * upp / Math.sin(cam.el)) * -ca;
      cam.panAt = time;
    }
  });
  canvas.addEventListener('pointermove', (e) => {
    if (coarse || intro || cardOpen || mode !== 'walk' || e.buttons) { tip.classList.remove('on'); canvas.style.cursor = ''; return; }
    let best: WorldItem | null = null, bd = 38;
    for (const it of world.items) {
      if (!it.label || it.kind === 'rat') continue;
      tmp.set(it.x, 0.6, it.z).project(camera);
      const d = Math.hypot(((tmp.x + 1) / 2) * innerWidth - e.clientX, ((1 - tmp.y) / 2) * innerHeight - e.clientY);
      if (d < bd) { bd = d; best = it; }
    }
    if (!best) { tip.classList.remove('on'); canvas.style.cursor = ''; return; }
    const sub = data.pins.find((p) => p.id === best!.id)?.kicker ?? '';
    tip.innerHTML = `<b>${best.label}</b>${sub ? `<span>${sub}</span>` : ''}`;
    tip.style.transform = `translate(${e.clientX + 14}px, ${e.clientY + 16}px)`;
    tip.classList.add('on'); canvas.style.cursor = 'pointer';
  });
  canvas.addEventListener('pointerleave', () => tip.classList.remove('on'));
  if (coarse) [dock.card, dock.passport, dock.help].forEach((sheet) => {
    let y0 = 0, t0 = 0, dy = 0, on = false;
    sheet.addEventListener('touchstart', (e) => { if (sheet.scrollTop > 0) return; y0 = e.touches[0].clientY; t0 = performance.now(); dy = 0; on = true; }, { passive: true });
    sheet.addEventListener('touchmove', (e) => { if (!on) return; dy = Math.max(0, e.touches[0].clientY - y0); sheet.style.translate = `0 ${dy}px`; }, { passive: true });
    sheet.addEventListener('touchend', () => { if (!on) return; on = false; const v = dy / Math.max(1, performance.now() - t0); sheet.style.translate = ''; if (dy > 110 || (dy > 40 && v > 0.5)) closeAll(); });
  });
  const upPtr = (e: PointerEvent) => {
    pointers.delete(e.pointerId);
    if (!dragged && performance.now() - downAt.t < 450 && pointers.size === 0) {
      if (intro) begin(); else clickWorld(e.clientX, e.clientY);
    }
    pinch0 = 0;
  };
  canvas.addEventListener('pointerup', upPtr);
  canvas.addEventListener('pointercancel', (e) => pointers.delete(e.pointerId));
  addEventListener('wheel', (e) => {
    if (cardOpen || (e.target instanceof HTMLElement && e.target.closest('.sheet'))) return;
    if (intro) return;
    const old = cam.distGoal, nw = clamp(old * Math.exp(e.deltaY * (e.ctrlKey ? 0.01 : 0.0018)), 10, 48);
    // Keep the point under the cursor fixed while zooming.
    ndc.set((e.clientX / innerWidth) * 2 - 1, -((e.clientY / innerHeight) * 2 - 1));
    ray.setFromCamera(ndc, camera);
    if (ray.ray.intersectPlane(ground0, hit)) {
      const k = 1 - nw / old;
      cam.ox += (hit.x - cam.tx) * k; cam.oz += (hit.z - cam.tz) * k; cam.panAt = time;
    }
    cam.distGoal = nw;
  }, { passive: true });
  const unlockAudio = () => sfx.unlock();
  addEventListener('pointerdown', unlockAudio, { once: true });
  addEventListener('keydown', unlockAudio, { once: true });
  const muteBtn = document.getElementById('w-sound');
  const paintMute = () => { if (muteBtn) { muteBtn.textContent = sfx.muted() ? 'Sound off' : 'Sound on'; muteBtn.setAttribute('aria-pressed', String(!sfx.muted())); } };
  paintMute();
  muteBtn?.addEventListener('click', () => { sfx.unlock(); sfx.setMuted(!sfx.muted()); paintMute(); sfx.tap(); });
  addEventListener('keydown', (e) => {
    if (e.target instanceof HTMLElement && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
    const gameKey = /^(Key[WASDEQFH]|Arrow\w+|Space|Enter|Escape|ShiftLeft|ShiftRight|Slash)$/.test(e.code);
    if (!gameKey) return;
    const btn = e.target instanceof HTMLElement && e.target.closest('button,a');
    if (btn && (e.code === 'Space' || e.code === 'Enter') && cardOpen) return;
    if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
    if (!keys.has(e.code)) { keys.add(e.code); if (!e.repeat) press(e.code); }
    else if (!e.repeat) press(e.code);
  });
  addEventListener('keyup', (e) => keys.delete(e.code));
  addEventListener('blur', () => keys.clear());

  // Touch controls.
  const stick = dock.touch.querySelector<HTMLElement>('.joy')!;
  const knob = stick.querySelector<HTMLElement>('i')!;
  let joyId = -1;
  const setJoy = (e: PointerEvent) => {
    const r = stick.getBoundingClientRect();
    let x = (e.clientX - (r.left + r.width / 2)) / (r.width / 2), y = (e.clientY - (r.top + r.height / 2)) / (r.height / 2);
    const m = Math.hypot(x, y); if (m > 1) { x /= m; y /= m; }
    joy.x = x; joy.y = y; knob.style.transform = `translate(${x * 34}px, ${y * 34}px)`;
  };
  stick.addEventListener('pointerdown', (e) => { joyId = e.pointerId; stick.setPointerCapture(e.pointerId); setJoy(e); });
  stick.addEventListener('pointermove', (e) => { if (e.pointerId === joyId) setJoy(e); });
  const endJoy = (e: PointerEvent) => { if (e.pointerId === joyId) { joyId = -1; joy.x = joy.y = 0; knob.style.transform = ''; } };
  stick.addEventListener('pointerup', endJoy); stick.addEventListener('pointercancel', endJoy);
  dock.touch.querySelectorAll<HTMLButtonElement>('button[data-code]').forEach((b) => {
    const code = b.dataset.code!;
    b.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (b.dataset.toggle) { P.skateToggle = !P.skateToggle; b.classList.toggle('on', P.skateToggle); return; }
      keys.add(code); press(code);
    });
    const off = () => keys.delete(code);
    b.addEventListener('pointerup', off); b.addEventListener('pointerleave', off); b.addEventListener('pointercancel', off);
  });

  $('w-skip').addEventListener('click', () => endRide(true));
  dock.pbtn.addEventListener('click', () => (cardOpen === 'passport' ? closeAll() : openPassport()));
  $('w-help-btn').addEventListener('click', toggleHelp);
  document.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', closeAll));

  /* ---------- intro ---------- */
  function begin() {
    if (!intro) return;
    intro = false;
    dock.title.classList.add('gone');
    document.documentElement.classList.add('playing');
    cam.dist = overview.dist;
    say(`In the ${data.places[Math.max(0, island)].label}. Use arrow keys or WASD to walk.`);
    hintTimer = 0.4;
  }
  dock.start.addEventListener('click', begin);
  dock.title.querySelector('.name')!.textContent = data.intro.name;
  dock.title.querySelector('.role')!.textContent = data.intro.role;
  dock.title.querySelector('.line')!.textContent = data.intro.line;
  setPassportBtn();

  /* ---------- frame ---------- */
  let last = 0, acc = 0, frames = 0, slow = 0, fast = 0;
  const tmp = new Vector3(), tmp2 = new Vector3();
  const frame = (ms: number, fixed?: number) => {
    const dt = fixed ?? clamp((ms - last) / 1000, 0.001, 0.08);
    last = ms;
    time += dt;
    if (!still && fixed === undefined) {
      acc += dt; frames++;
      if (frames === 40) {
        const avg = acc / frames;
        if (avg > 0.026) { slow++; fast = 0; } else if (avg < 0.016) { fast++; slow = 0; } else { slow = 0; fast = 0; }
        if (slow >= 1 && dpr > 0.75) { dpr = Math.max(0.75, dpr - 0.25); resize(); slow = 0; }
        else if (fast >= 4 && dpr < dprMax) { dpr = Math.min(dprMax, dpr + 0.25); resize(); fast = 0; }
        acc = 0; frames = 0;
      }
    }

    if (!intro || still) {
      const ff = critters.ferry;
      if (ff.phase !== 'docked') {
        updateWalk(0);
        P.x = ff.px; P.z = ff.pz; P.vx = P.vz = 0;
        player.group.position.set(ff.px, ff.py, ff.pz); player.group.rotation.y = critters.boat.rotation.y;
        pShadow.position.set(ff.px, -5, ff.pz);
      } else if (mode === 'walk') updateWalk(dt); else { updateWalk(dt * 0); updatePilot(dt); }
    } else {
      player.animate(dt, { speed: 0, skating: false, airborne: false, sitting: false, holding: false });
      player.group.position.set(P.x, 0, P.z); player.group.rotation.y = P.face;
      pShadow.position.set(P.x, 0.03, P.z);
    }
    sfx.props(mode === 'pilot' ? Math.min(1, Math.hypot(Q.vx, Q.vy, Q.vz) / 6 + 0.25) : 0);
    sfx.ambience(riding || intro ? 0.5 : 1);
    env.dt = dt; env.t = time; env.px = P.x; env.pz = P.z; env.pspeed = Math.hypot(P.vx, P.vz); env.skating = SKATE() && !riding; env.pmode = mode;
    critters.update(env);
    if (critters.ferry.arrive) {
      critters.endFerry(); P.x = critters.ferryHome.x; P.z = critters.ferryHome.z; P.vx = P.vz = 0; P.y = 0;
      sfx.stamp(); buzz([12, 70, 18]); say('Home at the hangar');
      toast('Welcome home. Your passport is full, and the whole map is stamped. Thanks for visiting.', 8000);
    }
    updateBall(dt);
    updatePigeons(time, dt);
    world.update(time, dt);

    // Held ball follows the hand; the drone follows its state.
    const flying = mode === 'pilot';
    Q.spin += ((flying ? 1 : 0) - Q.spin) * (1 - Math.exp(-dt * 3));
    world.quad.spin(dt, Q.spin * 70);
    world.quad.group.position.set(Q.x, Q.y + (flying ? Math.sin(time * 3) * 0.02 : 0), Q.z);
    world.quad.group.rotation.set(Q.tiltP, Q.yaw, -Q.tiltR, 'YXZ');
    if (!flying) { droneItem.x = Q.x; droneItem.z = Q.z; Q.tiltP *= 0.9; Q.tiltR *= 0.9; }

    // Hints and prompts.
    if (!intro && mode === 'walk' && !cardOpen) {
      hintTimer -= dt;
      if (hintTimer <= 0 && hintIdx < HINTS.length && !still) {
        toast(coarse ? TOUCH_HINTS[hintIdx] : HINTS[hintIdx], 6500);
        hintIdx++; hintTimer = 9;
      }
      let text = '';
      if (holding) text = `${kbd('E')} Throw`;
      else if (P.sitting) text = `${kbd('F')} Stand up`;
      else {
        const n = near();
        if (n) text = `${kbd('E')} ${n.it.label}`;
        else if (nearBench()) text = `${kbd('F')} Sit on the bench`;
      }
      dock.prompt.innerHTML = text;
      dock.prompt.classList.toggle('on', !!text);
      const isl = world.islandAt(P.x, P.z);
      if (isl >= 0 && isl !== island) { island = isl; say(`Arrived at ${data.places[isl].label}`); }
      pillEls.forEach((b, i) => b.classList.toggle('on', i === island));
    } else if (cardOpen || intro) dock.prompt.classList.remove('on');

    // Camera.
    const fx = mode === 'pilot' ? Q.x : P.x, fy = mode === 'pilot' ? Q.y : 0.6, fz = mode === 'pilot' ? Q.z : P.z;
    const kc = still ? 1 : 1 - Math.exp(-dt * (reduce ? 30 : 5));
    const moving = mode === 'pilot' || Math.hypot(P.vx, P.vz) > 0.3;
    if (intro || (moving && time - cam.panAt > 1.2)) { const k = Math.exp(-dt * (intro ? 5 : 2.5)); cam.ox *= k; cam.oz *= k; }
    const goal = intro ? overview : { tx: fx + cam.ox, ty: fy, tz: fz + cam.oz, dist: cam.distGoal };
    cam.tx += (goal.tx - cam.tx) * kc; cam.ty += (goal.ty - cam.ty) * kc; cam.tz += (goal.tz - cam.tz) * kc;
    cam.dist += (goal.dist - cam.dist) * (still ? 1 : 1 - Math.exp(-dt * 3));
    const ce = Math.cos(cam.el);
    camera.position.set(cam.tx + Math.sin(cam.az) * ce * 60, cam.ty + Math.sin(cam.el) * 60, cam.tz + Math.cos(cam.az) * ce * 60);
    camera.lookAt(cam.tx, cam.ty, cam.tz);
    const hh = cam.dist * TANH;
    camera.left = -hh * aspect; camera.right = hh * aspect; camera.top = hh; camera.bottom = -hh;
    camera.updateProjectionMatrix();
    const ext = intro ? 36 : 16;
    if (sc.right !== ext) { sc.left = -ext; sc.right = ext; sc.top = ext; sc.bottom = -ext; sc.updateProjectionMatrix(); }
    fill.position.set(cam.tx + 18, 10, cam.tz - 12); fill.target.position.set(cam.tx, 0, cam.tz);
    setDusk(opts.dusk !== undefined ? opts.dusk : 0.5 - 0.5 * Math.cos((time / 420) * Math.PI * 2));
    sun.position.set(cam.tx - 8, 22, cam.tz + 9);
    sun.target.position.set(cam.tx, 0, cam.tz);
    camera.updateMatrixWorld();

    // Buildings between the camera and you fade out.
    tmp.set(P.x, 0.9, P.z).project(camera);
    const pxn = tmp.x, pyn = tmp.y, pzn = tmp.z;
    for (const xr of xray) {
      let mnx = 9, mxx = -9, mny = 9, mxy = -9;
      for (const c of xr.corners) { tmp2.copy(c).project(camera); mnx = Math.min(mnx, tmp2.x); mxx = Math.max(mxx, tmp2.x); mny = Math.min(mny, tmp2.y); mxy = Math.max(mxy, tmp2.y); }
      tmp2.copy(xr.c).project(camera);
      const hide = !intro && mode === 'walk' && pxn > mnx - 0.01 && pxn < mxx + 0.01 && pyn > mny - 0.01 && pyn < mxy + 0.01 && tmp2.z < pzn - 0.002;
      xr.o += ((hide ? 0.22 : 1) - xr.o) * (still ? 1 : 1 - Math.exp(-dt * 8));
      const tr = xr.o < 0.99;
      if (tr !== xr.mat.transparent) { xr.mat.transparent = tr; xr.mat.needsUpdate = true; }
      xr.mat.opacity = xr.o;
    }

    // Speech bubbles follow their speaker.
    for (let i = bubbles.length - 1; i >= 0; i--) {
      const b = bubbles[i];
      tmp.set(b.x, b.y, b.z).project(camera);
      b.el.style.transform = `translate(${(((tmp.x + 1) / 2) * innerWidth).toFixed(1)}px, ${(((1 - tmp.y) / 2) * innerHeight).toFixed(1)}px) translate(-50%, -100%)`;
      b.el.classList.toggle('on', time < b.until);
      if (time > b.until + 0.4) { b.el.remove(); bubbles.splice(i, 1); }
    }

    // Pills.
    const lowest = innerHeight - 8;
    pillEls.forEach((el, i) => {
      tmp.copy(anchor(i));
      tmp.project(camera);
      const x = ((tmp.x + 1) / 2) * innerWidth, y = ((1 - tmp.y) / 2) * innerHeight;
      const show = (intro || cam.dist > 36) && tmp.z < 1 && x > -60 && x < innerWidth + 60 && y > 0 && y < lowest;
      el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, 0)`;
      el.style.opacity = show ? '1' : '0';
      el.style.pointerEvents = show ? 'auto' : 'none';
      el.tabIndex = show ? 0 : -1;
    });
    renderer.render(scene, camera);
  };

  /* ---------- boot ---------- */
  resize();
  addEventListener('resize', resize);
  cam.dist = overview.dist; cam.tx = overview.tx; cam.ty = overview.ty; cam.tz = overview.tz;
  if (!intro) { document.documentElement.classList.add('playing'); dock.title.classList.add('gone'); cam.dist = cam.distGoal; cam.tx = P.x; cam.tz = P.z; }
  if (opts.pilot) { enterPilot(); Q.y = 2.4; Q.x += 1.5; Q.yaw = 0.5; }
  if (opts.sit) { const b = world.items.find((i) => i.kind === 'bench' && i.index === (opts.at ?? 0)); if (b) sitDown(b); }
  if (opts.card) {
    const pin = data.pins.find((p) => p.id === opts.card);
    if (pin) openCard('pin', pin.id); else openCard('postcard', opts.card);
  }
  if (!still && window.matchMedia('(pointer: coarse)').matches) dock.touch.classList.add('on');
  document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); else resume(); });
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); stop(); });
  canvas.addEventListener('webglcontextrestored', resume);
  let running = false;
  function resume() { if (running || still) return; running = true; last = performance.now(); renderer.setAnimationLoop((ms) => frame(ms)); }
  function stop() { running = false; renderer.setAnimationLoop(null); }

  if (still) {
    for (let i = 0; i < 30; i++) frame(i * 16, 1 / 30);
    let n = 0;
    const again = () => { frame(n * 16, 1 / 60); if (++n < 5) requestAnimationFrame(again); else document.documentElement.dataset.ready = '1'; };
    requestAnimationFrame(again);
  } else { frame(performance.now(), 1 / 60); resume(); }
  return { stop, resume };
}
