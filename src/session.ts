import * as THREE from 'three';
import type { Sound } from './audio/sound';
import { clamp } from './core/math';
import { lookOf, rivalPace, statsOf, type Build } from './game/parts';
import { Ghost } from './game/ghost';
import type { KartInput } from './physics/kart';
import type { Tuning } from './physics/tuning';
import { DT } from './physics/world';
import { Race, type Racer } from './race/race';
import { ChickenView, CrowdView } from './render/animals';
import { ChaseCamera } from './render/chaseCamera';
import { Effects } from './render/effects';
import { KartModel, disposeTree, ghostModel } from './render/kartModel';
import { Label } from './render/labels';
import { PropView, buildScenery, buildSky, cullFar } from './render/scenery';
import { FOG } from './render/toon';
import { themeOf } from './render/themes';
import { Track, type TrackDef } from './track/track';

const SUN = new THREE.Vector3(-0.5, 1, -0.42).normalize();
const SHADOW = 1536, SHADOW_R = 34;
const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)];

/** Eine geladene Strecke samt Rennen, Grafik und Effekten. */
export class Session {
  readonly track: Track;
  readonly race: Race;
  readonly scene = new THREE.Scene();
  readonly chase: ChaseCamera;
  readonly models: KartModel[];
  crashes = 0;
  hens = 0;

  private sun = new THREE.DirectionalLight(0xfff3da, 2.75);
  private sky: THREE.Group;
  private scenery: THREE.Group;
  private props: PropView;
  private hensView: ChickenView;
  private crowd: CrowdView;
  private fx: Effects;
  private labels: (Label | null)[];
  private clock = 0;
  private acc = 0;
  private lastWord = -9;
  private lastDrop = -9;
  private lastCull = -9;
  private lastTalk = -9;
  private orbit = 0;
  private ghost: Ghost | null = null;
  private ghostView: THREE.Group | null = null;
  private ghostPose = [0, 0, 0, 0, 0, 0, 1];

  constructor(def: TrackDef, tune: Tuning, readonly opponents: boolean, build: Build, private sound: Sound, lite: boolean) {
    this.track = new Track(def);
    this.race = new Race(this.track, tune, opponents);
    const { scene, sun } = this, T = themeOf(def.theme);
    FOG.set(T.fog);
    sun.color.set(T.sun);
    this.sky = buildSky(T);
    scene.fog = new THREE.Fog(FOG, 130, 520);
    sun.castShadow = true;
    sun.shadow.mapSize.set(SHADOW, SHADOW);
    Object.assign(sun.shadow.camera, { left: -SHADOW_R, right: SHADOW_R, top: SHADOW_R, bottom: -SHADOW_R, near: 1, far: 160 });
    sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.04;
    scene.add(sun, sun.target, new THREE.HemisphereLight(T.hemiSky, T.hemiGround, 1.35));
    this.scenery = buildScenery(this.track);
    this.props = new PropView(this.race.pw);
    this.hensView = new ChickenView(this.race.chickens);
    this.crowd = new CrowdView(this.track);
    this.chase = new ChaseCamera(this.track);
    scene.add(this.sky, this.scenery, this.props.group, this.hensView.group, this.crowd.group, this.chase.cam);
    this.models = this.race.racers.map((r) => new KartModel(scene, r.kart, this.race.pw.world, r.look, r !== this.race.player));
    this.setBuild(build);
    this.setLite(lite);
    this.labels = this.race.racers.map((r) => (r.persona ? new Label(scene, r) : null));
    this.fx = new Effects(scene, this.chase.cam, T.dust, T.grassDust);
    this.race.chickens.onHit = (c, k) => {
      _v.set(c.x, c.y + 0.5, c.z);
      this.fx.burst(_v, 9, 3.5, 0.13, c.brown ? 0xe0a566 : 0xffffff, -0.6);
      const hd = k.pos.distanceTo(this.player.kart.pos);
      if (hd < 40) this.sound.cluck(1 - hd / 40);
      if (k === this.player.kart) { this.hens++; this.word(pick(['GAAACK!', 'BOOOK!', 'GACK!']), '#ffffff', 2.4); }
    };
    for (let i = 0; i < 60; i++) this.race.step(IDLE);
    this.clearEvents();
    this.chase.snap(this.player.kart);
  }

  /** Kiste des Spielers umbauen: Fahrwerte, Extra und Modell. */
  setBuild(b: Build) {
    const s = statsOf(b), p = this.player;
    p.kart.setMass(s.kg); p.kart.offroad = s.offroad; p.kart.extra = s.extra;
    p.kart.refillExtra();
    this.race.rivalPace = rivalPace(s);
    p.look = lookOf(b);
    this.models[0].dispose();
    this.models[0] = new KartModel(this.scene, p.kart, this.race.pw.world, p.look);
  }
  /** Weniger Details für schwächere Geräte */
  setLite(on: boolean) {
    const n = on ? 768 : SHADOW;
    if (this.sun.shadow.mapSize.x !== n) { this.sun.shadow.mapSize.set(n, n); this.sun.shadow.map?.dispose(); this.sun.shadow.map = null; }
    this.crowd.group.visible = !on;
    const t = this.scenery.getObjectByName('tufts');
    if (t) t.visible = !on;
  }
  setGhost(g: Ghost | null) {
    if (this.ghostView) { this.ghostView.removeFromParent(); disposeTree(this.ghostView); this.ghostView = null; }
    this.ghost = g;
    if (g) { this.ghostView = ghostModel(g.look); this.scene.add(this.ghostView); }
  }
  private updateGhost(a: number) {
    const v = this.ghostView, g = this.ghost;
    if (!v || !g) return;
    const alive = g.at(this.race.time + (this.race.running ? (a - 1) * DT : 0), this.ghostPose), q = this.ghostPose;
    v.position.set(q[0], q[1], q[2]); v.quaternion.set(q[3], q[4], q[5], q[6]);
    // direkt in der eigenen Kiste würde er nur stören
    v.visible = alive && this.race.running && v.position.distanceTo(this.models[0].root.position) > 1.6;
  }

  get player() { return this.race.player; }
  get cam() { return this.chase.cam; }

  private clearEvents() { for (const k of this.race.karts) k.events.length = 0; this.race.events.length = 0; }

  restart() {
    for (const m of this.models) m.repair();
    this.race.reset();
    this.props.update(true);
    this.fx.clear();
    for (const l of this.labels) l?.clear();
    this.clearEvents();
    this.crashes = this.hens = 0;
    this.chase.snap(this.player.kart);
  }

  /** Startsprüche während des Countdowns. */
  introduce(i: number) {
    const list = this.race.racers.filter((r) => r.persona), r = list[i % Math.max(1, list.length)];
    for (const l of this.labels) l?.clear();
    if (r) this.talk(r, 'start', true);
  }

  private talk(r: Racer, kind: 'start' | 'pass' | 'passed' | 'crash' | 'hit', force = false) {
    if (!r.persona || (!force && this.clock - this.lastTalk < 1.3)) return;
    if (r.kart.pos.distanceTo(this.player.kart.pos) > 45) return;
    if (this.labels[this.race.racers.indexOf(r)]!.say(pick(r.persona.says[kind]), force)) this.lastTalk = this.clock;
  }

  private word(t: string, color?: string, size?: number) {
    if (this.clock - this.lastWord < 0.6) return;
    this.lastWord = this.clock;
    this.fx.word(t, this.player.kart.pos, color, size);
  }

  private handleEvents() {
    const { race, fx, chase, clock } = this, me = this.player;
    race.racers.forEach((r, i) => {
      const k = r.kart, m = this.models[i], mine = r === me;
      const near = mine || k.pos.distanceTo(me.kart.pos) < 50;
      if (near) for (const e of k.events) {
        if (e.type === 'crash') {
          m.jolt(e.force);
          if (mine || e.force > 2.5) this.sound.crash(e.force, mine ? 1 : 0.5 * clamp(1 - k.pos.distanceTo(me.kart.pos) / 35, 0, 1));
          fx.burst(k.pos, Math.round(clamp(e.force * (mine ? 2 : 1), 3, 16)), 6, 0.2);
          if (mine) chase.bump(clamp(e.force / 11, 0.12, 0.9));
          if (e.force < 3.4) continue;
          // Wer war's? Steht jemand direkt daneben, gibt es Kommentare
          const other = race.racers.find((o) => o !== r && o.kart.pos.distanceTo(k.pos) < 3.2);
          if (mine) {
            if (clock - this.lastWord > 0.6) this.crashes++;
            this.word(pick(['KRACH!', 'RUMMS!', 'KNACK!', 'SCHEPPER!']), e.force > 8 ? '#e8412f' : '#ff8a1f', e.force > 8 ? 3.4 : 2.6);
            if (clock - this.lastDrop > 0.5 && m.dropPart(e.dir)) this.lastDrop = clock;
            if (e.force > 9) m.dropPart(e.dir);
            if (other) this.talk(other, 'hit');
          } else {
            if (Math.random() < 0.5) m.dropPart(e.dir);
            this.talk(r, other === me ? 'hit' : 'crash');
          }
        } else if (e.type === 'land') {
          m.jolt(e.force * 0.62);
          if (mine) { chase.bump(clamp((e.force - 4) / 20, 0, 0.55)); if (e.air > 0.18) this.sound.land(e.force); }
          if (e.air > 0.45) {
            for (const w of k.wheels) fx.burst(_v.copy(w.mount).setY(w.mount.y - w.drop - 0.2).applyMatrix4(m.root.matrixWorld), mine ? 4 : 2, 4.5, 0.26, themeOf(this.track.def.theme).dust);
            if (mine) this.word(pick(['BOING!', 'PLUMPS!', 'HOPPLA!']), '#ffd23c', 2.4);
          }
          if (mine && e.force > 15) m.dropPart(k.fwd);
        } else if (e.type === 'boost') {
          fx.burst(k.pos, mine ? 10 : 5, 4, 0.28, e.level === 2 ? 0xff8a1f : 0xffd23c);
          if (mine) this.word(e.level === 2 ? 'WUSCH!' : 'ZACK!', e.level === 2 ? '#2f8fe0' : '#25b8a5', 2.3);
          if (mine) this.sound.boost(e.level);
          m.jolt(3);
        } else if (e.type === 'foam') {
          if (mine) { this.sound.foam(); this.word('PFFFFT!', '#ffffff', 2.6); }
          m.jolt(2.5);
        } else if (e.type === 'sail') {
          if (mine) this.sound.sail(e.on);
        } else if (e.type === 'respawn') {
          fx.burst(k.pos, 14, 4, 0.4);
          if (mine) chase.snap(k);
        }
      }
      k.events.length = 0;
    });
    for (const e of race.events) if (e.type === 'pass') {
      if (e.by === me) { this.talk(e.of, 'passed'); this.sound.pass(); }
      else if (e.of === me || Math.random() < 0.25) this.talk(e.by, 'pass');
    }
    race.events.length = 0;
  }

  /** onStep läuft vor jedem Physikschritt und liefert die Eingabe. */
  update(dt: number, mode: 'menu' | 'drive', onStep: () => KartInput) {
    this.clock += dt;
    this.acc += dt;
    while (this.acc >= DT) { this.race.step(onStep()); this.handleEvents(); this.acc -= DT; }
    const a = this.acc / DT, me = this.models[0], cam = this.cam;
    this.models.forEach((m, i) => {
      const r = this.race.racers[i], far = i > 0 && r.kart.pos.distanceTo(cam.position) > 230;
      m.update(a, dt);
      m.root.visible &&= !far;
      if (!far) m.root.updateMatrixWorld(true);
      if (i > 0 && !far) this.fx.trail(r.kart, m.root, dt);
    });
    this.updateGhost(a);
    this.fx.update(this.player.kart, me.root, dt);
    this.props.update();

    if (mode === 'menu') this.menuCamera(dt);
    else this.chase.update(this.player.kart, me.root, dt);
    this.hensView.update(cam.position);
    this.crowd.update(this.clock, cam.position);
    cam.updateMatrixWorld();
    this.labels.forEach((l, i) => l?.update(this.models[i].root, cam, dt, mode === 'drive' && this.player.time === null));

    if (this.clock - this.lastCull > 0.4) { this.lastCull = this.clock; cullFar(this.scenery, cam.position); }
    this.sky.position.set(cam.position.x, cam.position.y * 0.97, cam.position.z);
    // Schattenkamera folgt, auf Texel gerundet gegen Flimmern
    const g = ((SHADOW_R * 2) / SHADOW) * 8, f = this.player.kart.fwd, tp = me.root.position, off = mode === 'menu' ? 6 : 16;
    this.sun.target.position.set(Math.round((tp.x + f.x * off) / g) * g, Math.round(tp.y / g) * g, Math.round((tp.z + f.z * off) / g) * g);
    this.sun.position.copy(this.sun.target.position).addScaledVector(SUN, 80);
  }

  private menuCamera(dt: number) {
    const cam = this.cam, wide = cam.aspect > 1;
    this.orbit += this.chase.calm ? 0 : dt * 0.25;
    const h = this.player.kart.where.heading, sway = Math.sin(this.orbit) * 0.18;
    if (cam.fov !== 50) { cam.fov = 50; cam.updateProjectionMatrix(); }
    const c = new THREE.Vector3();
    if (this.opponents) {
      // schräg von vorn auf die Startaufstellung
      const m = this.track.pos(this.track.def.startS - 6, 0), a = h + 0.42 + sway, r = wide ? 14 : 17;
      c.set(m.x, m.y + 0.6, m.z);
      cam.position.set(c.x + Math.sin(a) * r, m.y + 2.2, c.z + Math.cos(a) * r);
    } else {
      c.copy(this.models[0].root.position).y += 0.4;
      const a = h + 0.7 + sway, r = wide ? 5.2 : 6;
      cam.position.set(c.x + Math.sin(a) * r, c.y + 0.9, c.z + Math.cos(a) * r);
    }
    cam.position.y = Math.max(cam.position.y, this.track.heightAt(cam.position.x, cam.position.z) + 0.8);
    cam.lookAt(c);
    // Motiv neben die Tafel rücken: quer nach rechts, hochkant nach oben
    // (setViewOffset übernimmt das Seitenverhältnis aus Breite/Höhe, also das echte angeben)
    const w = 1000 * cam.aspect;
    cam.setViewOffset(w, 1000, wide ? -0.17 * w : 0, wide ? 0 : 270, w, 1000);
  }
  leaveMenu() { this.cam.clearViewOffset(); }

  dispose() {
    disposeTree(this.scene);
    this.sun.dispose();
    this.race.dispose();
  }
}
const IDLE: KartInput = { steer: 0, brake: false, drift: false };
const _v = new THREE.Vector3();
