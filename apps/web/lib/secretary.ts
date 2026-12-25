import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";

// Leyla, the secretary of the voice room: a small office and a person in it, all of it made here from simple shapes
// (no model to download, nothing to license). Units: her head is about 1 in radius and sits at the origin.

export type Mood = "idle" | "listening" | "thinking" | "speaking";
/** What her mouth does now: `open` 0..1, `wide` -1 (o, u) .. 1 (e, i). */
export type Mouth = () => { open: number; wide: number };
export type Secretary = { mood(m: Mood): void; dark(on: boolean): void; dispose(): void };

const SKIN = "#f3c3a4", HAIR = "#3b2420", LILAC = "#6f51d8";

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const ease = (t: number) => 1 - Math.pow(1 - clamp(t), 3);

// ── the head: a sphere drawn in towards the chin. `front` finds the skin under a point of the face
const taper = (uy: number) => { const t = Math.max(0, -uy); return { x: 0.92 * (1 - 0.34 * t * t), z: 0.95 * (1 - 0.1 * t * t) }; };
function shape(v: THREE.Vector3) {
  const k = taper(v.y);
  v.x *= k.x;
  v.z *= k.z * (v.z > 0 ? 0.95 : 1.02);
  v.y *= 1.1;
  return v;
}
function front(x: number, y: number) {
  const uy = y / 1.1, k = taper(uy), ux = x / k.x;
  return Math.sqrt(Math.max(0, 1 - ux * ux - uy * uy)) * k.z * 0.95;
}
function shaped(geo: THREE.BufferGeometry, grow = 1) {
  const p = geo.attributes.position as THREE.BufferAttribute, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) { shape(v.fromBufferAttribute(p, i)).multiplyScalar(grow); p.setXYZ(i, v.x, v.y, v.z); }
  geo.computeVertexNormals();
  return geo;
}

function paint(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void) {
  const el = document.createElement("canvas");
  el.width = w; el.height = h;
  draw(el.getContext("2d")!);
  const t = new THREE.CanvasTexture(el);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
const spot = (c: CanvasRenderingContext2D, x: number, y: number, r: number, color: string, squash = 1) => {
  c.save(); c.translate(x, y); c.scale(1, squash);
  const g = c.createRadialGradient(0, 0, 0, 0, 0, r);
  g.addColorStop(0, color); g.addColorStop(1, color.replace(/[\d.]+\)$/, "0)"));
  c.fillStyle = g; c.fillRect(-r, -r, 2 * r, 2 * r); c.restore();
};

/** A lock of hair: a flattened tube that is thin at both ends. */
function lock(points: number[][], r: number, flat = 0.5, root = 0.55) {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...(p as [number, number, number]))));
  const N = 40, M = 12, pos: number[] = [], idx: number[] = [], out = new THREE.Vector3(), side = new THREE.Vector3(), p = new THREE.Vector3(), t = new THREE.Vector3();
  for (let i = 0; i <= N; i++) {
    const u = i / N;
    curve.getPointAt(u, p); curve.getTangentAt(u, t);
    out.copy(p).addScaledVector(t, -p.dot(t)).normalize();
    side.crossVectors(t, out).normalize();
    const w = r * (u < 0.35 ? lerp(root, 1, Math.sin((u / 0.35) * Math.PI / 2)) : Math.pow(Math.cos(((u - 0.35) / 0.65) * Math.PI / 2), 0.7) + 0.02);
    for (let j = 0; j < M; j++) {
      const a = (j / M) * Math.PI * 2, x = Math.cos(a) * w, y = Math.sin(a) * w * flat;
      pos.push(p.x + side.x * x + out.x * y, p.y + side.y * x + out.y * y, p.z + side.z * x + out.z * y);
      if (i < N) { const a0 = i * M + j, a1 = i * M + ((j + 1) % M); idx.push(a0, a1, a0 + M, a1, a1 + M, a0 + M); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

export function createSecretary(canvas: HTMLCanvasElement, mouth: Mouth, opts: { dark?: boolean; still?: boolean } = {}): Secretary {
  const gl = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "low-power" });
  gl.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  gl.shadowMap.enabled = true;
  gl.shadowMap.type = THREE.PCFShadowMap;
  gl.toneMapping = THREE.NeutralToneMapping;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(27, 1, 0.5, 60);
  const pm = new THREE.PMREMGenerator(gl), env = pm.fromScene(new RoomEnvironment(), 0.05);
  pm.dispose();
  scene.environment = env.texture;

  const mat = (color: string, roughness = 0.6, extra: THREE.MeshPhysicalMaterialParameters = {}) => new THREE.MeshPhysicalMaterial({ color, roughness, ...extra });
  const add = (to: THREE.Object3D, geo: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0, cast = true) => {
    const o = new THREE.Mesh(geo, m);
    o.position.set(x, y, z);
    o.castShadow = cast; o.receiveShadow = true;
    to.add(o);
    return o;
  };

  // ── light
  const sky = new THREE.HemisphereLight("#fff6ec", "#c9b8ff", 0.9);
  const key = new THREE.DirectionalLight("#fff1df", 2.5);
  key.position.set(-4.5, 5, 7);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  Object.assign(key.shadow.camera, { left: -5, right: 5, top: 5, bottom: -6, near: 1, far: 24 });
  key.shadow.bias = -0.0006; key.shadow.normalBias = 0.03; key.shadow.radius = 6;
  const rim = new THREE.DirectionalLight("#b9a2ff", 2.2);
  rim.position.set(5, 3, -4);
  scene.add(sky, key, rim);

  // ── the room
  const wall = mat("#e6dcff", 0.95), floorish = mat("#caa98a", 0.6), white = mat("#fffaf2", 0.7), pane = new THREE.MeshBasicMaterial({ color: "#fff" });
  const room = new THREE.Group();
  scene.add(room);
  add(room, new THREE.PlaneGeometry(40, 30), wall, 0, 0, -6, false);
  const window_ = new THREE.Group();
  window_.position.set(-2.55, 1.9, -5.9);
  room.add(window_);
  const view = paint(256, 320, (c) => {
    const g = c.createLinearGradient(0, 0, 0, 320);
    g.addColorStop(0, "#a9d3ff"); g.addColorStop(0.6, "#ffe9d2"); g.addColorStop(1, "#ffd3bb");
    c.fillStyle = g; c.fillRect(0, 0, 256, 320);
    c.fillStyle = "rgba(142,124,205,.45)";
    [[0, 70, 90], [46, 34, 130], [84, 52, 76], [140, 40, 150], [184, 80, 100]].forEach(([x, w, h]) => c.fillRect(x, 320 - h, w, h));
    c.fillStyle = "rgba(118,96,190,.5)";
    [[20, 40, 60], [110, 50, 70], [170, 34, 52], [214, 44, 84]].forEach(([x, w, h]) => c.fillRect(x, 320 - h, w, h));
  });
  pane.map = view;
  add(window_, new THREE.PlaneGeometry(3.1, 3.9), pane, 0, 0, 0.02, false);
  for (const [w, h, x, y] of [[3.4, 0.16, 0, 2], [3.7, 0.22, 0, -2.05], [0.16, 4.1, -1.6, 0], [0.16, 4.1, 1.6, 0], [0.09, 3.9, 0, 0], [3.1, 0.09, 0, 0.35]]) add(window_, new THREE.BoxGeometry(w, h, 0.18), white, x, y, 0.08);
  const shelf = new THREE.Group();
  shelf.position.set(2.9, 1.0, -5.6);
  room.add(shelf);
  for (const y of [0, 1.55]) add(shelf, new THREE.BoxGeometry(2.8, 0.1, 0.6), floorish, 0, y, 0);
  const books = ["#7a57e4", "#f0a37c", "#8fd0b0", "#f6d76b", "#e0668f", "#7fb2f0", "#cbbcff"];
  let bx = -1.2;
  books.forEach((c, i) => { const w = 0.13 + (i % 3) * 0.05, h = 0.75 + ((i * 37) % 5) * 0.09; const b = add(shelf, new THREE.BoxGeometry(w, h, 0.42), mat(c, 0.7), bx + w / 2, 0.05 + h / 2, 0); if (i === 6) b.rotation.z = -0.16; bx += w + 0.025; });
  add(shelf, new THREE.SphereGeometry(0.26, 32, 24), mat("#f6d76b", 0.4), 0.85, 0.31, 0.05);
  add(shelf, new THREE.CylinderGeometry(0.24, 0.18, 0.4, 32), mat("#fffaf2", 0.5), -0.6, 1.8, 0);
  const leaf = mat("#5fae83", 0.6, { side: THREE.DoubleSide });
  for (let i = 0; i < 9; i++) { const l = add(shelf, new THREE.SphereGeometry(0.3, 16, 12), leaf, -0.6 + Math.cos(i * 2.4) * 0.28, 2.2 + (i % 3) * 0.13, Math.sin(i * 2.4) * 0.2); l.scale.set(0.34, 1, 0.14); l.rotation.set(Math.sin(i * 2.4) * 0.7, i * 2.4, -Math.cos(i * 2.4) * 0.9); }

  // ── Leyla
  const skin = mat("#ffffff", 0.52, { sheen: 0.6, sheenColor: new THREE.Color("#ff9f86"), sheenRoughness: 0.5, envMapIntensity: 0.7 });
  const plain = mat(SKIN, 0.52, { sheen: 0.6, sheenColor: new THREE.Color("#ff9f86"), sheenRoughness: 0.5, envMapIntensity: 0.7 });
  skin.map = paint(1024, 512, (c) => {   // the front of the sphere is at a quarter of the width
    c.fillStyle = SKIN; c.fillRect(0, 0, 1024, 512);
    for (const d of [-1, 1]) { spot(c, 256 + d * 82, 302, 62, "rgba(238,112,104,.42)", 0.72); spot(c, 256 + d * 60, 236, 52, "rgba(214,128,110,.2)", 0.7); }
    spot(c, 256, 292, 30, "rgba(232,120,100,.24)");
  });
  const hairMat = mat("#ffffff", 0.36, { side: THREE.DoubleSide, sheen: 0.35, sheenColor: new THREE.Color("#9a5c40"), sheenRoughness: 0.4, envMapIntensity: 0.7 });
  const hairLock = mat(HAIR, 0.36, { sheen: 0.35, sheenColor: new THREE.Color("#9a5c40"), sheenRoughness: 0.4, envMapIntensity: 0.7 });
  const gold = mat("#e7b75f", 0.25, { metalness: 0.9 }), blazer = mat("#ffffff", 0.8, { sheen: 0.7, sheenColor: new THREE.Color("#b7a4ff"), envMapIntensity: 0.5 });

  const person = new THREE.Group(), head = new THREE.Group();
  scene.add(person);
  head.position.y = 0;
  const neck = new THREE.Group();   // the head turns about the top of the neck
  neck.position.y = -0.95;
  head.position.y = 0.95;
  neck.add(head);
  person.add(neck);

  add(head, shaped(new THREE.SphereGeometry(1, 96, 72)), skin);
  for (const d of [-1, 1]) {
    const ear = add(head, new THREE.SphereGeometry(0.16, 24, 20), plain, d * 0.9, -0.06, -0.02);
    ear.scale.set(0.42, 1.12, 0.72);
    add(head, new THREE.SphereGeometry(0.042, 20, 16), gold, d * 0.95, -0.28, 0.02);
  }
  const nose = add(head, new THREE.SphereGeometry(0.1, 32, 24), mat("#f0b797", 0.5, { envMapIntensity: 0.7 }), 0, -0.2, front(0, -0.2) + 0.005, false);
  nose.scale.set(0.92, 0.78, 0.9);

  // eyes
  const EY = 0.05, EX = 0.335, R = 0.225;
  const eyeball = mat("#fffdfb", 0.12, { clearcoat: 1, envMapIntensity: 0.6 }), dark = new THREE.MeshStandardMaterial({ color: "#1b0f0d", roughness: 0.15 }), lash = mat("#221311", 0.6), glint = new THREE.MeshBasicMaterial({ color: "#fff" });
  const irisTex = paint(8, 128, (c) => { const g = c.createLinearGradient(0, 0, 0, 128); g.addColorStop(0, "#3a1c10"); g.addColorStop(0.55, "#8a4f2a"); g.addColorStop(0.86, "#b87840"); g.addColorStop(0.95, "#54301c"); g.addColorStop(1, "#3a2016"); c.fillStyle = g; c.fillRect(0, 0, 8, 128); });
  const irisMat = new THREE.MeshPhysicalMaterial({ map: irisTex, roughness: 0.12, clearcoat: 1, envMapIntensity: 0.5 });
  const cap = (r: number, angle: number) => new THREE.SphereGeometry(r, 40, 16, 0, Math.PI * 2, 0, angle).rotateX(Math.PI / 2);
  const eyes: { ball: THREE.Group; up: THREE.Group; low: THREE.Group }[] = [], brows: THREE.Group[] = [];
  for (const d of [-1, 1]) {
    const eye = new THREE.Group(), ball = new THREE.Group(), up = new THREE.Group(), low = new THREE.Group();
    eye.position.set(d * EX, EY, front(EX, EY) - 0.12);
    eye.rotation.y = d * 0.2;
    eye.scale.set(1, 1.1, 0.92);
    add(ball, new THREE.SphereGeometry(R, 40, 32), eyeball, 0, 0, 0, false);
    add(ball, cap(R * 1.006, 0.68), irisMat, 0, 0, 0, false);
    add(ball, cap(R * 1.013, 0.34), dark, 0, 0, 0, false);
    add(eye, new THREE.SphereGeometry(0.032, 16, 12), glint, -0.055, 0.075, R * 0.95, false).scale.z = 0.4;
    add(eye, new THREE.SphereGeometry(0.014, 12, 10), glint, 0.055, -0.06, R * 0.96, false).scale.z = 0.4;
    const lid = (from: number) => new THREE.SphereGeometry(R * 1.075, 40, 20, 0, Math.PI * 2, from, Math.PI / 2);
    add(up, lid(0), plain, 0, 0, 0, false);
    add(up, new THREE.TorusGeometry(R * 1.085, 0.0165, 10, 48, Math.PI).rotateX(Math.PI / 2), lash, 0, 0, 0, false);
    const wing = add(up, new THREE.ConeGeometry(0.018, 0.1, 10), lash, d * R * 1.1, 0.02, 0.075, false);
    wing.rotation.z = -d * 1.15;
    add(low, lid(Math.PI / 2), plain, 0, 0, 0, false);
    eye.add(ball, up, low);
    head.add(eye);
    eyes.push({ ball, up, low });

    const brow = new THREE.Group();
    const at = (x: number, y: number) => [d * x, y, front(x, y) + 0.022];
    add(brow, lock([at(0.13, 0.375), at(0.27, 0.435), at(0.42, 0.435), at(0.56, 0.35)], 0.036, 0.5, 0.8), mat("#4a2d25", 0.7), 0, 0, 0, false);
    head.add(brow);
    brows.push(brow);
  }

  // glasses
  const frame = mat("#54407f", 0.2, { clearcoat: 1 }), glass = mat("#ffffff", 0.02, { transparent: true, opacity: 0.09, envMapIntensity: 1.6 });
  for (const d of [-1, 1]) {
    const g = new THREE.Group();
    g.position.set(d * 0.35, 0.035, front(0.35, 0.03) + 0.155);
    g.rotation.y = d * 0.16;
    add(g, new THREE.TorusGeometry(0.295, 0.0165, 14, 72), frame, 0, 0, 0, false).scale.set(1.04, 0.97, 1);
    add(g, new THREE.CircleGeometry(0.29, 48), glass, 0, 0, 0, false);
    head.add(g);
    add(head, lock([[d * 0.65, 0.09, front(0.35, 0.03) + 0.1], [d * 0.86, 0.09, 0.5], [d * 0.95, 0.06, 0.02]], 0.016, 1, 1), frame, 0, 0, 0, false);
  }
  add(head, new THREE.TorusGeometry(0.062, 0.0145, 10, 24, Math.PI), frame, 0, 0.045, front(0, 0.05) + 0.135, false);

  // the mouth is drawn anew for every sound, on a piece of skin just above her own
  const lips = document.createElement("canvas");
  lips.width = 384; lips.height = 256;
  const lc = lips.getContext("2d")!, lipTex = new THREE.CanvasTexture(lips);
  lipTex.colorSpace = THREE.SRGBColorSpace;
  const patch = new THREE.PlaneGeometry(0.96, 0.64, 40, 28), pp = patch.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pp.count; i++) { const x = pp.getX(i), y = pp.getY(i) - 0.54; pp.setXYZ(i, x, y, front(x, y) + 0.007); }
  patch.computeVertexNormals();
  add(head, patch, new THREE.MeshPhysicalMaterial({ map: lipTex, transparent: true, roughness: 0.34, clearcoat: 0.35, envMapIntensity: 0.6 }), 0, 0, 0, false);
  function drawMouth(open: number, wide: number, smile: number) {
    const c = lc, X = 192, Y = 104, w = 70 + wide * 15 + smile * 20 - open * 7, h = open * 74, up = smile * 24 * (1 - open * 0.4), full = 13 - wide * 2;
    c.clearRect(0, 0, 384, 256);
    const lx = X - w, rx = X + w, cy = Y - up + h * 0.22;
    // outer lips
    c.beginPath(); c.moveTo(lx - 5, cy);
    c.bezierCurveTo(X - w * 0.55, Y - full - 3, X - w * 0.3, Y - full - 9, X, Y - full - 1);
    c.bezierCurveTo(X + w * 0.3, Y - full - 9, X + w * 0.55, Y - full - 3, rx + 5, cy);
    c.bezierCurveTo(X + w * 0.62, Y + h + full + 13, X - w * 0.62, Y + h + full + 13, lx - 5, cy);
    const g = c.createLinearGradient(0, Y - 22, 0, Y + h + 26);
    g.addColorStop(0, "#c24a5c"); g.addColorStop(1, "#dd6b78");
    c.fillStyle = g; c.fill();
    // inside
    const inner = () => { c.beginPath(); c.moveTo(lx + 5, cy); c.bezierCurveTo(X - w * 0.4, Y + 1, X + w * 0.4, Y + 1, rx - 5, cy); c.bezierCurveTo(X + w * 0.55, Y + h * 1.12 + 3 + smile * 5, X - w * 0.55, Y + h * 1.12 + 3 + smile * 5, lx + 5, cy); };
    if (open > 0.05) {
      c.save(); inner(); c.clip();
      c.fillStyle = "#4d1220"; c.fillRect(0, 0, 384, 256);
      c.fillStyle = "#e0707c"; c.beginPath(); c.ellipse(X, Y + h * 0.98 + 6, w * 0.55, h * 0.36, 0, 0, 7); c.fill();
      c.fillStyle = "#fffaf4"; c.beginPath(); c.roundRect(X - w * 0.68, Y - 24, w * 1.36, 24 + Math.min(17, 5 + h * 0.26), 9); c.fill();
      c.restore();
    } else {
      c.strokeStyle = "#8f2f41"; c.lineWidth = 3.4; c.lineCap = "round";
      c.beginPath(); c.moveTo(lx, cy); c.bezierCurveTo(X - w * 0.4, Y + 3 + smile * 4, X + w * 0.4, Y + 3 + smile * 4, rx, cy); c.stroke();
    }
    lipTex.needsUpdate = true;
  }

  // hair: a cap with a window for the face, a side parting, a bun
  const strands = paint(1024, 512, (c) => {
    c.fillStyle = HAIR; c.fillRect(0, 0, 1024, 512);
    for (let i = 0; i < 420; i++) { c.strokeStyle = i % 3 ? "rgba(20,9,8,.28)" : "rgba(150,92,66,.24)"; c.lineWidth = 1 + (i % 4); const x = (i * 97.3) % 1024; c.beginPath(); c.moveTo(x, 0); c.bezierCurveTo(x + 6, 170, x - 8, 330, x + 4, 512); c.stroke(); }
    c.globalCompositeOperation = "destination-out";
    c.beginPath(); c.moveTo(70, 512); c.bezierCurveTo(66, 330, 84, 190, 150, 158); c.bezierCurveTo(210, 132, 300, 130, 362, 158); c.bezierCurveTo(428, 190, 446, 330, 442, 512); c.fill();
    c.fillRect(0, 352, 1024, 200);
  });
  hairMat.map = strands; hairMat.alphaTest = 0.5;
  const shell = shaped(new THREE.SphereGeometry(1, 128, 96), 1.075);
  shell.translate(0, 0.015, -0.03);
  add(head, shell, hairMat);
  const over = (x: number, y: number, z: number) => [x, y, z];
  // from the parting over the forehead to the longer side, then to the shorter one
  const sweep = [
    [over(0.3, 1.05, 0.42), over(0.02, 0.92, 0.78), over(-0.5, 0.62, 0.84), over(-0.9, 0.16, 0.42), over(-0.99, -0.12, 0.08)],
    [over(0.32, 1.08, 0.3), over(-0.08, 1.03, 0.62), over(-0.6, 0.76, 0.66), over(-0.95, 0.26, 0.28), over(-1.0, -0.1, -0.05)],
    [over(0.32, 1.1, 0.12), over(-0.15, 1.13, 0.42), over(-0.68, 0.86, 0.42), over(-0.99, 0.32, 0.1), over(-0.98, -0.1, -0.2)],
    [over(0.31, 1.04, 0.44), over(0.52, 0.82, 0.72), over(0.78, 0.48, 0.6), over(0.95, 0.1, 0.32), over(0.99, -0.14, 0.05)],
    [over(0.32, 1.08, 0.3), over(0.62, 0.92, 0.5), over(0.88, 0.54, 0.38), over(1.0, 0.16, 0.12), over(0.99, -0.1, -0.1)],
  ];
  sweep.forEach((p, i) => add(head, lock(p, [0.2, 0.22, 0.24, 0.17, 0.2][i], 0.42, 0.35), hairLock));
  // two loose locks before the ears
  add(head, lock([[-0.88, 0.2, 0.42], [-0.96, -0.12, 0.42], [-0.9, -0.5, 0.42], [-0.8, -0.82, 0.46]], 0.062, 0.5, 0.6), hairLock);
  add(head, lock([[0.9, 0.18, 0.4], [0.97, -0.12, 0.4], [0.9, -0.48, 0.4], [0.82, -0.76, 0.44]], 0.055, 0.5, 0.6), hairLock);
  const bun = new THREE.Group();
  bun.position.set(0.06, 1.3, -0.34);
  head.add(bun);
  add(bun, new THREE.SphereGeometry(0.4, 40, 32), hairLock).scale.set(1.08, 0.9, 1);
  for (let i = 0; i < 4; i++) { const t = add(bun, new THREE.TorusGeometry(0.3, 0.13, 16, 48), hairLock); t.rotation.set(0.5 + i * 0.75, i * 0.9, i * 0.5); t.scale.setScalar(0.98 - i * 0.03); }
  add(head, new THREE.TorusGeometry(0.3, 0.05, 14, 48), mat(LILAC, 0.5), 0.05, 1.08, -0.3).rotation.x = Math.PI / 2 - 0.22;

  // headset: a slim arm from the ear to the mouth
  const black = mat("#2a2438", 0.35, { clearcoat: 0.6 });
  add(head, lock([[0.99, -0.02, 0.06], [0.99, -0.3, 0.32], [0.82, -0.52, 0.62], [0.56, -0.58, 0.8]], 0.021, 1, 1), black);
  add(head, new THREE.SphereGeometry(0.05, 20, 16), black, 0.53, -0.58, 0.81).scale.set(1.3, 0.9, 0.9);
  const pod = add(head, new THREE.CylinderGeometry(0.13, 0.13, 0.09, 32), black, 1.0, -0.02, 0.03);
  pod.rotation.z = Math.PI / 2;

  // body
  add(person, new THREE.CylinderGeometry(0.245, 0.33, 1.05, 40), plain, 0, -1.28, -0.14);
  blazer.map = paint(1024, 1024, (c) => {   // seen from the front the middle is at x = 256; y runs from the neck down
    c.fillStyle = LILAC; c.fillRect(0, 0, 1024, 1024);
    c.fillStyle = "#fffaf4"; c.beginPath(); c.moveTo(150, 0); c.lineTo(362, 0); c.lineTo(256, 640); c.fill();
    c.strokeStyle = "rgba(90,70,120,.22)"; c.lineWidth = 3; c.beginPath(); c.moveTo(256, 150); c.lineTo(256, 620); c.stroke();
    c.fillStyle = "#5a3fc0";
    for (const d of [-1, 1]) { c.beginPath(); c.moveTo(256 + d * 104, 0); c.lineTo(256 + d * 172, 0); c.lineTo(256 + d * 168, 210); c.lineTo(256 + d * 118, 250); c.lineTo(256 + d * 140, 300); c.lineTo(256, 660); c.lineTo(256 + d * 6, 600); c.fill(); }
    c.fillStyle = "#f6d76b"; c.beginPath(); c.arc(256, 720, 9, 0, 7); c.fill();
    c.fillStyle = "#fffaf4"; c.beginPath(); c.roundRect(338, 420, 58, 24, 7); c.fill();
    c.fillStyle = LILAC; c.font = "700 17px sans-serif"; c.textAlign = "center"; c.fillText("Leyla", 367, 438);
  });
  const torso = add(person, new THREE.SphereGeometry(1, 72, 56), blazer, 0, -2.86, -0.2);
  torso.scale.set(1.34, 1.6, 0.88);
  const sleeve = mat(LILAC, 0.8, { sheen: 0.7, sheenColor: new THREE.Color("#b7a4ff"), envMapIntensity: 0.5 });
  for (const d of [-1, 1]) {
    // the arms rest on the desk, one hand over the other
    const arm = new THREE.CatmullRomCurve3([[1.02, -2.02, -0.2], [1.34, -2.6, -0.16], [1.5, -3.3, 0.1], [1.2, -3.66, 0.7], [0.5, -3.7, 1.2]].map(([x, y, z]) => new THREE.Vector3(d * x, y, z)));
    add(person, new THREE.TubeGeometry(arm, 60, 0.3, 28), sleeve);
    add(person, new THREE.SphereGeometry(0.3, 28, 20), sleeve, d * 1.02, -2.02, -0.2);
    const cuff = add(person, new THREE.CapsuleGeometry(0.235, 0.1, 10, 32), white, d * 0.44, -3.69, 1.24);
    cuff.rotation.set(0, d * 0.55, Math.PI / 2);
    const hand = add(person, new THREE.SphereGeometry(0.26, 32, 24), plain, d * 0.17, -3.68 + (d > 0 ? 0.1 : 0), 1.42 + (d > 0 ? 0.08 : 0));
    hand.scale.set(1.25, 0.62, 0.85);
    hand.rotation.set(0.1, d * 0.45, 0);
    for (let i = 0; i < 4; i++) add(person, lock([[d * 0.06, -3.62 + (d > 0 ? 0.1 : 0), 1.42 + i * 0.085], [d * -0.12, -3.6 + (d > 0 ? 0.1 : 0), 1.46 + i * 0.085], [d * -0.27, -3.7 + (d > 0 ? 0.08 : 0), 1.47 + i * 0.08]], 0.056, 0.95, 1), plain);
  }
  // the desk in front of her
  const desk = add(room, new THREE.BoxGeometry(16, 0.3, 4), floorish, 0, -4.08, 1.6);
  desk.castShadow = false;

  // ── moods
  let mood: Mood = "idle", raf = 0, on = true, last = 0, born = -1, blinkAt = 1.6, lookAt = 0;
  const now = { open: 0, wide: 0, smile: 0.7, brow: 0, yaw: 0, pitch: 0, roll: 0, gx: 0, gy: 0, lid: 0, lean: 0, talk: 0 }, gaze = { x: 0, y: 0 };
  let w0 = 0, h0 = 0;
  const fit = () => {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h || (w === w0 && h === h0)) return;
    w0 = w; h0 = h;
    gl.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  const seen = new ResizeObserver(() => { fit(); if (opts.still) draw(performance.now()); });

  function draw(ms: number) {
    const t = ms / 1000, dt = Math.min(0.05, t - last || 0.016);
    last = t;
    if (born < 0) born = t;
    const age = t - born, k = (speed: number) => 1 - Math.exp(-dt * speed), m = mouth();
    const speaking = mood === "speaking", listening = mood === "listening", thinking = mood === "thinking", calm = opts.still ? 0 : 1;

    if (t > lookAt) { lookAt = t + 1.2 + Math.random() * 2.6; gaze.x = (Math.random() - 0.5) * (listening ? 0.08 : 0.26); gaze.y = (Math.random() - 0.5) * 0.12; }
    now.open += (m.open - now.open) * k(26);
    now.wide += (m.wide - now.wide) * k(16);
    now.talk += ((speaking ? 1 : 0) - now.talk) * k(5);
    now.smile += ((thinking ? 0.25 : speaking ? 0.55 : listening ? 0.8 : 0.75) - now.smile) * k(5);
    now.brow += ((thinking ? 0.045 : listening ? 0.03 : speaking ? 0.012 + m.open * 0.035 : 0) - now.brow) * k(8);
    now.gx += ((thinking ? 0.3 : gaze.x) - now.gx) * k(12);
    now.gy += ((thinking ? 0.3 : gaze.y) - now.gy) * k(12);
    now.yaw += ((thinking ? 0.16 : now.gx * 0.35 + Math.sin(t * 0.55) * 0.045) - now.yaw) * k(3.4);
    now.pitch += ((thinking ? -0.09 : listening ? 0.05 + Math.max(0, Math.sin(t * 1.15)) ** 8 * 0.09 : speaking ? Math.sin(t * 2.3) * 0.035 + m.open * 0.03 : Math.sin(t * 0.8) * 0.014) - now.pitch) * k(6);
    now.roll += ((thinking ? -0.07 : listening ? 0.085 : speaking ? Math.sin(t * 1.35) * 0.05 : Math.sin(t * 0.42) * 0.022) - now.roll) * k(3.2);
    now.lean += ((listening ? 0.16 : 0) - now.lean) * k(3);

    let shut = 0;
    if (t > blinkAt) { const p = (t - blinkAt) / 0.17; shut = p < 1 ? Math.sin(p * Math.PI) : 0; if (p >= 1) blinkAt = t + (Math.random() < 0.16 ? 0.12 : 1.8 + Math.random() * 3.4); }
    for (const e of eyes) {
      e.ball.rotation.set(-now.gy * calm, now.gx * calm, 0);
      e.up.rotation.x = lerp(-0.58 + now.smile * 0.05 - now.gy * 0.35, 0.34, shut);
      e.low.rotation.x = lerp(0.76 - now.smile * 0.2, 0.4, shut);
    }
    brows.forEach((b, i) => { b.position.y = now.brow + (thinking && i ? 0.03 : 0); });
    drawMouth(clamp(now.open), clamp(now.wide, -1, 1), now.smile);

    neck.rotation.set(now.pitch * calm, now.yaw * calm, now.roll * calm);
    const breath = Math.sin(t * 1.5) * calm;
    torso.scale.set(1.34 + breath * 0.008, 1.6 + breath * 0.012, 0.88 + breath * 0.014);
    person.position.set(0, breath * 0.012, now.lean);
    person.rotation.y = Math.sin(t * 0.37) * 0.025 * calm;

    // the door opens and the camera walks up to her desk; a tall screen shows less of the room
    const step = opts.still ? 1 : ease(age / 1.7), far = camera.aspect < 0.8 ? 16.5 : 13;
    camera.position.set(lerp(2.6, 0, step) + Math.sin(t * 0.21) * 0.08 * calm, lerp(1.5, 0.1, step), lerp(far + 9, far, step));
    camera.lookAt(0, lerp(-0.2, -1.25, step), 0);
    gl.render(scene, camera);
  }
  const loop = (ms: number) => { if (!on) return; raf = requestAnimationFrame(loop); if (!document.hidden) draw(ms); };

  function dress(night: boolean) {
    wall.color.set(night ? "#3a3157" : "#e6dcff");
    pane.color.set(night ? "#33407a" : "#ffffff");
    sky.intensity = night ? 0.35 : 0.9;
    key.intensity = night ? 1.9 : 2.5;
    key.color.set(night ? "#ffd9a8" : "#fff1df");
    scene.environmentIntensity = night ? 0.32 : 0.62;
    if (opts.still) draw(performance.now());
  }
  fit();
  dress(Boolean(opts.dark));
  seen.observe(canvas);
  if (opts.still) draw(performance.now()); else raf = requestAnimationFrame(loop);

  return {
    mood(m) { if (m !== mood) { mood = m; lookAt = 0; } if (opts.still) draw(performance.now()); },
    dark: dress,
    dispose() {
      on = false;
      cancelAnimationFrame(raf);
      seen.disconnect();
      scene.traverse((o) => { const x = o as THREE.Mesh; if (!x.isMesh) return; x.geometry.dispose(); for (const mm of ([] as THREE.Material[]).concat(x.material)) { (mm as THREE.MeshStandardMaterial).map?.dispose(); mm.dispose(); } });
      env.dispose();
      gl.dispose();
      gl.forceContextLoss();
    },
  };
}
