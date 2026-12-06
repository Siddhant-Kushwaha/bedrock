// DUST — about 48,000 sharp particles in the right margin. Loose dust drifts there; on each layer the dust
// builds a detailed object for that layer, bottom up like a 3D print, and on the way to the next layer it comes
// apart from the top and pours back into dust:
//   Now: a laptop with my year of contributions on its screen   Work: a film camera on a tripod (AI video)
//   Play: an arcade cabinet with Tetris on the screen           Writing: an open book with a fountain pen
//   Roots: a tree, with its roots
// Objects are made of simple geometry and sampled into particles (surfaces + edges, so the detail reads).
// Points are hard discs with a one-pixel anti-aliased edge: no glow, no blur. Hover pushes the dust apart.
import * as THREE from "three";

const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
const D = Math.PI / 180;

// ---------- object kit ----------
function kit(parent) {
  const parts = [];
  const add = (geom, p = [0, 0, 0], r = [0, 0, 0], acc = 0, w = 1, s = [1, 1, 1]) => {
    const m = new THREE.Matrix4().compose(new THREE.Vector3(...p), new THREE.Quaternion().setFromEuler(new THREE.Euler(r[0] * D, r[1] * D, r[2] * D)), new THREE.Vector3(...s));
    if (parent) m.premultiply(parent);
    parts.push({ geom, m, acc, w });
  };
  return { parts, add };
}
const box = (x, y, z) => new THREE.BoxGeometry(x, y, z);
const cyl = (r, h, n = 32, r2 = r) => new THREE.CylinderGeometry(r2, r, h, n, 1, false);
const tor = (R, r) => new THREE.TorusGeometry(R, r, 8, 40);
const sph = (r) => new THREE.SphereGeometry(r, 20, 14);

function laptop() {
  const { parts, add } = kit();
  add(box(1.9, 0.07, 1.3), [0, 0, 0]);                                  // base
  for (let r = 0; r < 5; r++) for (let c = 0; c < 13; c++) {           // keys
    const wide = r === 4 && c >= 4 && c <= 8; if (r === 4 && c > 4 && c <= 8) continue;
    add(box(wide ? 0.57 : 0.105, 0.025, 0.105), [-0.78 + c * 0.13 + (wide ? 0.26 : 0), 0.05, -0.5 + r * 0.14], [0, 0, 0], 0, 0.6);
  }
  add(box(0.6, 0.01, 0.34), [0, 0.04, 0.42], [0, 0, 0], 0, 0.5);        // trackpad
  add(cyl(0.035, 1.8, 12), [0, 0.06, -0.66], [0, 0, 90], 0, 0.4);        // hinge
  const lid = (y, z) => [0, 0.06 + y * Math.cos(15 * D) , -0.66 - y * Math.sin(15 * D) + z];
  add(box(1.9, 1.24, 0.04), lid(0.62, 0), [-15, 0, 0], 0, 0.45);         // lid
  // the screen: one week per column, one day per row, bars rise out of the glass
  const R = rng(11);
  for (let w = 0; w < 26; w++) for (let d = 0; d < 7; d++) {
    const v = R(), h = v < 0.35 ? 0.004 : 0.012 + v * v * 0.07, last = w === 25 && d === 3;
    const y = 0.2 + d * 0.13, x = -0.81 + w * 0.065, p = lid(y, 0);
    add(box(0.05, 0.1, h), [x, p[1], p[2] + Math.cos(15 * D) * (0.03 + h / 2)], [-15, 0, 0], last ? 1 : 0, 0.9);
  }
  return parts;
}
function camera() {
  const { parts, add } = kit();
  add(box(0.95, 0.62, 0.46), [0, 0.9, 0]);                               // body
  for (const [x, s] of [[-0.24, 1], [0.34, 0.85]]) {                     // two film reels with spokes
    const y = 1.21 + 0.36 * s;
    add(cyl(0.36 * s, 0.07, 48), [x, y, 0], [90, 0, 0]);
    add(tor(0.36 * s, 0.025), [x, y, 0.04]); add(tor(0.36 * s, 0.025), [x, y, -0.04]);
    for (let k = 0; k < 3; k++) add(box(0.05, 0.62 * s, 0.09), [x, y, 0], [0, 0, k * 60], 0, 0.5);
    add(cyl(0.06, 0.12, 16), [x, y, 0], [90, 0, 0]);
  }
  for (let k = 0; k < 5; k++) add(cyl(0.2 - k * 0.012, 0.075, 40), [0.56 + k * 0.085, 0.86, 0], [0, 0, 90], 0, 0.8); // lens rings
  add(tor(0.17, 0.02), [0.98, 0.86, 0], [0, 90, 0]);
  add(box(0.04, 0.34, 0.46), [1.07, 0.86, 0], [0, 0, 0], 0, 0.5);        // matte box
  add(cyl(0.07, 0.36, 16), [-0.62, 1.0, 0.12], [0, 0, 90]);              // viewfinder
  add(cyl(0.09, 0.08, 16), [-0.82, 1.0, 0.12], [0, 0, 90]);
  add(box(0.3, 0.05, 0.12), [0.05, 0.6, 0.29]);                          // handle crank
  add(sph(0.035), [0.38, 1.12, 0.24], [0, 0, 0], 1, 0.6);                // the record light
  add(cyl(0.12, 0.16, 20), [0, 0.52, 0]);                                // tripod head
  for (let k = 0; k < 3; k++) { const a = k * 120 + 30; add(cyl(0.025, 1.55, 10), [Math.cos(a * D) * 0.32, -0.22, Math.sin(a * D) * 0.32], [Math.sin(a * D) * 13, 0, -Math.cos(a * D) * 13]); }
  add(cyl(0.022, 0.75, 10), [0, -0.05, 0]);                              // centre column
  return parts;
}
function arcade() {
  const { parts, add } = kit();
  add(box(0.06, 2.9, 0.95), [-0.6, 0, 0]); add(box(0.06, 2.9, 0.95), [0.6, 0, 0]); // side panels
  add(box(1.2, 0.5, 0.9), [0, -1.2, 0]);                                  // lower body
  add(box(1.2, 0.1, 0.62), [0, -0.38, 0.38], [18, 0, 0]);                 // control deck
  add(box(1.2, 1.15, 0.05), [0, 0.38, -0.05], [-10, 0, 0]);               // screen bezel
  add(box(1.2, 0.34, 0.55), [0, 1.3, -0.1]);                              // marquee
  add(box(1.0, 0.24, 0.02), [0, 1.3, 0.18], [0, 0, 0], 0, 0.5);
  // Tetris on the screen: a stack and a falling piece, each cell a small raised box
  const grid = ["..........", "....##....", ".....#....", "..........", "..........", "#.........", "##....#..#", "###..####.", "####.#####", "##########"];
  grid.forEach((row, r) => [...row].forEach((ch, c) => { if (ch === "#") add(box(0.075, 0.075, 0.04), [-0.34 + c * 0.078, 0.78 - r * 0.078, 0.02 + r * 0.0137], [-10, 0, 0], r === 1 || r === 2 ? 1 : 0, 0.3); }));
  add(cyl(0.025, 0.2, 10), [-0.25, -0.24, 0.42], [18, 0, 0]);             // joystick
  add(sph(0.07), [-0.25, -0.12, 0.45], [0, 0, 0], 1);
  for (let k = 0; k < 4; k++) add(cyl(0.05, 0.04, 20), [0.08 + (k % 2) * 0.16, -0.32 + (k > 1 ? 0.05 : 0), 0.34 + (k > 1 ? -0.14 : 0)], [18, 0, 0]);
  add(box(1.2, 0.9, 0.03), [0, -0.95, 0.45], [0, 0, 0], 0, 0.4);           // front panel
  add(box(0.3, 0.14, 0.03), [0, -0.95, 0.48], [0, 0, 0], 1, 0.6);          // coin door
  return parts;
}
function book() {
  const { parts, add } = kit(new THREE.Matrix4().makeRotationX(52 * D)); // propped up, facing the reader
  const page = (side, k) => { // a page as a bent plane, curving up from the spine
    const g = new THREE.PlaneGeometry(0.85, 1.25, 24, 4); const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const u = (p.getX(i) + 0.425) / 0.85; const x = u * 0.85, lift = Math.sin(Math.min(1, u * 1.4) * Math.PI * 0.5) * (0.2 + k * 0.016) - u * u * 0.1; p.setXYZ(i, side * (x + 0.02), lift, p.getY(i)); }
    g.computeVertexNormals(); return g;
  };
  add(box(1.86, 0.03, 1.33), [0, -0.9, 0]);                               // cover
  for (const side of [-1, 1]) for (let k = 0; k < 7; k++) add(page(side, k), [0, -0.87 + k * 0.012, 0], [0, 0, 0], 0, 0.5);
  // lines of writing on the top pages
  for (const side of [-1, 1]) for (let l = 0; l < 11; l++) { const len = 0.45 + ((l * 37) % 11) / 11 * 0.25; add(box(len, 0.004, 0.012), [side * (0.12 + len / 2), -0.73 + 0.11 - l * 0.004, -0.48 + l * 0.095], [0, 0, side * -7], 0, 0.25); }
  // the pen, standing over the page
  add(cyl(0.06, 1.1, 24), [0.25, 0.25, 0.1], [0, 0, -28]);                // barrel
  add(cyl(0.064, 0.45, 24), [0.53, 0.78, 0.1], [0, 0, -28]);              // cap
  add(box(0.02, 0.38, 0.03), [0.58, 0.8, 0.17], [0, 0, -28], 0, 0.5);     // clip
  add(cyl(0.06, 0.24, 24, 0.004), [-0.08, -0.38, 0.1], [0, 0, -28 + 180], 1); // nib
  add(tor(0.065, 0.012), [0.39, 0.53, 0.1], [90, 28, 0], 1, 0.5);         // band
  return parts;
}
function tree() {
  const { parts, add } = kit(); const R = rng(5);
  const branch = (x, y, z, dx, dy, dz, len, r, d, down) => {
    const ex = x + dx * len, ey = y + dy * len, ez = z + dz * len;
    const g = cyl(r * 0.7, len, 10, r); const mid = [(x + ex) / 2, (y + ey) / 2, (z + ez) / 2];
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(dx, dy, dz).normalize());
    const e = new THREE.Euler().setFromQuaternion(q); add(g, mid, [e.x / D, e.y / D, e.z / D], 0, 1.4);
    if (d >= (down ? 5 : 4)) { if (!down) for (let k = 0; k < 3; k++) add(sph(0.07 + R() * 0.06), [ex + (R() - 0.5) * 0.2, ey + R() * 0.12, ez + (R() - 0.5) * 0.2], [0, 0, 0], R() < 0.12 ? 1 : 0, 0.7); return; }
    const kids = d === 0 ? 3 : 2;
    for (let k = 0; k < kids; k++) {
      const a = (k / kids) * Math.PI * 2 + R() * 1.2 + d * 1.7, sp = 0.5 + R() * 0.3;
      let nx = dx + Math.cos(a) * sp, ny = dy + (down ? -0.15 : 0.15), nz = dz + Math.sin(a) * sp; const l = Math.hypot(nx, ny, nz);
      branch(ex, ey, ez, nx / l, ny / l, nz / l, len * (0.72 + R() * 0.1), r * 0.66, d + 1, down);
    }
  };
  branch(0, -0.25, 0, 0, 1, 0, 0.6, 0.09, 0, false);                     // trunk and crown
  branch(0, -0.25, 0, 0, -1, 0, 0.32, 0.09, 0, true);                    // roots
  add(new THREE.RingGeometry(0.1, 0.95, 48, 1), [0, -0.27, 0], [-90, 0, 0], 0, 0.35); // the ground they meet at
  return parts;
}

// sample an object into N points: most on surfaces (by area), the rest on sharp edges (by length)
function sample(parts, N, R) {
  const tris = [], segs = []; let A = 0, L = 0;
  const v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  for (const pt of parts) {
    const g = pt.geom.index ? pt.geom.toNonIndexed() : pt.geom; const p = g.attributes.position;
    for (let i = 0; i < p.count; i += 3) {
      for (let k = 0; k < 3; k++) v[k].fromBufferAttribute(p, i + k).applyMatrix4(pt.m);
      const a = new THREE.Vector3().subVectors(v[1], v[0]).cross(new THREE.Vector3().subVectors(v[2], v[0])).length() / 2 * pt.w;
      if (a > 1e-7) { A += a; tris.push([A, v[0].clone(), v[1].clone(), v[2].clone(), pt.acc]); }
    }
    const e = new THREE.EdgesGeometry(pt.geom, 25).attributes.position;
    for (let i = 0; i < e.count; i += 2) {
      const a = new THREE.Vector3().fromBufferAttribute(e, i).applyMatrix4(pt.m), b = new THREE.Vector3().fromBufferAttribute(e, i + 1).applyMatrix4(pt.m);
      const l = a.distanceTo(b) * pt.w; if (l > 1e-6) { L += l; segs.push([L, a, b, pt.acc]); }
    }
  }
  const pick = (arr, tot) => { const x = R() * tot; let lo = 0, hi = arr.length - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (arr[m][0] < x) lo = m + 1; else hi = m; } return arr[lo]; };
  const pos = new Float32Array(N * 3), acc = new Float32Array(N);
  const nEdge = segs.length ? Math.round(N * 0.46) : 0;
  for (let i = 0; i < N; i++) {
    let x, y, z, c;
    if (i < nEdge) { const s = pick(segs, L), f = R(); x = s[1].x + (s[2].x - s[1].x) * f; y = s[1].y + (s[2].y - s[1].y) * f; z = s[1].z + (s[2].z - s[1].z) * f; c = s[3]; }
    else { const t = pick(tris, A); let u = R(), w = R(); if (u + w > 1) { u = 1 - u; w = 1 - w; } x = t[1].x + (t[2].x - t[1].x) * u + (t[3].x - t[1].x) * w; y = t[1].y + (t[2].y - t[1].y) * u + (t[3].y - t[1].y) * w; z = t[1].z + (t[2].z - t[1].z) * u + (t[3].z - t[1].z) * w; c = t[4]; }
    pos.set([x, y, z], i * 3); acc[i] = c;
  }
  // centre and fit into a 1.9 wide × 3.2 tall column, then shuffle so particle order means nothing
  const bb = new THREE.Box3().setFromArray(pos), c = bb.getCenter(new THREE.Vector3()), s = bb.getSize(new THREE.Vector3());
  const k = Math.min(1.9 / Math.max(s.x, s.z), 3.2 / s.y);
  for (let i = 0; i < N; i++) { pos[i * 3] = (pos[i * 3] - c.x) * k; pos[i * 3 + 1] = (pos[i * 3 + 1] - c.y) * k; pos[i * 3 + 2] = (pos[i * 3 + 2] - c.z) * k; }
  for (let i = N - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); for (let q = 0; q < 3; q++) { const t = pos[i * 3 + q]; pos[i * 3 + q] = pos[j * 3 + q]; pos[j * 3 + q] = t; } const t = acc[i]; acc[i] = acc[j]; acc[j] = t; }
  return { pos, acc };
}

function rack() { // a server rack: eight units, a status light on each, cables down the side
  const { parts, add } = kit();
  for (const x of [-0.55, 0.55]) for (const z of [-0.42, 0.42]) add(box(0.06, 2.3, 0.06), [x, 0, z]);
  add(box(1.16, 0.06, 0.9), [0, 1.15, 0]); add(box(1.16, 0.06, 0.9), [0, -1.15, 0]);
  for (let u = 0; u < 8; u++) {
    const y = -0.95 + u * 0.27;
    add(box(1.0, 0.2, 0.78), [0, y, 0], [0, 0, 0], 0, 0.7);
    for (let k = 0; k < 6; k++) add(box(0.1, 0.07, 0.01), [-0.38 + k * 0.12, y, 0.4], [0, 0, 0], 0, 0.5); // drive bays
    add(box(0.05, 0.05, 0.02), [0.4, y + 0.02, 0.41], [0, 0, 0], u % 3 === 0 ? 1 : 0, 0.8);             // status light
  }
  for (let c = 0; c < 3; c++) add(cyl(0.02, 2.1, 8), [0.62 + c * 0.05, -0.05, -0.3 + c * 0.08], [0, 0, 0], 0, 0.4);
  return parts;
}
function chip() { // a GPU module: the die, HBM stacks hugging it, the board, a heatsink
  const { parts, add } = kit();
  add(box(2.2, 0.05, 1.4), [0, 0, 0]);                                          // board
  add(box(0.62, 0.1, 0.62), [0, 0.08, 0], [0, 0, 0], 1, 1.4);                    // die
  for (const x of [-0.5, 0.5]) for (const z of [-0.22, 0.22]) add(box(0.24, 0.16, 0.3), [x, 0.1, z], [0, 0, 0], 0, 1); // HBM stacks
  for (let k = 0; k < 18; k++) add(box(0.025, 0.42, 1.2), [-1.0 + k * 0.035 + (k > 8 ? 1.4 : 0), 0.24, 0], [0, 0, 0], 0, 0.35); // fins
  for (let k = 0; k < 24; k++) add(box(0.05, 0.012, 0.12), [-0.85 + k * 0.074, 0.03, 0.72], [0, 0, 0], k % 5 === 0 ? 1 : 0, 0.5); // pins
  for (let k = 0; k < 10; k++) add(box(0.08, 0.04, 0.05), [-0.9 + k * 0.2, 0.05, -0.6], [0, 0, 0], 0, 0.5); // capacitors
  return parts;
}
function gears() { // two meshed gears and a small one: the machinery of my own tools
  const { parts, add } = kit(new THREE.Matrix4().makeRotationX(-18 * D));
  const gear = (x, y, R, teeth, th, acc, rot = 0) => {
    add(tor(R * 0.86, R * 0.1), [x, y, 0], [0, 0, 0], acc);                          // rim
    add(cyl(R * 0.22, th * 1.4, 28), [x, y, 0], [90, 0, 0], acc);                  // hub
    add(tor(R * 0.12, R * 0.04), [x, y, th * 0.72], [0, 0, 0], acc, 0.5);
    for (let k = 0; k < 5; k++) add(box(R * 0.07, R * 0.66, th * 0.7), [x + Math.cos(k * 72 * D + rot) * R * 0.5, y + Math.sin(k * 72 * D + rot) * R * 0.5, 0], [0, 0, k * 72 + 90 + rot / D], acc, 0.6); // spokes
    for (let k = 0; k < teeth; k++) { const a = (k / teeth) * Math.PI * 2 + rot; add(box(R * 0.16, R * 0.2, th), [x + Math.cos(a) * R, y + Math.sin(a) * R, 0], [0, 0, a / D], acc, 0.8); } // teeth
  };
  gear(-0.42, 0.35, 0.78, 18, 0.16, 0);
  gear(0.72, -0.42, 0.56, 13, 0.16, 0, 0.12);
  gear(0.38, 0.95, 0.3, 8, 0.12, 1, 0.2);
  return parts;
}
function gamepad() {
  const { parts, add } = kit(new THREE.Matrix4().makeRotationX(58 * D)); // tilted up toward the viewer
  add(box(1.5, 0.2, 0.7), [0, 0, 0]);                                     // body
  for (const sx of [-1, 1]) { add(new THREE.CapsuleGeometry(0.27, 0.55, 6, 16), [sx * 0.62, -0.02, 0.42], [90, 0, sx * -22]); } // grips
  add(box(0.42, 0.08, 0.13), [-0.48, 0.13, -0.05]); add(box(0.13, 0.08, 0.42), [-0.48, 0.13, -0.05]); // d-pad
  [[0.48, -0.2], [0.48, 0.1], [0.33, -0.05], [0.63, -0.05]].forEach(([x, z], k) => add(cyl(0.065, 0.07, 20), [x, 0.13, z], [0, 0, 0], k === 0 ? 1 : 0)); // buttons
  for (const x of [-0.24, 0.24]) { add(cyl(0.11, 0.12, 24), [x, 0.15, 0.2]); add(tor(0.11, 0.025), [x, 0.22, 0.2], [90, 0, 0]); } // thumbsticks
  add(box(0.1, 0.03, 0.05), [-0.1, 0.11, -0.12]); add(box(0.1, 0.03, 0.05), [0.1, 0.11, -0.12]); // select, start
  for (const sx of [-1, 1]) add(box(0.42, 0.1, 0.12), [sx * 0.5, 0.02, -0.4]); // shoulders
  return parts;
}

// Dust that lives in the world: one object per layer, placed in that layer's empty space.
// Between layers the particles leave as a drifting cloud that travels with you to the next object.
// place = [x, y, z, scale] in world units (layer i sits at y = -i*DY, z = -i*DZ), yaw in degrees.
export function createDust(scene, { DZ, DY, count = 48000 } = {}) {
  const N = count, R = rng(7);
  const objs = [rack(), chip(), book(), gears(), tree(), tree()].map((p) => sample(p, N, R)); // Bedrock: Today rack · Path GPU · Shelf book · Wire gears · Bedrock tree // gamepad() kept for later
  const PLACE = [
    [11.5, 5.2, 0, 1.55],     // Today: the rack, top right, beside the headline
    [-11.5, 5.6, 0, 2.4],     // Work: camera, left of the centred title, above the ring
    [11.5, 5.6, 0, 2.3],      // Tools: gears, right of the title
    [-11.5, 5.6, 0, 2.4],     // Writing: book, left of the title
    [8.9, 3.45, -3, 3.2],     // Roots: growing out of the top of the strata
    [8.9, 3.45, -3, 3.2],     // (spare slot: the shader holds six; never reached)
  ].map((p, i) => new THREE.Vector4(p[0], p[1] - Math.min(i, 4) * DY, p[2] - Math.min(i, 4) * DZ, p[3]));
  const YAW = [-28, -8, -10, -12, 0, 0].map((d) => d * D);

  const g = new THREE.BufferGeometry();
  objs.forEach((o, k) => g.setAttribute("p" + k, new THREE.BufferAttribute(o.pos, 3)));
  const acc = new Float32Array(N * 4), acc4 = new Float32Array(N * 2);
  for (let i = 0; i < N; i++) { acc.set([objs[0].acc[i], objs[1].acc[i], objs[2].acc[i], objs[3].acc[i]], i * 4); acc4.set([objs[4].acc[i], objs[5].acc[i]], i * 2); }
  const seed = new Float32Array(N * 4); for (let i = 0; i < N; i++) seed.set([R(), R(), R(), R()], i * 4);
  g.setAttribute("position", new THREE.BufferAttribute(objs[0].pos, 3));
  g.setAttribute("acc", new THREE.BufferAttribute(acc, 4)); g.setAttribute("acc4", new THREE.BufferAttribute(acc4, 2));
  g.setAttribute("seed", new THREE.BufferAttribute(seed, 4));

  const uniforms = {
    uP: { value: 0 }, uT: { value: 0 }, uDpr: { value: 1 }, uSize: { value: 1.5 }, uSway: { value: 0 },
    uPlace: { value: PLACE }, uYaw: { value: YAW }, uLoose: { value: [0, 0, 0, 0, 0, 0] },
    uMouse: { value: new THREE.Vector2(9, 9) }, uPoke: { value: 0 }, uOp: { value: 1 }, uMotion: { value: 1 },
    uInk: { value: new THREE.Color() }, uAcc: { value: new THREE.Color() }, uFar: { value: new THREE.Color() },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, depthTest: true,
    vertexShader: `
      attribute vec3 p0, p1, p2, p3, p4, p5; attribute vec4 acc, seed; attribute vec2 acc4;
      uniform float uP, uT, uDpr, uSize, uPoke, uMotion, uSway; uniform vec2 uMouse; uniform vec4 uPlace[6]; uniform float uYaw[6]; uniform float uLoose[6];
      varying float vA, vAcc, vSz, vDust;
      vec3 form(int k){ if (k == 0) return p0; if (k == 1) return p1; if (k == 2) return p2; if (k == 3) return p3; if (k == 4) return p4; return p5; }
      float accOf(int k){ if (k == 0) return acc.x; if (k == 1) return acc.y; if (k == 2) return acc.z; if (k == 3) return acc.w; if (k == 4) return acc4.x; return acc4.y; }
      vec3 yaw(vec3 p, float a){ float c = cos(a), s = sin(a); return vec3(c * p.x + s * p.z, p.y, -s * p.x + c * p.z); }
      vec3 world(int k, out float zf){ vec3 p = yaw(form(k), uYaw[k] + uSway); zf = p.z; return uPlace[k].xyz + p * uPlace[k].w; }
      void main(){
        float P = clamp(uP, 0., 4.); int i0 = int(min(floor(P), 3.)); float f = P - float(i0);
        vec3 la = form(i0), lb = form(i0 + 1); float za, zb;
        vec3 a = world(i0, za), b = world(i0 + 1, zb);
        // the cloud: centred between the two objects and moving with the dive, soft-edged and slowly turning
        float travel = smoothstep(.0, 1., f);
        vec3 c = mix(uPlace[i0].xyz, uPlace[i0 + 1].xyz, travel);
        float sp = mix(uPlace[i0].w, uPlace[i0 + 1].w, travel) * (.9 + .5 * sin(3.14159 * f));
        float rr = sqrt(-2. * log(max(seed.x, 1e-3))) * .3, th = seed.z * 6.2832 + uT * (.3 / (.3 + rr)) * uMotion;
        float yy = (fract(seed.y - uT * (.006 + seed.w * .008) * uMotion) - .5) * 1.8;
        vec3 dust = c + vec3(cos(th) * rr * 1.2, yy, sin(th) * rr) * sp;
        float ya = clamp((la.y + 1.6) / 3.2, 0., 1.), yb = clamp((lb.y + 1.6) / 3.2, 0., 1.);
        float out_ = smoothstep(0., .14, f - (1. - ya) * .36 - seed.y * .04);
        float in_  = smoothstep(0., .14, f - .26 - yb * .58 - seed.y * .02);
        float free_ = step(.94, seed.w);
        out_ = max(out_, free_); in_ *= 1. - free_;
        // v2: on "loose" layers the dust never forms an object; it stays the drifting cloud
        float lA = uLoose[i0], lB = uLoose[i0 + 1];
        a = mix(a, dust, lA); b = mix(b, dust, lB);
        vec3 pos = mix(mix(a, dust, out_), b, in_);
        float fly = max(out_ * (1. - out_), in_ * (1. - in_)) * 4.;
        pos += vec3(sin(seed.y * 50. + uT), cos(seed.z * 50. + uT * .8), sin(seed.w * 50. - uT)) * fly * .35 * uMotion;
        vec4 mv = modelViewMatrix * vec4(pos, 1.);
        vec4 cp = projectionMatrix * mv; vec2 ndc = cp.xy / cp.w;
        vec2 dm = (ndc - uMouse) * vec2(1.6, 1.); float push = uPoke * exp(-dot(dm, dm) * 60.);
        mv.xy += normalize(ndc - uMouse + 1e-4) * push * 1.1 * (.5 + seed.y);
        gl_Position = projectionMatrix * mv;
        float depth = max(-mv.z, .5);
        vDust = clamp(max(max(free_, (1. - in_) * out_), mix(lA, lB, in_)), 0., 1.);
        vSz = min(uSize * uDpr * (30. / depth) * mix(1., .8, vDust) * (.85 + seed.z * .3), 5. * uDpr);
        gl_PointSize = max(vSz, 1.);
        float zf = mix(mix(za, 0., out_), zb, in_);
        vA = clamp(.72 + zf * .45, .25, 1.);
        vAcc = mix(accOf(i0), accOf(i0 + 1), in_) * (1. - vDust);
      }`,
    fragmentShader: `
      uniform vec3 uInk, uAcc, uFar; uniform float uOp; varying float vA, vAcc, vSz, vDust;
      void main(){
        float sz = max(vSz, 1.), r = sz * .5, dpx = length(gl_PointCoord - .5) * sz;
        float a = clamp(r - dpx + .5, 0., 1.) * min(vSz, 1.);
        if (a < .01) discard;
        vec3 c = mix(mix(uFar, uInk, vA), uAcc, step(.5, vAcc));
        gl_FragColor = vec4(c, a * uOp * mix(mix(.45, .9, vA), .38, vDust));
        #include <colorspace_fragment>
      }`,
  });
  const pts = new THREE.Points(g, mat); pts.frustumCulled = false; pts.renderOrder = -1; scene.add(pts); // v2: drawn first, so cards in front cover it

  window.__dustU = uniforms; // QA hook (placement tuning)
  return {
    colours(m, dark) { uniforms.uInk.value.set(dark ? "#ece6da" : "#1c1f1d"); uniforms.uFar.value.set(dark ? "#6a665e" : "#a39e92"); uniforms.uAcc.value.set(m.acc); },
    layout(W, dpr, slots = []) {
      pts.visible = W >= 760; uniforms.uDpr.value = dpr;
      slots.forEach((q) => { if (!q) return; const i = q.i;
        uniforms.uLoose.value[i] = q.loose;
        if (!q.loose) PLACE[i].set(q.x, q.y - i * DY, -i * DZ, q.scale); else PLACE[i].set(0, -2 - i * DY, -14 - i * DZ, 15); // no room: a wide soft drift far behind
      });
    },
    update(dt, t, P, ptr, RM, op = 1) {
      uniforms.uP.value = P; uniforms.uT.value = RM ? 0 : t; uniforms.uMotion.value = RM ? 0 : 1; uniforms.uOp.value = op;
      uniforms.uSway.value = RM ? 0 : Math.sin(t * 0.17) * 0.3;
      const on = ptr.seen && !RM; uniforms.uMouse.value.set(on ? (ptr.x / innerWidth) * 2 - 1 : 9, on ? 1 - (ptr.y / innerHeight) * 2 : 9);
      uniforms.uPoke.value += ((on ? 1 : 0) - uniforms.uPoke.value) * (1 - Math.exp(-5 * dt));
    },
  };
}
