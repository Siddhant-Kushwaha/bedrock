// SHATTER — the opening is the card itself, not an overlay drawn on top of it.
// 1. the card ripples out from where you clicked and twists toward you (vertex shader in cardMat),
// 2. it burns away from that point, and every burned pixel becomes a grain of dust with that pixel's
//    colour (the card shader and these grains share one "when does this pixel go" function, rel()),
// 3. the grains peel into a tornado around the card's axis that spins faster and tightens while the camera
//    pushes in and the neighbouring cards are blown back,
// 4. the tornado bursts toward you; at that moment a few thousand grains' screen positions are handed to the
//    page, where the same dust lands as the title.
// Closing runs it backwards: grains stream back and the card re-forms from its far edges to the click point.
//
// Speed: every grain's path is a closed-form function of time, evaluated on the GPU (no per-frame CPU work);
// the same function runs in JS only for the ~2,600 grains handed to the page. Grains are prepared while you
// hover a card, so the click does not stall. Whole opening ≈ 1 s.
import * as THREE from "three";

export const REL_GLSL = `float relOf(vec2 uv, vec2 click, vec2 size){ float m = max(size.x, size.y); vec2 d = (uv - click) * size / m;
  float n = .5 + .5 * sin(uv.x * 31.7 + sin(uv.y * 23.3) * 2.3) * sin(uv.y * 27.1 + sin(uv.x * 19.9) * 1.7); return length(d) + .22 * n; }`;
const relOf = (u, v, cu, cv, sx, sy) => {
  const m = Math.max(sx, sy), dx = (u - cu) * sx / m, dy = (v - cv) * sy / m;
  const n = 0.5 + 0.5 * Math.sin(u * 31.7 + Math.sin(v * 23.3) * 2.3) * Math.sin(v * 27.1 + Math.sin(u * 19.9) * 1.7);
  return Math.hypot(dx, dy) + 0.22 * n;
};
const sm = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
const ease = (p) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);

// timeline (seconds)
const T_BURN = 0.06, BURN_SPEED = 3.6, T_BURST = 0.62, T_END = 1.05; // open
const R_BURN = 0.12, R_SPEED = 3.2;                                     // close
const HAND_TB = 0.09; // how far into the burst the page's dust picks the grains up
const f3 = (x) => x.toFixed(3);

// the tornado path; identical in GLSL (below) and JS (for the hand-off sample)
const MOTION_GLSL = `
uniform vec3 uC; uniform vec2 uWH; uniform float uT;
float ease3(float p){ return p < .5 ? 4. * p * p * p : 1. - pow(-2. * p + 2., 3.) / 2.; }
vec3 orbitAt(vec3 P0, float rel, vec4 sd, float T){
  float spd = .75 + .6 * sd.y, a = max(0., T - (${f3(T_BURN)} + rel / ${f3(BURN_SPEED)}));
  float G = smoothstep(.18, .58, T), ox = P0.x - uC.x;
  float th = (ox >= 0. ? 0. : 3.14159) + spd * (4. * a + 22. * a * a);
  float y0 = P0.y - uC.y, y = y0 + uWH.y * spd * (.3 * a + 1.6 * a * a);
  float yN = clamp((y + uWH.y * .5) / uWH.y, 0., 1.);
  float Rt = uWH.x * .62 * (.1 + 1.3 * pow(yN, 1.25)) * (1. - .35 * G) * (.85 + .3 * spd);
  float r = mix(abs(ox), Rt, 1. - exp(-7. * a));
  float lean = sin(T * 6. + y * .45) * .9 * G * (.3 + yN);
  vec3 orb = uC + vec3(cos(th) * r + lean, y + sin(th * 3. + sd.x * 40.) * .05, sin(th) * r);
  float b = ease3(min(1., a / .26));
  return mix(P0, orb, b) + vec3(0., 0., sin(3.14159 * b) * .5);
}`;
function orbitAtJS(P0x, P0y, P0z, rel, s0, s1, T, C, W, H) {
  const spd = 0.75 + 0.6 * s1, a = Math.max(0, T - (T_BURN + rel / BURN_SPEED));
  const G = sm(0.18, 0.58, T), ox = P0x - C.x;
  const th = (ox >= 0 ? 0 : 3.14159) + spd * (4 * a + 22 * a * a);
  const y0 = P0y - C.y, y = y0 + H * spd * (0.3 * a + 1.6 * a * a);
  const yN = Math.min(1, Math.max(0, (y + H * 0.5) / H));
  const Rt = W * 0.62 * (0.1 + 1.3 * Math.pow(yN, 1.25)) * (1 - 0.35 * G) * (0.85 + 0.3 * spd);
  const r = Math.abs(ox) + (Rt - Math.abs(ox)) * (1 - Math.exp(-7 * a));
  const lean = Math.sin(T * 6 + y * 0.45) * 0.9 * G * (0.3 + yN);
  const b = ease(Math.min(1, a / 0.26));
  const qx = C.x + Math.cos(th) * r + lean, qy = C.y + y + Math.sin(th * 3 + s0 * 40) * 0.05, qz = C.z + Math.sin(th) * r;
  return [P0x + (qx - P0x) * b, P0y + (qy - P0y) * b, P0z + (qz - P0z) * b + Math.sin(3.14159 * b) * 0.5];
}

export function createShatter(scene, camera, renderer) {
  const st = { phase: "idle", T: 0, veil: 0, push: 0, blast: 0, warp: 0, face: null, layer: -1, cx: 0, C: new THREE.Vector3(), camTo: new THREE.Vector3(), shake: 0 };
  const cache = new WeakMap(); // face → prepared grains
  let pts = null, A = null;
  // the page arrives INSIDE the scene, under the grains (renderOrder 49 < 50): the burst stays visible over it.
  // Colour is the raw sRGB page colour, written without conversion, so it hands over to the DOM page with no step.
  const veil = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, depthTest: false, uniforms: { uCol: { value: new THREE.Vector3() }, uA: { value: 0 } },
    vertexShader: `void main(){ gl_Position = vec4(position.xy, 0., 1.); }`,
    fragmentShader: `uniform vec3 uCol; uniform float uA; void main(){ gl_FragColor = vec4(uCol, uA); }`,
  }));
  veil.frustumCulled = false; veil.renderOrder = 49;
  const setVeil = (a) => { st.veil = a; veil.material.uniforms.uA.value = a; if (a > 0.001) { if (!veil.parent) scene.add(veil); } else if (veil.parent) scene.remove(veil); };
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, depthTest: false,
    uniforms: { uPx: { value: 1 }, uTime: { value: 0 }, uAcc: { value: new THREE.Color() }, uLight: { value: 0 }, uMode: { value: 0 },
      uC: { value: new THREE.Vector3() }, uWH: { value: new THREE.Vector2(1, 1) }, uT: { value: 0 }, uCamB: { value: new THREE.Vector3() }, uRelMax: { value: 1.5 } },
    vertexShader: `attribute vec3 aCol; attribute float aRel, aGlint; attribute vec4 aSeed;
      uniform float uPx, uTime, uMode, uRelMax; uniform vec3 uCamB; varying vec3 vCol; varying float vA, vG;
      ${MOTION_GLSL}
      void main(){
        vec3 P0 = position, p; float al;
        if (uMode < .5) { // open
          float tR = ${f3(T_BURN)} + aRel / ${f3(BURN_SPEED)};
          if (uT < ${f3(T_BURST)}) { p = orbitAt(P0, aRel, aSeed, uT); al = uT < tR ? 0. : 1.; }
          else {
            vec3 pB = orbitAt(P0, aRel, aSeed, ${f3(T_BURST)});
            vec3 dr = pB - uC; dr.y = 0.; dr = normalize(dr + vec3(1e-4)); vec3 tc = normalize(uCamB - pB);
            vec3 v = dr * (6. + 14. * aSeed.z) + tc * (9. + 24. * aSeed.w); v.y += (fract(aSeed.x * 37.1) - .3) * 9.;
            float tb = uT - ${f3(T_BURST)}, k = 3.2; p = pB + v * (1. - exp(-k * tb)) / k;
            al = max(0., 1. - tb / ${f3(T_END - T_BURST)});
          }
        } else { // close: grains stream back; each arrives as its pixel re-forms
          float ta = ${f3(R_BURN)} + (uRelMax - aRel) / ${f3(R_SPEED)}, ts = max(0., ta - .42);
          float pr = clamp((uT - ts) / max(.05, ta - ts), 0., 1.);
          float a1 = aSeed.y * 6.283, r1 = 4. + 10. * aSeed.z;
          vec3 S = uC + vec3(cos(a1) * r1, sin(a1) * r1 * .6, (uCamB.z - uC.z) * (.35 + .4 * aSeed.x));
          float e = ease3(pr), ang = aSeed.w * 6.283 + pr * 7., sw = (1. - e) * 1.6;
          p = mix(S, P0, e) + vec3(cos(ang) * sw, 0., sin(ang) * sw);
          al = pr >= 1. ? 0. : min(1., uT * 6.) * (.35 + .65 * e);
        }
        vec4 mv = modelViewMatrix * vec4(p, 1.); float tw = .5 + .5 * sin(uTime * 9. + aSeed.x * 40.);
        vCol = aCol; vA = al; vG = aGlint * (.4 + .6 * tw);
        gl_PointSize = uPx * (2.3 + vG * 7.) * (30. / max(-mv.z, 1.)); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform vec3 uAcc; uniform float uLight; varying vec3 vCol; varying float vA, vG;
      void main(){ if (vA < .01) discard; vec2 q = gl_PointCoord - .5; float r = length(q);
        float a = smoothstep(.5, .15, r);
        if (vG > .01) { float star = max(smoothstep(.06, 0., abs(q.x)) * smoothstep(.5, .0, abs(q.y)), smoothstep(.06, 0., abs(q.y)) * smoothstep(.5, .0, abs(q.x))); a = max(smoothstep(.22, .0, r), star); }
        vec3 c = mix(vCol, uAcc * (1. + .6 * (1. - uLight)), clamp(vG * 1.4, 0., 1.));
        if (a * vA < .01) discard; gl_FragColor = vec4(c, a * vA); }`,
  });

  // prepare a card's grains (positions in the card's world pose, colours from its own texture)
  function prepare(face, w, h, m, dark) {
    let A0 = cache.get(face); if (A0) return A0;
    const img = face.material.uniforms.map.value.image, cw = img.width, ch = img.height;
    const px = img.getContext("2d").getImageData(0, 0, cw, ch).data;
    const nx = innerWidth < 760 ? 84 : 112, ny = Math.round(nx * h / w), N = nx * ny;
    const P0 = new Float32Array(N * 3), col = new Float32Array(N * 3), uv = new Float32Array(N * 2), rel = new Float32Array(N), glint = new Float32Array(N), seed = new Float32Array(N * 4);
    const ink = new THREE.Color(m.ink), white = new THREE.Color(1, 1, 1), c = new THREE.Color(), v = new THREE.Vector3();
    face.updateMatrixWorld(true);
    let k = 0;
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++, k++) {
      const u = (i + 0.5 + (Math.random() - 0.5) * 0.6) / nx, vv = (j + 0.5 + (Math.random() - 0.5) * 0.6) / ny;
      v.set((u - 0.5) * w, (vv - 0.5) * h, 0.02); face.localToWorld(v); P0[k * 3] = v.x; P0[k * 3 + 1] = v.y; P0[k * 3 + 2] = v.z;
      uv[k * 2] = u; uv[k * 2 + 1] = vv;
      const o = (Math.min(ch - 1, Math.floor((1 - vv) * ch)) * cw + Math.min(cw - 1, Math.floor(u * cw))) * 4;
      c.setRGB(px[o] / 255, px[o + 1] / 255, px[o + 2] / 255, THREE.SRGBColorSpace);
      if (dark) c.lerp(white, 0.12); else c.lerp(ink, 0.32);
      col[k * 3] = c.r; col[k * 3 + 1] = c.g; col[k * 3 + 2] = c.b;
      glint[k] = Math.random() < 0.05 ? 1 : 0;
      seed[k * 4] = Math.random(); seed[k * 4 + 1] = Math.random(); seed[k * 4 + 2] = Math.random(); seed[k * 4 + 3] = Math.random();
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(P0, 3));
    geo.setAttribute("aCol", new THREE.BufferAttribute(col, 3));
    geo.setAttribute("aRel", new THREE.BufferAttribute(rel, 1));
    geo.setAttribute("aGlint", new THREE.BufferAttribute(glint, 1)); geo.setAttribute("aSeed", new THREE.BufferAttribute(seed, 4));
    const sc = new THREE.Vector3(); face.getWorldScale(sc);
    A0 = { N, P0, uv, rel, seed, geo, W: w * sc.x, H: h * sc.y, relMax: 0 };
    cache.set(face, A0); return A0;
  }
  // called while a card is hovered, in idle time, so the click is instant.
  // The card's pose changes with hover lift / ring position, so a cached pose is refreshed at click (cheap).
  let pending = null;
  function warm(face, w, h, m, dark) {
    if (!face || cache.has(face) || pending === face) return; pending = face;
    (window.requestIdleCallback || ((f) => setTimeout(f, 30)))(() => { pending = null; if (face.parent) prepare(face, w, h, m, dark); });
  }
  function repose(A0, face, w, h) { // put the grains where the card is right now
    const v = new THREE.Vector3(); face.updateMatrixWorld(true);
    for (let k = 0; k < A0.N; k++) { v.set((A0.uv[k * 2] - 0.5) * w, (A0.uv[k * 2 + 1] - 0.5) * h, 0.02); face.localToWorld(v); A0.P0[k * 3] = v.x; A0.P0[k * 3 + 1] = v.y; A0.P0[k * 3 + 2] = v.z; }
    A0.geo.attributes.position.needsUpdate = true;
    const sc = new THREE.Vector3(); face.getWorldScale(sc); A0.W = w * sc.x; A0.H = h * sc.y;
  }

  function attach(A0, m, dark) {
    if (pts) scene.remove(pts);
    pts = new THREE.Points(A0.geo, mat); pts.frustumCulled = false; pts.renderOrder = 50; scene.add(pts);
    mat.blending = dark ? THREE.AdditiveBlending : THREE.NormalBlending; mat.uniforms.uLight.value = dark ? 0 : 1; mat.uniforms.uAcc.value.set(m.acc);
    mat.uniforms.uPx.value = renderer.getPixelRatio() * (innerHeight / 900);
    mat.uniforms.uC.value.copy(st.C); mat.uniforms.uWH.value.set(A0.W, A0.H); mat.uniforms.uRelMax.value = A0.relMax;
  }

  // open: card → dust → tornado → burst; onHandoff(screenPoints) fires at the burst
  function play({ face, w, h, uv, layer, groupX, m, dark }, onHandoff) {
    const fresh = !cache.has(face);
    A = prepare(face, w, h, m, dark); if (!fresh) repose(A, face, w, h);
    let relMax = 0; for (let k = 0; k < A.N; k++) { const r = relOf(A.uv[k * 2], A.uv[k * 2 + 1], uv.x, uv.y, w, h); A.rel[k] = r; if (r > relMax) relMax = r; }
    A.relMax = relMax; A.geo.attributes.aRel.needsUpdate = true; A.handed = false;
    face.getWorldPosition(st.C);
    Object.assign(st, { phase: "open", T: 0, face, layer, cx: groupX, onHandoff, w, h });
    st.camTo.copy(st.C).add(new THREE.Vector3(0, 0.4, 11));
    attach(A, m, dark); mat.uniforms.uMode.value = 0; mat.uniforms.uT.value = 0;
    const U = face.material.uniforms; U.uClick.value.copy(uv); U.uBurn.value = -1;
  }
  // close: the dust streams back and the card re-forms
  function reverse() {
    if (!st.face || !A || st.phase === "close") return false;
    if (!st.face.parent) { st.phase = "idle"; st.face = null; st.blast = st.push = 0; setVeil(0); return false; }
    if (!pts.parent) scene.add(pts);
    mat.uniforms.uMode.value = 1; mat.uniforms.uT.value = 0; mat.uniforms.uCamB.value.copy(camera.position);
    Object.assign(st, { phase: "close", T: 0 }); setVeil(0);
    return true;
  }

  function update(dt, now) {
    mat.uniforms.uTime.value = now;
    if (st.phase === "idle" || st.phase === "held") return st;
    st.T += dt; const T = st.T, U = st.face.material.uniforms;
    U.uTime.value = now; mat.uniforms.uT.value = T;
    if (st.phase === "open") {
      st.warp = sm(0, 0.12, T) * (1 - sm(0.35, 0.6, T));
      U.uBurn.value = T < T_BURN ? -1 : (T - T_BURN) * BURN_SPEED; U.uWarp.value = st.warp;
      st.blast = sm(0.08, 0.45, T); st.push = sm(0.05, T_BURST, T) * 0.34 + sm(T_BURST, T_END, T) * 0.3;
      st.shake = T > T_BURST ? Math.max(0, 1 - (T - T_BURST) / 0.25) * 0.16 : sm(0.35, 0.6, T) * 0.04;
      setVeil(sm(T_BURST - 0.06, T_END - 0.05, T));
      if (T >= T_BURST && !A.handed) {
        A.handed = true; mat.uniforms.uCamB.value.copy(camera.position);
        const out = [], v = new THREE.Vector3(), step = Math.max(1, Math.floor(A.N / 2600));
        for (let k = 0; k < A.N; k += step) {
          const p = orbitAtJS(A.P0[k * 3], A.P0[k * 3 + 1], A.P0[k * 3 + 2], A.rel[k], A.seed[k * 4], A.seed[k * 4 + 1], T_BURST, st.C, A.W, A.H);
          // hand over where the grain will be a moment into the burst (same formula as the shader), so the page's
          // dust starts out already spread across the screen instead of as a ghost of the tornado
          const s0 = A.seed[k * 4], s2 = A.seed[k * 4 + 2], s3 = A.seed[k * 4 + 3];
          let dx = p[0] - st.C.x, dz = p[2] - st.C.z; const dl = Math.hypot(dx, dz) || 1e-4; dx /= dl; dz /= dl;
          const cx = camera.position.x - p[0], cy = camera.position.y - p[1], cz = camera.position.z - p[2], cl = Math.hypot(cx, cy, cz) || 1;
          const a1 = 6 + 14 * s2, a2 = 9 + 24 * s3, vy = cy / cl * a2 + ((s0 * 37.1) % 1 - 0.3) * 9, f = (1 - Math.exp(-3.2 * HAND_TB)) / 3.2;
          v.set(p[0] + (dx * a1 + cx / cl * a2) * f, p[1] + vy * f, p[2] + (dz * a1 + cz / cl * a2) * f).project(camera);
          if (v.z > 1) continue;
          if (Math.abs(v.x) < 1.6 && Math.abs(v.y) < 1.6) out.push({ x: (v.x + 1) / 2 * innerWidth, y: (1 - v.y) / 2 * innerHeight });
        }
        st.onHandoff && st.onHandoff(out);
      }
      if (T > T_END) { st.phase = "held"; U.uBurn.value = 9; U.uWarp.value = 0; scene.remove(pts); setVeil(1); }
    } else if (st.phase === "close") {
      U.uBurn.value = T < R_BURN ? 9 : A.relMax - (T - R_BURN) * R_SPEED;
      const doneAt = R_BURN + A.relMax / R_SPEED;
      st.blast = 1 - sm(0.1, 0.65, T); st.push = (1 - sm(0, 0.6, T)) * 0.64; st.shake = 0;
      st.warp = sm(doneAt - 0.15, doneAt, T) * (1 - sm(doneAt, doneAt + 0.4, T)) * 0.6; U.uWarp.value = st.warp;
      if (T > doneAt + 0.4) { st.phase = "idle"; U.uBurn.value = -1; U.uWarp.value = 0; st.blast = 0; st.push = 0; scene.remove(pts); st.face = null; }
    }
    return st;
  }
  // compile the grain shader up front, so the first click does not stall on it
  function prewarm() {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(3), 3)); g.setAttribute("aCol", new THREE.BufferAttribute(new Float32Array(3), 3));
    g.setAttribute("aRel", new THREE.BufferAttribute(new Float32Array(1), 1)); g.setAttribute("aGlint", new THREE.BufferAttribute(new Float32Array(1), 1)); g.setAttribute("aSeed", new THREE.BufferAttribute(new Float32Array(4), 4));
    const p = new THREE.Points(g, mat); p.frustumCulled = false; scene.add(p); renderer.compile(scene, camera); scene.remove(p); g.dispose();
  }
  // the page colour as a hex string (what the DOM uses), turned into raw sRGB numbers
  function veilColour(hex) { const n = parseInt(hex.replace("#", ""), 16); veil.material.uniforms.uCol.value.set((n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255); }
  return { st, play, reverse, veilColour, update, warm, prewarm, get busy() { return st.phase === "open" || st.phase === "close"; } };
}
