import { CanvasTexture, Group, Mesh, Sprite, SpriteMaterial, SRGBColorSpace, CapsuleGeometry } from 'three';
import { PAL, ball, box, clay, cyl, flatTexture, redMat } from './clay';

export type PoseState = {
  /** 0..1 how fast the character is moving (walk speed = 0.5). */
  speed: number;
  skating: boolean;
  airborne: boolean;
  sitting: boolean;
  holding: boolean;
};

export type Player = {
  group: Group;
  /** Visual height for camera framing. */
  height: number;
  animate(dt: number, s: PoseState): void;
};

function badgeTexture(): CanvasTexture {
  return flatTexture(128, 128, (c, w, h) => {
    c.fillStyle = '#c4452f';
    c.beginPath();
    c.roundRect(10, 10, w - 20, h - 20, 26);
    c.fill();
    c.fillStyle = '#fff1d6';
    c.font = 'bold 54px sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText('AT', w / 2, h / 2 + 3);
  });
}

export function createPlayer(): Player {
  const root = new Group();
  const body = new Group();
  root.add(body);

  const skin = PAL.peach;
  const makeLeg = (x: number) => {
    const pivot = new Group();
    pivot.position.set(x, 0.4, 0);
    const leg = new Mesh(new CapsuleGeometry(0.07, 0.26, 4, 10), clay(PAL.ink));
    leg.position.y = -0.18;
    leg.castShadow = true;
    pivot.add(leg, box(0.13, 0.07, 0.22, PAL.white, 0, -0.4, 0.04, 0.03));
    body.add(pivot);
    return pivot;
  };
  const legL = makeLeg(-0.09), legR = makeLeg(0.09);

  const torso = box(0.34, 0.4, 0.22, PAL.red, 0, 0.38, 0, 0.1);
  body.add(torso);
  body.add(box(0.16, 0.1, 0.02, PAL.white, 0, 0.52, 0.115, 0.01));

  const makeArm = (x: number) => {
    const pivot = new Group();
    pivot.position.set(x, 0.72, 0);
    const arm = new Mesh(new CapsuleGeometry(0.05, 0.22, 4, 8), redMat);
    arm.position.y = -0.14;
    arm.castShadow = true;
    pivot.add(arm, ball(0.055, skin, 0, -0.3, 0));
    body.add(pivot);
    return pivot;
  };
  const armL = makeArm(-0.22), armR = makeArm(0.22);

  const head = new Group();
  head.position.y = 0.9;
  head.add(ball(0.17, skin, 0, 0, 0));
  const hair = ball(0.18, PAL.ink, 0, 0.03, -0.015);
  hair.scale.set(1, 0.82, 1);
  head.add(hair);
  head.add(ball(0.02, PAL.ink, -0.06, -0.01, 0.16), ball(0.02, PAL.ink, 0.06, -0.01, 0.16));
  body.add(head);

  const badge = new Sprite(new SpriteMaterial({ map: badgeTexture(), transparent: true }));
  badge.material.map!.colorSpace = SRGBColorSpace;
  badge.scale.set(0.34, 0.34, 1);
  badge.position.y = 1.35;
  root.add(badge);

  // Held ball (shown while carrying it).
  const held = new Group();
  held.add(ball(0.12, redMat, 0, 0, 0));
  held.visible = false;
  body.add(held);

  // Skateboard.
  const board = new Group();
  board.add(box(0.92, 0.05, 0.26, PAL.apricot, 0, 0.1, 0, 0.025), box(0.5, 0.052, 0.07, PAL.red, 0, 0.1, 0, 0.01));
  [[-0.32, 0.1], [0.32, 0.1], [-0.32, -0.1], [0.32, -0.1]].forEach(([x, z]) => {
    const w = cyl(0.07, 0.07, 0.05, PAL.white, x, 0, z, 14);
    w.rotation.x = Math.PI / 2;
    w.position.y = 0.07;
    board.add(w);
  });
  board.visible = false;
  root.add(board);

  let phase = 0;
  let tuck = 0;
  const lerp = (a: number, b: number, k: number) => a + (b - a) * k;

  return {
    group: root,
    height: 1.1,
    animate(dt, s) {
      const k = 1 - Math.exp(-dt * 14);
      board.visible = s.skating || (s.airborne && board.visible);
      held.visible = s.holding;
      phase += dt * (6 + s.speed * 10);
      const walk = s.skating || s.sitting || s.airborne ? 0 : Math.min(1, s.speed * 2);
      let swing = Math.sin(phase) * 0.8 * walk;
      let lx = swing, rx = -swing, ax = -swing * 0.9, bx = swing * 0.9, lean = 0, y = 0;
      let lz = 0, rz = 0, azL = 0.06, azR = -0.06;
      if (walk < 0.05 && !s.skating && !s.airborne && !s.sitting) {
        const br = Math.sin(performance.now() / 900) * 0.025;
        ax = bx = br;
      }
      if (s.skating) {
        lx = 0.35; rx = -0.3; ax = -0.35; bx = 0.35;
        azL = 0.5; azR = -0.5;
        lean = 0.14 + s.speed * 0.1;
        y = 0.1;
      }
      tuck = lerp(tuck, s.airborne ? 1 : 0, 1 - Math.exp(-dt * 16));
      if (s.airborne) { lx = -0.6 * tuck; rx = -0.6 * tuck; ax = -0.9 * tuck; bx = -0.9 * tuck; azL = 0.9; azR = -0.9; }
      if (s.sitting) { lx = rx = -1.45; ax = bx = -0.6; y = -0.1; lean = -0.04; }
      if (s.holding && !s.sitting) { bx = -1.1; azR = -0.1; }
      legL.rotation.x = lerp(legL.rotation.x, lx, k);
      legR.rotation.x = lerp(legR.rotation.x, rx, k);
      legL.rotation.z = lerp(legL.rotation.z, lz, k);
      legR.rotation.z = lerp(legR.rotation.z, rz, k);
      armL.rotation.x = lerp(armL.rotation.x, ax, k);
      armR.rotation.x = lerp(armR.rotation.x, bx, k);
      armL.rotation.z = lerp(armL.rotation.z, azL, k);
      armR.rotation.z = lerp(armR.rotation.z, azR, k);
      body.rotation.x = lerp(body.rotation.x, lean, k);
      body.position.y = lerp(body.position.y, y + Math.abs(Math.sin(phase)) * 0.03 * walk + (s.skating ? 0.04 : 0), k);
      held.position.set(0.22, 0.52 - 0.1, 0.25);
      if (s.skating) board.position.y = 0;
    },
  };
}
