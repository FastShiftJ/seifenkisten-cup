import * as THREE from 'three';
import { noise2, rng } from '../core/math';
import type { PhysicsWorld } from '../physics/world';
import { CELL, type Deco, type PropKind, type Track } from '../track/track';
import { PAL, ball, box, cartoon, cartoonInstances, cyl, ramp, textTexture, type Piece } from './toon';

// ---------------------------------------------------------------- Gelände
function terrainMaterial(track: Track) {
  const N = 128, px = new Uint8Array(N * N);
  // kachelbares Rauschen
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    let v = 0;
    for (const [f, a] of [[8, 0.6], [16, 0.4]] as const) {
      const x = (i / N) * f, y = (j / N) * f, u = i / N, w = j / N;
      const n = (ox: number, oy: number) => noise2(x + ox * f + 50, y + oy * f + 50);
      v += a * ((n(0, 0) * (1 - u) + n(-1, 0) * u) * (1 - w) + (n(0, -1) * (1 - u) + n(-1, -1) * u) * w);
    }
    px[j * N + i] = Math.max(0, Math.min(255, 128 + v * 150));
  }
  const tex = new THREE.DataTexture(px, N, N, THREE.RedFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true; tex.needsUpdate = true;

  const m = new THREE.MeshToonMaterial({ gradientMap: ramp });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.noiseT = { value: tex };
    sh.uniforms.lineS = { value: new THREE.Vector2(track.def.startS + 1.6, track.def.finishS) };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aRoad; attribute float aCut; varying float vCut; varying vec4 vRoad; varying vec3 vWp; varying float vNy;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRoad = aRoad; vCut = aCut; vWp = position; vNy = normal.y;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec4 vRoad; varying float vCut; varying vec3 vWp; varying float vNy; uniform sampler2D noiseT; uniform vec2 lineS;
        vec3 hex(float r, float g, float b) { return pow(vec3(r, g, b) / 255.0, vec3(2.2)); }
        float edge(float e, float v) { float w = fwidth(v) * 0.75; return smoothstep(e - w, e + w, v); }`)
      .replace('#include <color_fragment>', `
        float n1 = texture2D(noiseT, vWp.xz * 0.011).r, n2 = texture2D(noiseT, vWp.xz * 0.06).r;
        float au = abs(vRoad.x), hw = vRoad.z, s = vRoad.y;
        // Wiese in drei klaren Tönen
        vec3 grass = mix(hex(126.,203.,68.), hex(152.,219.,80.), edge(0.5, n1 + (n2 - 0.5) * 0.35));
        grass = mix(grass, hex(103.,186.,66.), edge(0.63, 1.0 - n1 + (n2 - 0.5) * 0.3));
        vec3 rock = mix(hex(214.,170.,112.), hex(190.,143.,92.), edge(0.5, n2));
        grass = mix(grass, rock, 1.0 - edge(0.70, vNy + (n2 - 0.5) * 0.12));
        // Schotterweg mit Fahrspuren
        float wob = (n2 - 0.5) * 0.35, d = au + wob;
        vec3 road = mix(hex(240.,205.,146.), hex(230.,189.,126.), edge(0.52, n1 * 0.4 + n2 * 0.6));
        float rut = 1.0 - edge(0.42 + (n2 - 0.5) * 0.3, abs(au - 1.7));
        road = mix(road, hex(218.,172.,108.), rut * 0.8);
        float peb = texture2D(noiseT, vWp.xz * 0.31).r;
        road = mix(road, hex(196.,148.,92.), edge(0.80, peb));
        // Abkürzung: schmaler, dunklerer Trampelpfad
        float ce = vCut + wob * 1.3;
        vec3 trail = mix(hex(214.,170.,110.), hex(198.,150.,94.), edge(0.5, n1 * 0.3 + n2 * 0.7));
        trail = mix(trail, hex(150.,104.,64.), edge(0.76, peb));
        vec3 off = mix(trail, grass, edge(0.0, ce));
        off = mix(off, hex(92.,58.,38.), edge(-0.08, ce) * (1.0 - edge(0.08, ce)));
        vec3 col = mix(road, off, edge(hw, d));
        // getuschter Rand
        float line = edge(hw - 0.09, d) * (1.0 - edge(hw + 0.09, d)) * step(0.0, ce);
        col = mix(col, hex(92.,58.,38.), line);
        // Curbs in engen Kurven
        float inKerb = edge(hw - 0.75, au) * (1.0 - edge(hw + 0.12, au)) * step(0.022, abs(vRoad.w)) * step(0.2, vCut);
        float k = fract(s / 3.0);
        vec3 kerb = mix(hex(255.,250.,240.), hex(255.,122.,26.), step(0.5, k));
        float kl = edge(hw - 0.75, au) * (1.0 - edge(hw - 0.63, au)) + edge(hw, au) * (1.0 - edge(hw + 0.12, au));
        col = mix(col, mix(kerb, hex(43.,29.,26.), min(kl, 1.0)), inKerb);
        // Start- und Ziellinie
        for (int i = 0; i < 2; i++) {
          float ds = s - (i == 0 ? lineS.x : lineS.y);
          if (abs(ds) < 1.2 && au < hw - 0.1) {
            float ch = mod(floor(ds / 0.8 + 20.0) + floor(vRoad.x / 0.8 + 40.0), 2.0);
            col = mix(hex(43.,29.,26.), vec3(1.0), ch);
          }
        }
        diffuseColor.rgb = col;`);
  };
  return m;
}

export function buildTerrain(track: Track) {
  const { nx, nz, heights: h } = track;
  const g = new THREE.Group();
  const mat = terrainMaterial(track);
  const H = (i: number, j: number) => h[Math.max(0, Math.min(nz - 1, j)) * nx + Math.max(0, Math.min(nx - 1, i))];
  const STEP = 56;
  const v = new THREE.Vector3();
  for (let j0 = 0; j0 < nz - 1; j0 += STEP) for (let i0 = 0; i0 < nx - 1; i0 += STEP) {
    const j1 = Math.min(nz - 1, j0 + STEP), i1 = Math.min(nx - 1, i0 + STEP);
    const w = i1 - i0 + 1, d = j1 - j0 + 1;
    // Kacheln weit weg von der Strecke weglassen
    const pos = new Float32Array(w * d * 3), nor = new Float32Array(w * d * 3), road = new Float32Array(w * d * 4), cut = new Float32Array(w * d);
    let k = 0;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++, k++) {
      const id = j * nx + i;
      pos[k * 3] = track.x0 + i * CELL; pos[k * 3 + 1] = h[id]; pos[k * 3 + 2] = track.z0 + j * CELL;
      v.set(H(i - 1, j) - H(i + 1, j), 2 * CELL, H(i, j - 1) - H(i, j + 1)).normalize().toArray(nor, k * 3);
      cut[k] = track.cutEdge[id];
      road[k * 4] = track.latU[id]; road[k * 4 + 1] = track.alongS[id]; road[k * 4 + 2] = track.halfW[id];
      road[k * 4 + 3] = Math.abs(track.latU[id]) < 40 ? track.at(track.alongS[id]).curv : 0;
    }
    const idx: number[] = [];
    for (let j = 0; j < d - 1; j++) for (let i = 0; i < w - 1; i++) {
      const a = j * w + i, b = a + 1, c = a + w, e = c + 1;
      idx.push(a, c, b, e, b, c);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    geo.setAttribute('aRoad', new THREE.BufferAttribute(road, 4));
    geo.setAttribute('aCut', new THREE.BufferAttribute(cut, 1));
    geo.setIndex(idx);
    geo.computeBoundingSphere();
    const m = new THREE.Mesh(geo, mat);
    m.receiveShadow = true;
    g.add(m);
  }
  return g;
}

// ---------------------------------------------------------------- Bäume & Co
const PINE: Piece[] = [
  { g: cyl(0.22, 0.32, 1.6, 7), c: PAL.trunk, p: [0, 0.7, 0] },
  { g: new THREE.ConeGeometry(1.9, 2.4, 9), c: PAL.pine, p: [0, 2.3, 0] },
  { g: new THREE.ConeGeometry(1.45, 2.1, 9), c: PAL.pineLight, p: [0, 3.6, 0] },
  { g: new THREE.ConeGeometry(0.95, 1.8, 9), c: PAL.pine, p: [0, 4.8, 0] },
];
const TREE: Piece[] = [
  { g: cyl(0.2, 0.32, 2.2, 7), c: PAL.trunk, p: [0, 1, 0] },
  { g: ball(1.5, 9, 6), c: PAL.leaf, p: [0, 3.1, 0] },
  { g: ball(1.05, 7, 5), c: PAL.leafLight, p: [0.8, 3.9, 0.3] },
  { g: ball(0.95, 7, 5), c: PAL.leafLight, p: [-0.9, 3.7, -0.3] },
];
const ROCK: Piece[] = [
  { g: new THREE.IcosahedronGeometry(1.1, 0), c: PAL.rock, p: [0, 0.25, 0], s: [1, 0.8, 0.9] },
  { g: new THREE.IcosahedronGeometry(0.6, 0), c: 0xcac1bc, p: [0.9, 0, 0.4], s: [1, 0.8, 1] },
];

function place(list: Deco[], pieces: Piece[], out: THREE.Group) {
  // nach z in Blöcke teilen, damit das Sichtfeld-Culling greift
  const block = 80, map = new Map<number, Deco[]>();
  for (const d of list) { const k = Math.floor(d.z / block); (map.get(k) ?? map.set(k, []).get(k)!).push(d); }
  const o = new THREE.Object3D();
  for (const l of map.values()) {
    const { group, mesh } = cartoonInstances(pieces, l.length);
    l.forEach((d, i) => {
      o.position.set(d.x, d.y, d.z); o.rotation.y = d.yaw; o.scale.set(d.size, d.size * (0.9 + (i % 5) * 0.07), d.size); o.updateMatrix();
      mesh.setMatrixAt(i, o.matrix);
    });
    for (const c of group.children) (c as THREE.InstancedMesh).computeBoundingSphere();
    const bs = mesh.boundingSphere!;
    group.userData.near = 300; group.userData.c = bs.center.clone(); group.userData.r = bs.radius;
    out.add(group);
  }
}

function tufts(track: Track) {
  const r = rng(33), blade = new THREE.ConeGeometry(0.07, 0.42, 4);
  const tuft: Piece[] = [-0.35, 0, 0.35].map((a, i) => ({ g: blade, c: i === 1 ? 0x6cc040 : 0x59ab3c, p: [a * 0.3, 0.17, 0], r: [0, 0, -a], flat: true }));
  const flower = (c: number): Piece[] => [
    { g: cyl(0.025, 0.025, 0.36, 4), c: 0x59ab3c, p: [0, 0.18, 0], flat: true },
    { g: ball(0.12, 7, 5), c, p: [0, 0.4, 0], s: [1, 0.5, 1], flat: true },
    { g: ball(0.055, 5, 4), c: PAL.yellow, p: [0, 0.45, 0], flat: true },
  ];
  const g = new THREE.Group(), o = new THREE.Object3D();
  const kinds: [Piece[], number][] = [[tuft, 9], [flower(0xffffff), 2], [flower(PAL.orange), 1.6]];
  for (const [pieces, per] of kinds) for (let s0 = 0; s0 < track.length; s0 += 100) {
    const n = Math.round(per * 14);
    const { group, mesh } = cartoonInstances(pieces, n, { shadow: false, outline: false });
    for (let i = 0; i < n; i++) {
      const s = s0 + r() * 100, hw = track.at(s).hw, p = track.pos(s, (r() < 0.5 ? -1 : 1) * (hw + 0.6 + r() * r() * 14));
      if (track.cutEdge[track.cell(p.x, p.z)] < 1) p.y -= 5; // nicht auf dem Pfad
      o.position.set(p.x, p.y, p.z); o.rotation.y = r() * 6; o.scale.setScalar(0.8 + r() * 0.9); o.updateMatrix();
      mesh.setMatrixAt(i, o.matrix);
    }
    mesh.computeBoundingSphere();
    // Gräser nur in der Nähe zeichnen
    group.userData.near = 130; group.userData.c = mesh.boundingSphere!.center.clone(); group.userData.r = mesh.boundingSphere!.radius;
    g.add(group);
  }
  return g;
}

function arch(track: Track, s: number, text: string, bg: string) {
  const p = track.at(s), g = new THREE.Group(), x = p.hw + 1.1;
  const pieces: Piece[] = [];
  for (const d of [-1, 1]) {
    const gy = track.pos(s, d * x).y - p.y;
    for (let i = 0; i < 8; i++) pieces.push({ g: cyl(0.25, 0.25, 0.8, 12), c: i % 2 ? PAL.white : PAL.orange, p: [d * x, gy + 0.3 + i * 0.8, 0], flat: true });
    pieces.push({ g: cyl(0.26, 0.26, 6.4, 12), c: PAL.orange, p: [d * x, gy + 3.1, 0], s: [0.9, 1, 0.9] });
    pieces.push({ g: ball(0.42), c: PAL.yellow, p: [d * x, gy + 6.6, 0] });
  }
  pieces.push({ g: box(x * 2, 1.5, 0.18), c: PAL.cream, p: [0, 5.35, 0] });
  g.add(cartoon(pieces));
  const tex = textTexture(text, { w: 1024, h: 128, bg, size: 104, fg: '#fff', stroke: '#2b1d1a' });
  const face = new THREE.Mesh(new THREE.PlaneGeometry(x * 2 - 0.3, 1.25), new THREE.MeshBasicMaterial({ map: tex }));
  face.position.set(0, 5.35, -0.1); face.rotation.y = Math.PI;
  g.add(face);
  g.position.set(p.x, p.y, p.z); g.rotation.y = p.heading;
  return g;
}

/** Rote Bilderbuch-Scheune. */
function barn(track: Track, s: number, u: number, yaw: number) {
  const p = track.pos(s, u);
  const P: Piece[] = [
    { g: box(8.4, 12, 10.8), c: 0xd8472f, p: [0, -1, 0] },
    { g: box(8.8, 0.5, 11.2), c: PAL.cream, p: [0, 4.9, 0] },
  ];
  for (const d of [-1, 1]) P.push({ g: box(5.6, 0.35, 12), c: 0x7a4a3a, p: [d * 2.3, 6.5, 0], r: [0, 0, -d * 0.68] });
  for (const z of [-5.45, 5.45]) {
    P.push({ g: new THREE.CylinderGeometry(4.75, 4.75, 0.1, 3), c: 0xd8472f, p: [0, 5.7, z * 0.99], r: [Math.PI / 2, 0, 0], s: [1, 1, 0.72] });
    P.push({ g: box(3.4, 3.8, 0.12), c: PAL.cream, p: [0, 1.4, z], flat: true }, { g: box(3, 3.4, 0.16), c: 0xb33a26, p: [0, 1.4, z], flat: true });
    for (const r of [0.85, -0.85]) P.push({ g: box(0.25, 4.4, 0.2), c: PAL.cream, p: [0, 1.4, z], r: [0, 0, r], flat: true });
  }
  for (const x of [-4.25, 4.25]) for (const z of [-3, 0, 3]) P.push({ g: box(0.14, 1.2, 1.2), c: PAL.cream, p: [x, 2.8, z], flat: true }, { g: box(0.18, 0.85, 0.85), c: 0x6fc0ee, p: [x, 2.8, z], flat: true });
  const g = new THREE.Group();
  g.add(cartoon(P));
  g.position.set(p.x, p.y, p.z); g.rotation.y = p.heading + yaw;
  return g;
}

/** Selbstgemaltes Schild am Abzweig einer Abkürzung. */
function cutSign(track: Track, c: Track['cuts'][number]) {
  const side = Math.sign(c.def.u0 || 1), q = track.at(c.def.from);
  const p = track.pos(c.def.from + 12, side * (q.hw - 0.2) + side * 0.6);
  const g = new THREE.Group();
  g.add(cartoon([
    { g: cyl(0.07, 0.08, 2.4, 6), c: PAL.woodDark, p: [0, 0.9, 0] },
    { g: box(2.3, 0.72, 0.1), c: PAL.woodLight, p: [0, 2, 0], r: [0, 0, 0.06] },
  ]));
  const face = new THREE.Mesh(new THREE.PlaneGeometry(2.15, 0.6), new THREE.MeshBasicMaterial({ map: textTexture(side > 0 ? '← Abkürzung?' : 'Abkürzung? →', { w: 512, h: 144, size: 76, bg: '#f0b96f', fg: '#2b1d1a' }) }));
  face.position.set(0, 2, -0.06); face.rotation.set(0, Math.PI, -0.06);
  g.add(face);
  g.position.set(p.x, p.y, p.z); g.rotation.y = q.heading; g.scale.setScalar(1.45);
  return g;
}

/** Wimpelketten quer über die Strecke. */
function bunting(track: Track, s: number) {
  const a = track.at(s), x = a.hw + 2.5, g = new THREE.Group();
  const pieces: Piece[] = [];
  const tri = new THREE.ConeGeometry(0.34, 0.62, 3);
  const cols = [PAL.orange, PAL.white, PAL.blue, PAL.yellow, PAL.red, PAL.teal];
  for (const d of [-1, 1]) {
    const gy = track.pos(s, d * x).y - a.y;
    pieces.push({ g: cyl(0.09, 0.12, 6.4, 7), c: PAL.woodDark, p: [d * x, gy + 3, 0] });
  }
  const yL = track.pos(s, x).y - a.y + 6, yR = track.pos(s, -x).y - a.y + 6;
  for (let i = 0; i <= 15; i++) {
    const t = i / 15, sag = Math.sin(t * Math.PI) * 1.1;
    pieces.push({ g: tri, c: cols[i % 6], p: [x - t * 2 * x, yL + (yR - yL) * t - sag - 0.3, 0], r: [Math.PI, 0, 0], s: [1, 1, 0.15] });
  }
  g.add(cartoon(pieces, false));
  g.position.set(a.x, a.y, a.z); g.rotation.y = a.heading;
  return g;
}

// ---------------------------------------------------------------- Himmel
export function buildSky() {
  const g = new THREE.Group();
  const dome = new THREE.Mesh(new THREE.SphereGeometry(850, 24, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `varying vec3 vP;
      vec3 hex(float r,float g,float b){return pow(vec3(r,g,b)/255.0,vec3(2.2));}
      void main(){
        float y = vP.y;
        vec3 c = mix(hex(191.,230.,245.), hex(120.,205.,245.), smoothstep(0.02,0.25,y));
        c = mix(c, hex(52.,160.,235.), smoothstep(0.2,0.75,y));
        // Rasterpunkte wie im gedruckten Comic
        vec2 q = vec2(atan(vP.x, vP.z) * 38.0, y * 46.0);
        q.x += 0.5 * mod(floor(q.y), 2.0);
        float r = 0.36 * smoothstep(0.6, 0.08, y) * step(0.0, y);
        float dd = length(fract(q) - 0.5);
        c = mix(c, vec3(1.0), 0.28 * (1.0 - smoothstep(r - 0.05, r + 0.05, dd)));
        gl_FragColor = vec4(c,1.0);
        #include <colorspace_fragment>
      }`,
  }));
  dome.renderOrder = -10;
  g.add(dome);

  // Bergketten als flache Kulissen mit Tuschelinie
  const layers = [
    { r: 800, y: 60, a: 130, f: 7, c: 0xa5d3ea, snow: true, seed: 3 },
    { r: 720, y: 5, a: 90, f: 11, c: 0x8cc9c8, snow: false, seed: 8 },
    { r: 640, y: -45, a: 60, f: 17, c: 0x93d28f, snow: false, seed: 21 },
  ];
  layers.forEach((l, li) => {
    const n = 220, pos: number[] = [], line: number[] = [], snow: number[] = [];
    const pt = (i: number) => {
      const a = (i / n) * Math.PI * 2, t = (i / n) * l.f * 6;
      const w = l.f * 6, m = i / n;
      const nn = (k: number) => noise2(t * k, l.seed) * (1 - m) + noise2((t - w) * k, l.seed) * m;
      const spike = 1 - Math.abs(nn(0.5));
      const y = l.y + l.a * (spike * 0.9 + nn(1.7) * 0.22 - 0.2);
      return [Math.sin(a) * l.r, y, Math.cos(a) * l.r];
    };
    for (let i = 0; i < n; i++) {
      const A = pt(i), B = pt(i + 1), low = -700;
      const quad = (o: number[], y0a: number, y0b: number, y1a: number, y1b: number, k = 1) => o.push(
        A[0] * k, y0a, A[2] * k, B[0] * k, y0b, B[2] * k, B[0] * k, y1b, B[2] * k,
        A[0] * k, y0a, A[2] * k, B[0] * k, y1b, B[2] * k, A[0] * k, y1a, A[2] * k);
      quad(pos, low, low, A[1], B[1]);
      quad(line, A[1] - 1, B[1] - 1, A[1] + 3.5, B[1] + 3.5, 1.001);
      if (l.snow) {
        const cap = (y: number, q: number) => Math.min(y, l.y + l.a * 0.42 + (q % 2 ? 10 : -10));
        quad(snow, cap(A[1], i), cap(B[1], i + 1), A[1], B[1], 0.999);
      }
    }
    const add = (p: number[], c: number, order: number) => {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
      const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide, fog: false, depthWrite: false }));
      m.renderOrder = order; m.frustumCulled = false;
      g.add(m);
    };
    const o = -9 + li * 3;
    add(line, 0x4d7f97, o); add(pos, l.c, o + 1);
    if (l.snow) add(snow, 0xffffff, o + 2);
  });

  // Wolken + Sonne
  const cm = new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false });
  const cb = new THREE.MeshBasicMaterial({ color: 0x4d7f97, fog: false, side: THREE.BackSide });
  const cg = new THREE.SphereGeometry(1, 12, 8), r = rng(4);
  const N = 9 * 5, white = new THREE.InstancedMesh(cg, cm, N), ink = new THREE.InstancedMesh(cg, cb, N), o = new THREE.Object3D();
  let k = 0;
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * 6.28 + r() * 0.4, R = 560, y = 150 + r() * 120, sz = 20 + r() * 14;
    for (let b = 0; b < 5; b++) {
      const off = (b - 2) * sz * 0.85, rad = sz * (1 - Math.abs(b - 2) * 0.24) * (0.9 + r() * 0.2);
      o.position.set(Math.sin(a) * R + Math.cos(a) * off, y + rad * 0.35, Math.cos(a) * R - Math.sin(a) * off);
      o.scale.set(rad, rad * 0.75, rad); o.updateMatrix(); white.setMatrixAt(k, o.matrix);
      o.scale.set(rad + 2, rad * 0.75 + 2, rad + 2); o.updateMatrix(); ink.setMatrixAt(k++, o.matrix);
    }
  }
  white.frustumCulled = ink.frustumCulled = false;
  g.add(white, ink);
  return g;
}

/** Entfernte Blöcke ausblenden (im Dunst ohnehin kaum zu sehen). */
export function cullFar(root: THREE.Object3D, eye: THREE.Vector3) {
  root.traverse((o) => { if (o.userData.near) o.visible = eye.distanceTo(o.userData.c) - o.userData.r < o.userData.near; });
}

export function buildScenery(track: Track) {
  const g = new THREE.Group();
  g.add(buildTerrain(track));
  place(track.pines, PINE, g);
  place(track.trees, TREE, g);
  place(track.rocks, ROCK, g);
  g.add(tufts(track));
  g.add(arch(track, track.def.startS + 1.6, 'START', '#2f8fe0'));
  g.add(arch(track, track.def.finishS, 'ZIEL', '#ff7a1a'));
  for (const s of [48, 236, 410, 880]) if (!track.cuts.some((c) => Math.abs(c.def.from - s) < 25)) g.add(bunting(track, s));
  for (const b of track.def.barns ?? []) g.add(barn(track, b.s, b.u, b.yaw));
  for (const c of track.cuts) g.add(cutSign(track, c));
  return g;
}

// ---------------------------------------------------------------- bewegliche Requisiten
const BALE: Piece[] = [
  { g: box(2.0, 0.96, 1.1), c: PAL.straw },
  { g: box(0.1, 1.0, 1.14), c: PAL.red, p: [-0.5, 0, 0], flat: true },
  { g: box(0.1, 1.0, 1.14), c: PAL.red, p: [0.5, 0, 0], flat: true },
  { g: box(1.7, 0.06, 1.14), c: PAL.strawDark, p: [0, 0.18, 0], flat: true },
  { g: box(1.4, 0.06, 1.14), c: PAL.strawDark, p: [0.1, -0.15, 0], flat: true },
];
const ROUND: Piece[] = [
  { g: cyl(0.85, 0.85, 1.3, 18), c: PAL.straw },
  { g: cyl(0.62, 0.62, 1.32, 16), c: PAL.strawDark, flat: true },
  { g: cyl(0.48, 0.48, 1.34, 16), c: PAL.straw, flat: true },
  { g: cyl(0.2, 0.2, 1.36, 12), c: PAL.strawDark, flat: true },
  { g: cyl(0.87, 0.87, 0.08, 18, true), c: PAL.red, p: [0, 0.35, 0], flat: true },
  { g: cyl(0.87, 0.87, 0.08, 18, true), c: PAL.red, p: [0, -0.35, 0], flat: true },
];
const CONE: Piece[] = [
  { g: new THREE.ConeGeometry(0.26, 0.76, 12), c: PAL.orange },
  { g: cyl(0.115, 0.18, 0.18, 12), c: PAL.white, p: [0, 0.02, 0], s: 1.03, flat: true },
  { g: box(0.56, 0.07, 0.56), c: PAL.orangeDark, p: [0, -0.36, 0] },
];
/** dir = Pfeilrichtung in Schild-lokal x */
function signPieces(dir: number): Piece[] {
  const out: Piece[] = [
    { g: box(1.5, 0.95, 0.09), c: PAL.cream, p: [0, 0.25, 0] },
    { g: cyl(0.06, 0.06, 1.0, 6), c: PAL.woodDark, p: [-0.45, -0.5, 0] },
    { g: cyl(0.06, 0.06, 1.0, 6), c: PAL.woodDark, p: [0.45, -0.5, 0] },
  ];
  for (const x of [-0.35, 0.2]) for (const d of [-1, 1])
    out.push({ g: box(0.44, 0.17, 0.02), c: PAL.orangeDark, p: [x * dir, 0.25 + d * 0.13, 0.055], r: [0, 0, -d * dir * 0.75], flat: true });
  return out;
}

export class PropView {
  readonly group = new THREE.Group();
  private sets: { mesh: THREE.InstancedMesh; items: PhysicsWorld['props'] }[] = [];
  private m = new THREE.Matrix4();
  private p = new THREE.Vector3();
  private q = new THREE.Quaternion();
  private s = new THREE.Vector3(1, 1, 1);

  constructor(pw: PhysicsWorld) {
    const all = () => true;
    const kinds: [PropKind, Piece[], (u: number) => boolean][] = [
      ['bale', BALE, all], ['roundBale', ROUND, all], ['cone', CONE, all],
      ['sign', signPieces(1), (u) => u > 0], ['sign', signPieces(-1), (u) => u < 0],
    ];
    for (const [kind, pieces, pick] of kinds) {
      const items = pw.props.filter((x) => x.def.kind === kind && pick(x.def.u));
      if (!items.length) continue;
      const { group, mesh } = cartoonInstances(pieces, items.length, { dynamic: true });
      this.group.add(group);
      this.sets.push({ mesh, items });
    }
    for (const r of pw.props) if (r.def.kind === 'ramp') this.group.add(this.ramp(r));
    this.update(true);
  }

  private ramp(b: PhysicsWorld['props'][number]) {
    const { w = 5, l = 6, h = 1.3 } = b.def, t = b.body.translation(), q = b.body.rotation();
    const g = new THREE.Group();
    g.position.set(t.x, t.y, t.z); g.quaternion.set(q.x, q.y, q.z, q.w);
    // Steigung aus dem Kollisionskörper übernehmen
    const v = b.body.collider(0).vertices()!;
    let y0 = -Infinity, y1 = -Infinity;
    for (let i = 0; i < v.length; i += 3) { if (v[i + 2] < 0) y0 = Math.max(y0, v[i + 1]); else y1 = Math.max(y1, v[i + 1]); }
    const ang = Math.atan2(y1 - y0, l), len = Math.hypot(l, y1 - y0), n = Math.round(l / 0.55);
    const pcs: Piece[] = [];
    for (let i = 0; i < n; i++) {
      const f = (i + 0.5) / n;
      pcs.push({ g: box(w + (i % 3) * 0.12, 0.1, (len / n) * 0.9), c: [PAL.wood, PAL.woodLight, PAL.wood, PAL.woodDark][i % 4], p: [((i % 2) - 0.5) * 0.08, y0 + (y1 - y0) * f - 0.05, -l / 2 + l * f], r: [-ang, 0, 0], flat: true });
    }
    // dunkle Unterlage = Fugen, plus Umriss für die ganze Schanze
    pcs.push({ g: box(w + 0.02, 0.1, len), c: PAL.woodDark, p: [0, (y0 + y1) / 2 - 0.085, 0], r: [-ang, 0, 0] });
    for (const x of [-w * 0.42, 0, w * 0.42]) pcs.push({ g: box(0.18, h + 0.9, 0.18), c: PAL.woodDark, p: [x, y1 - h / 2 - 0.55, l / 2 - 0.25] });
    // Pfeile auf der Rampe
    for (const f of [0.35, 0.62]) for (const d of [-1, 1])
      pcs.push({ g: box(1.3, 0.03, 0.3), c: PAL.orange, p: [d * 0.42, y0 + (y1 - y0) * f + 0.03, -l / 2 + l * f], r: [-ang, d * 0.7, 0], flat: true });
    g.add(cartoon(pcs));
    return g;
  }

  update(force = false) {
    for (const { mesh, items } of this.sets) {
      let dirty = false;
      items.forEach((b, i) => {
        if (!force && (b.body.isFixed() || b.body.isSleeping())) return;
        const t = b.body.translation(), q = b.body.rotation();
        this.q.set(q.x, q.y, q.z, q.w);
        this.m.compose(this.p.set(t.x, t.y, t.z), this.q, this.s);
        mesh.setMatrixAt(i, this.m);
        dirty = true;
      });
      if (dirty) mesh.instanceMatrix.needsUpdate = true;
    }
  }
}
