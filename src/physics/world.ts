import RAPIER from '@dimforge/rapier3d-compat';
import { CELL, type PropDef, type Track } from '../track/track';

export const DT = 1 / 60;

// Kollisionsgruppen: obere 16 Bit = ist, untere 16 Bit = trifft
const G_GROUND = 1, G_KART = 2, G_PROP = 4, G_DEBRIS = 8, G_SOLID = 16;
const groups = (is: number, hits: number) => (is << 16) | hits;
export const GROUPS = {
  ground: groups(G_GROUND, 0xffff),
  solid: groups(G_SOLID, 0xffff),
  kart: groups(G_KART, G_GROUND | G_KART | G_PROP | G_SOLID),
  prop: groups(G_PROP, G_GROUND | G_KART | G_PROP | G_DEBRIS | G_SOLID),
  debris: groups(G_DEBRIS, G_GROUND | G_PROP | G_SOLID),
  /** kurz nach dem Zurücksetzen: fährt durch andere hindurch */
  ghost: groups(G_KART, G_GROUND | G_SOLID),
  wheelRay: groups(G_KART, G_GROUND),
};

export interface PropBody {
  def: PropDef;
  body: RAPIER.RigidBody;
  home: { p: RAPIER.Vector; q: RAPIER.Rotation };
  dynamic: boolean;
}

export async function initPhysics() {
  // rapier-compat meckelt intern über eine veraltete Init-Signatur; harmlos.
  const warn = console.warn;
  console.warn = () => {};
  try { await RAPIER.init(); } finally { console.warn = warn; }
}

const yawQuat = (yaw: number) => ({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) });

export class PhysicsWorld {
  readonly world: RAPIER.World;
  readonly props: PropBody[] = [];

  constructor(readonly track: Track, gravity: number) {
    this.world = new RAPIER.World({ x: 0, y: -gravity, z: 0 });
    this.world.timestep = DT;
    this.addGround();
    for (const d of [...track.def.props, ...track.signs]) this.addProp(d);
    this.addScenery();
  }

  private addGround() {
    const t = this.track;
    // Rapier: Zeilen laufen entlang z, Spalten entlang x, Ablage spaltenweise
    const h = new Float32Array(t.nx * t.nz);
    for (let i = 0; i < t.nx; i++) for (let j = 0; j < t.nz; j++) h[i * t.nz + j] = t.heights[j * t.nx + i];
    const sx = (t.nx - 1) * CELL, sz = (t.nz - 1) * CELL;
    const desc = RAPIER.ColliderDesc.heightfield(
      t.nz - 1, t.nx - 1, h, { x: sx, y: 1, z: sz }, RAPIER.HeightFieldFlags.FIX_INTERNAL_EDGES,
    )
      .setTranslation(t.x0 + sx / 2, 0, t.z0 + sz / 2)
      .setFriction(0.5)
      .setCollisionGroups(GROUPS.ground);
    this.world.createCollider(desc);
  }

  private addScenery() {
    const R = RAPIER;
    const fixed = (c: RAPIER.ColliderDesc, x: number, y: number, z: number) =>
      this.world.createCollider(c.setTranslation(x, y, z).setFriction(0.1).setRestitution(0.4).setCollisionGroups(GROUPS.solid));
    for (const t of [...this.track.pines, ...this.track.trees]) fixed(R.ColliderDesc.cylinder(2, 0.32 * t.size), t.x, t.y + 2, t.z);
    for (const t of this.track.rocks) fixed(R.ColliderDesc.ball(1.0 * t.size), t.x, t.y + 0.2, t.z);
    for (const b of this.track.def.barns ?? []) {
      const p = this.track.pos(b.s, b.u);
      this.world.createCollider(R.ColliderDesc.cuboid(4.2, 3, 5.4).setTranslation(p.x, p.y + 3, p.z).setRotation(yawQuat(p.heading + b.yaw)).setFriction(0.1).setCollisionGroups(GROUPS.solid));
    }
    for (const s of [this.track.def.startS, this.track.def.finishS]) for (const side of [-1, 1]) {
      const p = this.track.pos(s, side * (this.track.at(s).hw + 1.1));
      fixed(R.ColliderDesc.cylinder(3, 0.25), p.x, p.y + 3, p.z);
    }
  }

  private addProp(def: PropDef) {
    const at = this.track.pos(def.s, def.u, def.cut);
    const yaw = at.heading + (def.yaw ?? 0);
    const R = RAPIER;
    if (def.kind === 'ramp') {
      const { w = 5, l = 6, h = 1.3 } = def;
      // Keil: Vorderkante bündig im Boden, folgt dem Gefälle der Strecke
      const a = this.track.pos(def.s - l / 2, def.u, def.cut), b = this.track.pos(def.s + l / 2, def.u, def.cut);
      const body = this.world.createRigidBody(R.RigidBodyDesc.fixed().setTranslation(at.x, at.y, at.z).setRotation(yawQuat(yaw)));
      const y0 = a.y - at.y, y1 = b.y - at.y, x = w / 2, z = l / 2;
      const pts = new Float32Array([
        -x, y0 + 0.02, -z, x, y0 + 0.02, -z, -x, y1 + h, z, x, y1 + h, z,
        -x, y0 - 0.8, -z, x, y0 - 0.8, -z, -x, y1 - 0.8, z, x, y1 - 0.8, z,
      ]);
      const c = R.ColliderDesc.convexHull(pts)!.setFriction(0.2).setCollisionGroups(GROUPS.ground);
      this.world.createCollider(c, body);
      this.props.push({ def, body, dynamic: false, home: { p: body.translation(), q: body.rotation() } });
      return;
    }
    let y = at.y, q: RAPIER.Rotation = yawQuat(yaw), col: RAPIER.ColliderDesc;
    if (def.kind === 'bale') {
      y += 0.5;
      // Längsseite quer zur Fahrtrichtung bzw. entlang der Bande
      q = yawQuat(yaw + (Math.abs(def.u) > 7 ? Math.PI / 2 : 0));
      col = R.ColliderDesc.roundCuboid(0.95, 0.42, 0.5, 0.06).setDensity(26);
    } else if (def.kind === 'roundBale') {
      y += 0.85;
      // liegt auf der Seite, Achse quer zur Strecke
      q = mulQuat(yawQuat(yaw), { x: 0, y: 0, z: Math.SQRT1_2, w: Math.SQRT1_2 });
      col = R.ColliderDesc.cylinder(0.65, 0.85).setDensity(14);
    } else if (def.kind === 'sign') {
      y += 0.75;
      col = R.ColliderDesc.cuboid(0.7, 0.72, 0.06).setDensity(60);
    } else {
      y += 0.38;
      col = R.ColliderDesc.cone(0.36, 0.26).setDensity(30);
    }
    const body = this.world.createRigidBody(
      R.RigidBodyDesc.dynamic().setTranslation(at.x, y + 0.02, at.z).setRotation(q).setLinearDamping(0.5).setAngularDamping(1.2).setSleeping(true),
    );
    this.world.createCollider(col.setFriction(0.9).setRestitution(0.15).setCollisionGroups(GROUPS.prop), body);
    if (def.kind === 'sign') body.setBodyType(R.RigidBodyType.Fixed, false);
    this.props.push({ def, body, dynamic: true, home: { p: { x: at.x, y: y + 0.02, z: at.z }, q } });
  }

  /** Schilder stehen fest, bis eine Kiste direkt davor ist – sonst kippen sie am Hang um. */
  armSigns(k: RAPIER.Vector) {
    for (const p of this.props) {
      if (p.def.kind !== 'sign' || !p.body.isFixed()) continue;
      if (Math.hypot(p.home.p.x - k.x, p.home.p.y - k.y, p.home.p.z - k.z) < 2.8) p.body.setBodyType(RAPIER.RigidBodyType.Dynamic, true);
    }
  }

  resetProps() {
    for (const p of this.props) {
      if (!p.dynamic) continue;
      if (p.def.kind === 'sign') p.body.setBodyType(RAPIER.RigidBodyType.Fixed, false);
      p.body.setTranslation(p.home.p, false);
      p.body.setRotation(p.home.q, false);
      p.body.setLinvel({ x: 0, y: 0, z: 0 }, false);
      p.body.setAngvel({ x: 0, y: 0, z: 0 }, false);
      p.body.sleep();
    }
  }
}

function mulQuat(a: RAPIER.Rotation, b: RAPIER.Rotation): RAPIER.Rotation {
  return {
    x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
    y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
    z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
    w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
  };
}
