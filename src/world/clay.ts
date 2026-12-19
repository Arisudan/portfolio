import {
  BoxGeometry, CanvasTexture, ConeGeometry, CylinderGeometry, Group, Mesh, MeshBasicMaterial,
  MeshStandardMaterial, PlaneGeometry, SphereGeometry, SRGBColorSpace, TorusGeometry,
  type BufferGeometry, type Material, type Object3D,
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

/** Cream and peach clay with one red accent. */
export const PAL = {
  cream: 0xf3ecd9,
  white: 0xfff1d6,
  sand: 0xefcdb0,
  peach: 0xf2cbb0,
  apricot: 0xffbe94,
  orange: 0xffad6b,
  rock: 0xe3c4a4,
  rockDark: 0xcfa985,
  sage: 0xcfdcc4,
  sageDark: 0xb4c8a8,
  sea: 0xa5cbc3,
  ink: 0x4a3d33,
  inkSoft: 0x7a6857,
  red: 0xc4452f,
  pink: 0xeda3b6,
} as const;

const mats = new Map<number, MeshStandardMaterial>();
/** Matte clay material, cached per colour. */
export function clay(color: number): MeshStandardMaterial {
  let m = mats.get(color);
  if (!m) {
    m = new MeshStandardMaterial({ color, roughness: 0.94, metalness: 0 });
    mats.set(color, m);
  }
  return m;
}
export const redMat = clay(PAL.red);
export const glowMat = new MeshBasicMaterial({ color: 0xffd9a8 });

type Mat = number | Material;
const mat = (c: Mat) => (typeof c === 'number' ? clay(c) : c);

function place<T extends Object3D>(o: T, x: number, y: number, z: number): T {
  o.position.set(x, y, z);
  o.castShadow = true;
  o.receiveShadow = true;
  return o;
}

/** Rounded box with its base at y. (x, z) is the centre of the base. */
export function box(w: number, h: number, d: number, color: Mat, x = 0, y = 0, z = 0, round = 0.06) {
  const g: BufferGeometry = round > 0
    ? new RoundedBoxGeometry(w, h, d, 3, Math.min(round, w / 2.2, h / 2.2, d / 2.2))
    : new BoxGeometry(w, h, d);
  return place(new Mesh(g, mat(color)), x, y + h / 2, z);
}

export function cyl(rt: number, rb: number, h: number, color: Mat, x = 0, y = 0, z = 0, seg = 28) {
  return place(new Mesh(new CylinderGeometry(rt, rb, h, seg), mat(color)), x, y + h / 2, z);
}

export function cone(r: number, h: number, color: Mat, x = 0, y = 0, z = 0, seg = 24) {
  return place(new Mesh(new ConeGeometry(r, h, seg), mat(color)), x, y + h / 2, z);
}

export function ball(r: number, color: Mat, x = 0, y = 0, z = 0) {
  return place(new Mesh(new SphereGeometry(r, 20, 14), mat(color)), x, y, z);
}

export function ring(r: number, tube: number, color: Mat, x = 0, y = 0, z = 0) {
  const m = new Mesh(new TorusGeometry(r, tube, 8, 48), mat(color));
  m.rotation.x = Math.PI / 2;
  return place(m, x, y, z);
}

/** A round clay tree. */
export function tree(x: number, z: number, s = 1, color: number = PAL.sage): Group {
  const g = new Group();
  g.add(cyl(0.07 * s, 0.1 * s, 0.45 * s, PAL.rock));
  g.add(ball(0.4 * s, color, 0, 0.68 * s, 0));
  g.add(ball(0.28 * s, color, 0.12 * s, 1.05 * s, 0.05 * s));
  g.position.set(x, 0, z);
  return g;
}

export function pine(x: number, z: number, s = 1): Group {
  const g = new Group();
  g.add(cyl(0.06 * s, 0.08 * s, 0.3 * s, PAL.rock));
  for (let i = 0; i < 3; i++) g.add(cone((0.44 - i * 0.1) * s, 0.5 * s, i % 2 ? PAL.sageDark : PAL.sage, 0, (0.3 + i * 0.28) * s, 0, 14));
  g.position.set(x, 0, z);
  return g;
}

export function flatTexture(w: number, h: number, draw: (c: CanvasRenderingContext2D, w: number, h: number) => void) {
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  draw(cv.getContext('2d')!, w, h);
  const tex = new CanvasTexture(cv);
  tex.colorSpace = SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

let blobTex: CanvasTexture | null = null;
/** Soft round shadow blob for floating things. */
export function blob(size: number, opacity = 0.28): Mesh {
  blobTex ??= flatTexture(128, 128, (c) => {
    const g = c.createRadialGradient(64, 64, 4, 64, 64, 62);
    g.addColorStop(0, 'rgba(90,60,40,0.9)');
    g.addColorStop(1, 'rgba(90,60,40,0)');
    c.fillStyle = g;
    c.fillRect(0, 0, 128, 128);
  });
  const m = new Mesh(
    new PlaneGeometry(size, size),
    new MeshBasicMaterial({ map: blobTex, transparent: true, opacity, depthWrite: false }),
  );
  m.rotation.x = -Math.PI / 2;
  m.renderOrder = -1;
  return m;
}

export type Quad = {
  group: Group;
  /** Turn the propellers. rate is radians per second. */
  spin(dt: number, rate: number): void;
};

/** The quadcopter: clay body, red motors, propellers that turn. */
export function createQuad(scale = 1): Quad {
  const g = new Group();
  const props: Group[] = [];
  g.add(box(0.9, 0.22, 0.9, PAL.white, 0, 0.12, 0, 0.1));
  g.add(box(0.62, 0.12, 0.62, PAL.cream, 0, 0.32, 0, 0.05));
  g.add(box(0.36, 0.1, 0.5, PAL.ink, 0, 0.42, 0, 0.04));
  g.add(ball(0.09, redMat, 0, 0.18, 0.5));
  g.add(box(0.2, 0.16, 0.14, PAL.inkSoft, 0, 0.12, 0.5, 0.05));
  const dirs: [number, number][] = [[1, 1], [-1, 1], [-1, -1], [1, -1]];
  dirs.forEach(([sx, sz], i) => {
    const arm = box(0.14, 0.1, 1.5, PAL.cream, 0, 0, 0, 0.04);
    arm.position.set(sx * 0.52, 0.19, sz * 0.52);
    arm.rotation.y = (sx * sz > 0 ? 1 : -1) * (Math.PI / 4);
    g.add(arm);
    g.add(cyl(0.14, 0.16, 0.2, redMat, sx * 0.92, 0.14, sz * 0.92, 20));
    const p = new Group();
    p.position.set(sx * 0.92, 0.42, sz * 0.92);
    p.add(box(1.0, 0.025, 0.12, PAL.ink, 0, 0, 0, 0.012), box(0.12, 0.025, 1.0, PAL.ink, 0, 0, 0, 0.012));
    p.add(cyl(0.07, 0.07, 0.05, redMat, 0, 0, 0, 12));
    p.userData.dir = i % 2 ? 1 : -1;
    g.add(p);
    props.push(p);
  });
  g.scale.setScalar(scale);
  return {
    group: g,
    spin(dt, rate) {
      for (const p of props) p.rotation.y += dt * rate * (p.userData.dir as number);
    },
  };
}
