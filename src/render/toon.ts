import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

export const INK = 0x2b1d1a;
export const FOG = new THREE.Color(0xbfe6f5);

export const PAL = {
  orange: 0xff8a1f, orangeDark: 0xe8640c, cream: 0xfff1d6, wood: 0xd9974f, woodDark: 0xb0703a, woodLight: 0xf0b96f,
  red: 0xe8412f, blue: 0x2f8fe0, teal: 0x25b8a5, yellow: 0xffd23c, white: 0xffffff, metal: 0xb9c6cf, dark: 0x40312e,
  skin: 0xffc698, straw: 0xf6cf52, strawDark: 0xd9a52f, pine: 0x3f9d5a, pineLight: 0x5bbb62, leaf: 0x7ccc3e, leafLight: 0x9fe04f,
  rock: 0xb4aaa6, trunk: 0x8a5a3a,
};

/** Harte Lichtstufen statt weicher Verläufe. */
function makeRamp() {
  const v = [96, 96, 96, 96, 150, 232, 255, 255];
  const t = new THREE.DataTexture(new Uint8Array(v), v.length, 1, THREE.RedFormat);
  t.minFilter = t.magFilter = THREE.NearestFilter;
  t.needsUpdate = true;
  return t;
}
export const ramp = makeRamp();

export const toonVC = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: ramp });

/** Schwarze Außenlinie: Rückseiten der leicht aufgeblasenen Form. */
export function makeOutlineMaterial(px = 1) {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    uniforms: { ink: { value: new THREE.Color(INK) }, fogC: { value: FOG }, w: { value: px } },
    vertexShader: /* glsl */ `
      uniform float w; varying float vD;
      void main() {
        vec4 p = vec4(position, 1.0); vec3 n = normal;
        #ifdef USE_INSTANCING
          p = instanceMatrix * p; n = mat3(instanceMatrix) * n;
        #endif
        vec4 mv = modelViewMatrix * p;
        n = normalize(normalMatrix * n);
        vD = -mv.z;
        mv.xyz += n * w * (0.012 + 0.0024 * min(vD, 55.0));
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 ink; uniform vec3 fogC; varying float vD;
      void main() {
        gl_FragColor = vec4(mix(ink, fogC, smoothstep(90.0, 420.0, vD)), 1.0);
        #include <colorspace_fragment>
      }`,
  });
}
export const outlineMat = makeOutlineMaterial(1);

export interface Piece {
  g: THREE.BufferGeometry;
  c: number;
  p?: [number, number, number];
  r?: [number, number, number];
  s?: [number, number, number] | number;
  /** ohne Außenlinie */
  flat?: boolean;
}

const _m = new THREE.Matrix4(), _e = new THREE.Euler(), _q = new THREE.Quaternion();
const _p = new THREE.Vector3(), _s = new THREE.Vector3();

/** Verschmilzt Einzelteile zu einem Farb-Mesh und einer passenden Außenlinie. */
export function bake(pieces: Piece[]) {
  const solids: THREE.BufferGeometry[] = [], lines: THREE.BufferGeometry[] = [];
  for (const it of pieces) {
    const g = (it.g.index ? it.g.toNonIndexed() : it.g.clone());
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
    const sc = it.s ?? 1;
    _m.compose(
      _p.set(...(it.p ?? [0, 0, 0])),
      _q.setFromEuler(_e.set(...(it.r ?? [0, 0, 0]))),
      typeof sc === 'number' ? _s.setScalar(sc) : _s.set(...sc),
    );
    g.applyMatrix4(_m);
    const n = g.attributes.position.count, col = new THREE.Color(it.c), arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) col.toArray(arr, i * 3);
    if (!it.flat) {
      let l = g.clone();
      l.deleteAttribute('normal');
      l = mergeVertices(l, 1e-3);
      l.computeVertexNormals();
      lines.push(l);
    }
    g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    solids.push(g);
  }
  return { solid: mergeGeometries(solids)!, line: lines.length ? mergeGeometries(lines)! : null };
}

/** Fertiges Comic-Objekt (Mesh + Linie). */
export function cartoon(pieces: Piece[], shadow = true) {
  const { solid, line } = bake(pieces);
  const m = new THREE.Mesh(solid, toonVC);
  m.castShadow = shadow;
  m.receiveShadow = false;
  if (line) m.add(new THREE.Mesh(line, outlineMat));
  return m;
}

export function cartoonInstances(pieces: Piece[], count: number, opts: { shadow?: boolean; outline?: boolean; dynamic?: boolean } = {}) {
  const { solid, line } = bake(pieces);
  const g = new THREE.Group();
  const m = new THREE.InstancedMesh(solid, toonVC, count);
  m.castShadow = opts.shadow ?? true;
  if (opts.dynamic) { m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.frustumCulled = false; }
  g.add(m);
  if (line && opts.outline !== false) {
    const o = new THREE.InstancedMesh(line, outlineMat, count);
    o.instanceMatrix = m.instanceMatrix;
    o.frustumCulled = m.frustumCulled;
    g.add(o);
  }
  return { group: g, mesh: m };
}

export const box = (x: number, y: number, z: number) => new THREE.BoxGeometry(x, y, z);
export const cyl = (a: number, b: number, h: number, n = 14, open = false) => new THREE.CylinderGeometry(a, b, h, n, 1, open);
export const ball = (r: number, a = 14, b = 10) => new THREE.SphereGeometry(r, a, b);

/** Comic-Schrift als Textur. */
export function textTexture(text: string, o: { w?: number; h?: number; bg?: string; fg?: string; stroke?: string; size?: number; burst?: string } = {}) {
  const c = document.createElement('canvas');
  c.width = o.w ?? 512; c.height = o.h ?? 256;
  const x = c.getContext('2d')!;
  if (o.bg) { x.fillStyle = o.bg; x.fillRect(0, 0, c.width, c.height); }
  x.translate(c.width / 2, c.height / 2);
  if (o.burst) {
    x.beginPath();
    for (let i = 0; i < 28; i++) {
      const a = (i / 28) * Math.PI * 2, r = i % 2 ? 0.66 : 0.97 - (i % 3) * 0.06;
      x.lineTo(Math.cos(a) * r * c.width * 0.48, Math.sin(a) * r * c.height * 0.48);
    }
    x.closePath(); x.fillStyle = o.burst; x.fill(); x.lineWidth = 12; x.strokeStyle = '#2b1d1a'; x.lineJoin = 'round'; x.stroke();
  }
  x.font = `${o.size ?? 120}px "Lilita One", "Arial Black", sans-serif`;
  x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineJoin = 'round';
  if (o.stroke) { x.lineWidth = 22; x.strokeStyle = o.stroke; x.strokeText(text, 0, 6); }
  x.fillStyle = o.fg ?? '#fff'; x.fillText(text, 0, 6);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
