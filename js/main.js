// BEDROCK — AI infra, from the surface down. The Descent's dive, five depths:
// Today (the next read, one bar per lesson) → Path (the curriculum, a ring) → Shelf (the reading lane) →
// Wire (last week's news; what you open leaves) → Bedrock (what you now own).
// Data: data/path.json, data/lessons/<id>.json, data/shelf.json, data/news.json.
import * as THREE from "three";
import { createDust } from "./dust.js";
import { heroDust } from "./herodust.js";
import { createShatter, REL_GLSL } from "./shatter.js";
import { setPlan, dayState, dueCards, renderReview, nextInPlan, reviewedToday, PLAN } from "./plan.js";
import { renderLesson, minutes as lessonMinutes } from "./lesson.js";
import { store } from "./store.js";

const $ = (s, r = document) => r.querySelector(s);
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const sm = (t) => t * t * (3 - 2 * t);
const damp = (k, dt) => 1 - Math.exp(-k * dt);
const RM = matchMedia("(prefers-reduced-motion: reduce)").matches;
const HOVER = matchMedia("(hover: hover)").matches;
const N = 5, LAYERS = ["Today", "Path", "Shelf", "Wire", "Bedrock"];
let PATH = { parts: [], lessons: [] }, SHELF = [], NEWS = [], lessons = [], shelf = [], articles = [];
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const fmtDate = (s) => { const d = new Date(s); return isNaN(d) ? "" : d.toLocaleDateString("en-GB", { day: "numeric", month: "short" }); };
history.scrollRestoration = "manual";

/* ------------------------------------------------------------------ mode */
const MODES = {
  light: { top: "#ece7dd", bottom: "#d9d2c4", ink: "#1f2421", ink2: "#6b6f69", ink3: "#a29f97", line: "#cfc8ba", acc: "#df573a", paper: "#f6f2ea", bar0: "#d6cfc1", bar1: "#5d625c", mote: "#1f2421", sun: 2.4, sky: 1.5 },
  dark: { top: "#1c1c1f", bottom: "#0d0d0f", ink: "#ece6da", ink2: "#9a968d", ink3: "#64625d", line: "#34343a", acc: "#ef6a4c", paper: "#26262a", bar0: "#2b2b30", bar1: "#cfc8ba", mote: "#ece6da", sun: 2.0, sky: 0.9 },
};
let mode = new URLSearchParams(location.search).get("mode") || localStorage.getItem("bedrock-mode") || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
const M = () => MODES[mode];
document.documentElement.dataset.mode = mode;

/* ------------------------------------------------------------------ renderer + scene */
const canvas = $(".stage");
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xffffff, 34, 150);
const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 400);
const DZ = 70, DY = 9, VIEW = 30;
const layerPos = (i) => new THREE.Vector3(0, -i * DY, -i * DZ);
const FOG = { color: { value: new THREE.Color() }, near: { value: 34 }, far: { value: 150 } };
const hemi = new THREE.HemisphereLight(0xffffff, 0x888888, 1.5); scene.add(hemi);
const dust = createDust(scene, { DZ, DY, count: 48000 });
const shatter = createShatter(scene, camera, renderer), SX = shatter.st;

const COMMON_VS = `varying vec2 vUv; varying float vDepth;
void main(){ vUv = uv; vec4 mv = modelViewMatrix * vec4(position, 1.0); vDepth = -mv.z; gl_Position = projectionMatrix * mv; }`;
const FOG_FS = `uniform vec3 fogColor; uniform float fogNear, fogFar; varying float vDepth;
vec3 fogit(vec3 c){ return mix(c, fogColor, smoothstep(fogNear, fogFar, vDepth)); }
float rrect(vec2 p, vec2 b, float r){ vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }`;
const fogU = () => ({ fogColor: FOG.color, fogNear: FOG.near, fogFar: FOG.far });
const END = "\n#include <colorspace_fragment>\n";

// a rounded card that shows a canvas texture (work slabs, writing sheets)
function cardMat(w, h, r, map) {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { map: { value: map }, size: { value: new THREE.Vector2(w, h) }, r: { value: r }, opacity: { value: 1 }, glow: { value: 0 }, acc: { value: new THREE.Color() },
      uBurn: { value: -1 }, uClick: { value: new THREE.Vector2(.5, .5) }, uWarp: { value: 0 }, uTime: { value: 0 }, ...fogU() },
    // the card can ripple out from a point and twist toward you (the opening bends the real card)
    vertexShader: `uniform float uWarp, uTime; uniform vec2 uClick, size; varying vec2 vUv; varying float vDepth;
      void main(){ vUv = uv; vec3 p = position;
        if (uWarp > .001) { float d = length((uv - uClick) * size);
          p.z += uWarp * (.7 * exp(-d * d * .1) + .22 * sin(d * 2.4 - uTime * 15.) * exp(-d * .22));
          float tw = uWarp * .45 * (uv.y - .5); float cs = cos(tw), sn = sin(tw); p.xz = mat2(cs, -sn, sn, cs) * p.xz; }
        vec4 mv = modelViewMatrix * vec4(p, 1.0); vDepth = -mv.z; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform sampler2D map; uniform vec2 size, uClick; uniform float r, opacity, glow, uBurn; uniform vec3 acc; varying vec2 vUv; ${FOG_FS} ${REL_GLSL}
    void main(){ vec2 p = (vUv - .5) * size; float d = rrect(p, size * .5, r); float a = 1. - smoothstep(-.02, .02, d);
      float edge = 1. - smoothstep(0., .05, abs(d + .03));
      vec3 c = texture2D(map, vUv).rgb; c = mix(c, acc, edge * glow * .9);
      if (uBurn > -.5) { float e = relOf(vUv, uClick, size) - uBurn; if (e < 0.) discard; float emb = 1. - smoothstep(0., .026, e); c = mix(c, acc * 1.35, emb * .95); }
      gl_FragColor = vec4(fogit(c), a * opacity); ${END} }`,
  });
}
function shadowMat(w, h, soft) {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { size: { value: new THREE.Vector2(w, h) }, soft: { value: soft }, opacity: { value: 1 }, k: { value: 0.22 }, ink: { value: new THREE.Color() }, ...fogU() },
    vertexShader: COMMON_VS,
    fragmentShader: `uniform vec2 size; uniform float soft, opacity, k; uniform vec3 ink; varying vec2 vUv; ${FOG_FS}
    void main(){ vec2 p = (vUv - .5) * (size + soft * 2.); float d = rrect(p, size * .5, .3); float a = 1. - smoothstep(-soft * .3, soft, d);
      gl_FragColor = vec4(ink, a * k * opacity * (1. - smoothstep(fogNear, fogFar, vDepth))); ${END} }`,
  });
}
const shadow = (w, h, soft, k = 0.22) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w + soft * 2, h + soft * 2), shadowMat(w, h, soft)); m.material.uniforms.k.value = k; m.userData.isShadow = true; return m; };
const L = [];
for (let i = 0; i < N; i++) { const g = new THREE.Group(); g.position.copy(layerPos(i)); scene.add(g); L.push(g); }

/* text on canvas, wrapped */
function wrap(g, text, x, y, maxW, lh, maxLines = 99) {
  const words = String(text).split(/\s+/); let line = "", n = 0;
  for (const w of words) {
    const t = line ? line + " " + w : w;
    if (g.measureText(t).width > maxW && line) { if (n === maxLines - 1) { g.fillText(line.replace(/[\s,.;:]*$/, "") + "…", x, y); return y + lh; } g.fillText(line, x, y); y += lh; n++; line = w; } else line = t;
  }
  if (line) { g.fillText(line, x, y); y += lh; }
  return y;
}
const tex = (c) => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };

/* ================================================================== L0 TODAY: one bar per lesson, in path order; tall = owned, the next read glows */
const sun = new THREE.DirectionalLight(0xffffff, 2.4); sun.position.set(-8, 14, 10); sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -20, right: 20, top: 9, bottom: -9, near: 1, far: 60 }); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.02;
L[0].add(sun); L[0].add(sun.target);
const year = new THREE.Group(); L[0].add(year); year.position.set(0, 0.9, 0); year.rotation.x = 0.62;
const CELL = 0.62, BAR = 0.48;
let days = [], bars = null, barH = [], barLift = [], floor = null, todayIdx = -1, maxDay = 1;
const barMat = new THREE.MeshStandardMaterial({ roughness: 0.62, metalness: 0.0 });
const dummy = new THREE.Object3D(), col = new THREE.Color();
function buildYear(data) {
  days = data.days; maxDay = Math.max(1, ...days.map((d) => d[1]));
  if (bars) { year.remove(bars); year.remove(floor); bars = null; barH.length = 0; barLift.length = 0; }
  const n = days.length, first = 0;
  bars = new THREE.InstancedMesh(new THREE.BoxGeometry(BAR, 1, BAR), barMat, n);
  bars.castShadow = true; bars.receiveShadow = true;
  bars.userData.cells = [];
  const ROWS = 4, weeks = Math.ceil((n + first) / ROWS), W = weeks * CELL;
  days.forEach((d, i) => {
    const k = i + first, wk = Math.floor(k / ROWS), dow = k % ROWS;
    bars.userData.cells.push([-W / 2 + wk * CELL + CELL / 2, (dow - 1.5) * CELL]);
    barH.push(0.06 + Math.pow(d[1] / maxDay, 0.45) * 3.0); barLift.push(0);
  });
  todayIdx = data.next;
  year.add(bars);
  floor = new THREE.Mesh(new THREE.PlaneGeometry(W + 3, ROWS * CELL + 3), new THREE.ShadowMaterial({ opacity: 0.16 }));
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; year.add(floor);
  colourYear(); placeBars(1, 0);

}
function colourYear() {
  if (!bars) return; const m = M(), a = new THREE.Color(m.bar0), b = new THREE.Color(m.bar1), acc = new THREE.Color(m.acc);
  days.forEach((d, i) => { col.copy(a).lerp(b, d[1] ? 0.25 + 0.75 * Math.pow(d[1] / maxDay, 0.5) : 0); if (i === todayIdx) col.copy(acc); bars.setColorAt(i, col); });
  bars.instanceColor.needsUpdate = true;
}
let rise = 0;
function placeBars(rk, t) {
  const cells = bars.userData.cells;
  for (let i = 0; i < cells.length; i++) {
    const [x, z] = cells[i];
    const wave = RM ? 0 : Math.sin(t * 1.3 - x * 0.35) * 0.04;
    const h = Math.max(0.02, barH[i] * clamp(rk * 1.6 - (x / 30 + 0.5) * 0.6) + barLift[i] + wave * barH[i]);
    dummy.position.set(x, h / 2, z); dummy.scale.set(1, h, 1); dummy.updateMatrix(); bars.setMatrixAt(i, dummy.matrix);
  }
  bars.instanceMatrix.needsUpdate = true;
}
const STATE = (l) => (store.owned(l.id) ? 3 : store.isRead(l.id) ? 2.2 : l.status === "ready" ? 1 : 0.35);
// the path walks core lessons only; deep dives are optional and offered from the lesson they deepen
const isCore = (l) => l.track === "core", isSys = (l) => l.track === "systems", isEv = (l) => l.track === "evals";
const EVALS = "e00-evals-book";
// two lanes: AI infra (core lessons; deep dives hang off them) and Systems & architecture
let LANE = localStorage.getItem("bedrock-lane") === "sys" ? "sys" : "ai";
const inLane = (l, lane = LANE) => (lane === "sys" ? isSys(l) : lane === "evals" ? isEv(l) : isCore(l));
const laneOf = (l) => (isSys(l) ? "sys" : isEv(l) ? "evals" : "ai");
let coreLessons = [], sysLessons = [];
const laneLessons = () => (LANE === "sys" ? sysLessons : coreLessons);
const nextLesson = (lane = LANE) => { const ls = lessons.filter((l) => inLane(l, lane)); return ls.find((l) => l.status === "ready" && !store.owned(l.id) && !store.isRead(l.id)) || ls.find((l) => l.status === "ready" && !store.owned(l.id)) || ls.find((l) => !store.owned(l.id)) || ls[0]; };
const coreCounts = (lane = "ai") => { const core = lessons.filter((l) => inLane(l, lane)); return { core: core.length, ready: core.filter((l) => l.status === "ready").length, owned: core.filter((l) => store.owned(l.id)).length }; };
const lessonLabel = (l) => (isEv(l) ? (l.num === "E" ? "The Evals Book · ten short chapters" : `The Evals Book · chapter ${l.num.slice(1)} of 10`) : isCore(l) ? `Part ${(PATH.parts.find((p) => p.id === l.part) || {}).num} · Lesson ${l.num}` : isSys(l) ? `Systems & architecture · ${l.num}` : `Deep dive · ${l.num} · optional`);
function pathBars() { const nx = nextLesson(), ls = laneLessons(); return { days: ls.map((l) => [l.id, STATE(l)]), next: ls.indexOf(nx) }; }

/* ================================================================== L1 PATH + L2 SHELF: rings of cards that open a full page */
// one wall per layer; every card opens its case study / project page in the reader
const WALLS = [
  { layer: 1, items: () => laneLessons(), cols: [6, 2], tw: 5.3, ch: 820, float: true, ring: true, scaleM: 1.0, dx: 0, dy: -2.6 },
  { layer: 2, items: () => shelf, cols: [5, 3], tw: 6.6, ring: true, scaleM: 1.0, dx: 0, dy: -2.4 },
];
const tiles = [];
function drawTile(x) {
  const m = M(), H = x.stat ? 820 : 460, c = document.createElement("canvas"); c.width = 640; c.height = H; const g = c.getContext("2d");
  g.fillStyle = m.paper; g.fillRect(0, 0, 640, H);
  const im = x.img && SHOT_IMG.get(x.img);
  let y0 = 64;
  if (x.stat) { // a work case study as a floating sheet: what it is, and the one number that says why it matters
    // v2: type sized to be read on screen (the card shows at roughly half its canvas size)
    g.fillStyle = m.acc; g.font = '600 22px "JetBrains Mono"'; g.fillText(x.kind.split("·")[0].trim().toUpperCase(), 48, 84);
    g.fillStyle = m.ink; g.font = '400 74px "Fraunces"'; let y = wrap(g, x.title, 44, 190, 560, 78, 2);
    g.fillStyle = m.ink2; g.font = '400 33px "Inter Tight"'; wrap(g, x.line, 48, y + 24, 548, 44, 3);
    g.fillStyle = m.line; g.fillRect(48, 548, 544, 2);
    g.fillStyle = x.status && x.status !== "ready" ? m.ink3 : m.acc; let fs = 86; g.font = `400 ${fs}px "Fraunces"`; while (g.measureText(x.stat[0]).width > 548 && fs > 44) { fs -= 4; g.font = `400 ${fs}px "Fraunces"`; }
    g.fillText(x.stat[0], 44, 648);
    g.fillStyle = m.ink2; g.font = '400 27px "Inter Tight"'; wrap(g, x.stat[1], 48, 696, 548, 34, 2);
    g.fillStyle = x.status === "ready" ? m.ink : m.ink3; g.font = '600 20px "JetBrains Mono"'; g.fillText(x.cta || "READ  →", 48, 790);
    if (x.done) { g.fillStyle = m.acc; g.beginPath(); g.arc(578, 78, 14, 0, 7); g.fill(); g.fillStyle = m.paper; g.font = '700 18px "Inter Tight"'; g.fillText("✓", 570, 85); }
    return tex(c);
  }
  if (im) { // the screenshot fills the top, cropped to cover
    const h = 250, s = Math.max(640 / im.width, h / im.height), w2 = im.width * s, h2 = im.height * s;
    g.save(); g.beginPath(); g.rect(0, 0, 640, h); g.clip(); g.drawImage(im, (640 - w2) / 2, (h - h2) / 2, w2, h2); g.restore();
    g.fillStyle = m.line; g.fillRect(0, h, 640, 2); y0 = h + 62;
    g.fillStyle = m.ink; g.font = '400 46px "Fraunces"'; g.fillText(x.title, 40, y0);
    g.fillStyle = m.ink2; g.font = '400 27px "Inter Tight"'; wrap(g, x.line, 40, y0 + 44, 560, 34, 2);
  } else {
    // no screenshot: a large, faint italic initial fills the card so it never reads as empty
    g.save(); g.globalAlpha = 0.09; g.fillStyle = m.acc; g.font = 'italic 300 420px "Fraunces"'; g.textAlign = "right"; g.fillText(x.title[0], 628, 440); g.restore();
    g.fillStyle = m.acc; g.fillRect(40, 58, 40, 3);
    if (x.fame || x.kind) { g.font = '600 15px "JetBrains Mono"'; g.fillText((x.fame === "rising" ? "RISING" : x.kind === "classic" ? "CLASSIC" : String(x.kind || "").toUpperCase()).slice(0, 20), 96, 64); }
    // titles wrap to two lines; long ones step down a size first so a word is never cut mid-card
    let fs = 54; g.font = `400 ${fs}px "Fraunces"`;
    const words2 = String(x.title).split(/\s+/), fits = () => { let lines = 1, w = 0; for (const wd of words2) { const ww = g.measureText(wd + " ").width; if (w + ww > 566 && w > 0) { lines++; w = ww; } else w += ww; } return lines <= 2; };
    while (!fits() && fs > 38) { fs -= 4; g.font = `400 ${fs}px "Fraunces"`; }
    g.fillStyle = m.ink; const yT = wrap(g, x.title, 36, 128, 566, fs * 1.08, 2);
    g.fillStyle = m.ink2; g.font = '400 25px "Inter Tight"'; wrap(g, x.line, 40, Math.max(222, yT + 30), 540, 34, 3);
  }
  g.fillStyle = m.ink3; g.font = '500 16px "JetBrains Mono"'; g.fillText(`${String(x.group || "").toUpperCase()}${x.year ? "  ·  " + x.year.toUpperCase() : ""}`.slice(0, 52), 40, 432);
  return tex(c);
}
function buildWalls() {
  tiles.forEach((s) => s.group.removeFromParent()); tiles.length = 0;
  WALLS.forEach((W) => W.items().forEach((x, i) => {
    const tw = W.tw, th = tw * (W.ch || 460) / 640, group = new THREE.Group();
    const face = new THREE.Mesh(new THREE.PlaneGeometry(tw, th, 28, 36), cardMat(tw, th, 0.16 * tw / 4.4, drawTile(x)));
    const sh = shadow(tw, th, 0.8, 0.22); sh.position.set(0.18, -0.26, -0.25);
    group.add(sh, face); L[W.layer].add(group);
    tiles.push({ W, group, face, x, i, tw, th, lift: 0 });
  }));
}

/* ================================================================== L3 WIRE: last week's news as sheets; open one and it leaves the wire */
const SHW = 7, SHH = 9.18;
const sheets = [];
function drawSheet(a) {
  const m = M(), c = document.createElement("canvas"); c.width = 900; c.height = 1180; const g = c.getContext("2d");
  g.fillStyle = m.paper; g.fillRect(0, 0, 900, 1180);
  g.fillStyle = m.acc; g.font = '500 20px "JetBrains Mono"'; g.fillText(`${(a.source || "").toUpperCase().slice(0, 34)}  ·  ${fmtDate(a.date).toUpperCase()}`, 70, 104);
  g.fillStyle = m.ink; g.font = '300 62px "Fraunces"'; let y = wrap(g, a.title, 66, 200, 760, 72, 3);
  g.fillStyle = m.ink2; g.font = 'italic 300 30px "Fraunces"'; y = wrap(g, (a.tags || []).join(" · "), 70, y + 26, 760, 42, 2);
  g.fillStyle = m.acc; g.fillRect(70, y + 18, 54, 3);
  const paras = [a.summary || ""].filter(Boolean);
  g.fillStyle = m.ink; g.font = '400 26px "Fraunces"'; y += 86;
  for (const p of paras) { if (y > 1060) break; y = wrap(g, p, 70, y, 760, 40, Math.max(1, Math.floor((1110 - y) / 40))) + 18; }
  const fade = g.createLinearGradient(0, 960, 0, 1180); fade.addColorStop(0, m.paper + "00"); fade.addColorStop(1, m.paper); g.fillStyle = fade; g.fillRect(0, 960, 900, 220);
  return tex(c);
}
// the wire holds the best WIRE_MAX unread items of the week (each is a 3D sheet, so the ring stays light); read one and the next steps in
const WIRE_MAX = 20;
function wirePick() {
  const unread = NEWS.filter((x) => !store.isSeen(x.url));
  return unread.sort((a, b) => (b.score || 0) - (a.score || 0)).slice(0, WIRE_MAX).sort((a, b) => String(b.date).localeCompare(String(a.date)));
}
function wireLabel() {
  const left = NEWS.filter((x) => !store.isSeen(x.url)).length;
  $(".wire-n").textContent = !left ? "Nothing new. You're caught up." : left > articles.length ? `${left} unread from the last seven days; the best ${articles.length} are here. Open one and it leaves.` : `${left} from the last seven days. Open one and it leaves.`;
}
function buildWriting() {
  sheets.forEach((s) => s.group.removeFromParent()); sheets.length = 0;
  articles.forEach((a, i) => {
    const group = new THREE.Group();
    const face = new THREE.Mesh(new THREE.PlaneGeometry(SHW, SHH, 28, 36), cardMat(SHW, SHH, 0.12, drawSheet(a)));
    const sh = shadow(SHW, SHH, 1.0, 0.24); sh.position.set(0.25, -0.35, -0.3);
    group.add(sh, face); L[3].add(group);
    const n = articles.length, x = (i - (n - 1) / 2) * 8.2;
    sheets.push({ group, face, a, i, base: { x, y: -1.4, rz: (i - (n - 1) / 2) * -0.05 }, lift: 0 });
  });
}

/* ================================================================== L4 BEDROCK: one slab per part of the path; it thickens as you own its lessons */
const strata = [];
function buildRoots() {
  strata.forEach((s) => s.mesh.removeFromParent()); strata.length = 0;
  const byYear = {}; PATH.parts.forEach((p) => (byYear[p.id] = lessons.filter((l) => l.part === p.id && (isCore(l) || isSys(l) || isEv(l)))));
  const nDives = (id) => lessons.filter((l) => l.parent === id).length, refresher = lessons.filter((l) => l.part === "refresher");
  const years = PATH.parts.filter((p) => byYear[p.id].length).map((p) => p.id).reverse();
  const m = M();
  // 3D: one slab per year, thickness = how many public things I started that year; newest on top
  let y = 0;
  [...years].reverse().forEach((yr) => {
    const own = byYear[yr].filter((l) => store.owned(l.id)).length, h = 0.3 + own * 0.22 + byYear[yr].length * 0.03;
    const c = document.createElement("canvas"); c.width = 1200; c.height = Math.round(h * 100); const g = c.getContext("2d");
    g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.fillStyle = "#6b6f69"; g.textBaseline = "middle";
    const part = PATH.parts.find((p) => p.id === yr);
    g.font = '500 30px "JetBrains Mono"'; g.fillText(("PART " + part.num + " · " + part.title).toUpperCase().slice(0, 40), 40, c.height / 2); g.textAlign = "right"; g.font = '400 30px "Inter Tight"';
    g.fillText(`${own} / ${byYear[yr].length}`, 1160, c.height / 2);
    const side = new THREE.MeshStandardMaterial({ roughness: 0.8, color: m.bar0 }), front = new THREE.MeshStandardMaterial({ roughness: 0.8, color: m.bar0, map: tex(c) });
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(12, h, 5.2), [side, side, side, side, front, side]);
    mesh.castShadow = mesh.receiveShadow = true;
    y -= h / 2; mesh.position.set(9.5, 2.2 + y, -3); y -= h / 2 + 0.12; mesh.rotation.y = -0.5;
    L[4].add(mesh); strata.push({ mesh, yr, lift: 0 });
  });
  if (!L[4].userData.key) { const key = new THREE.DirectionalLight(0xffffff, 2); key.position.set(4, 10, 8); L[4].add(key); key.target.position.set(9, 0, -3); L[4].add(key.target); L[4].userData.key = key; }
  $(".strata").innerHTML = PATH.parts.filter((p) => byYear[p.id].length).map((p) => `${p.lane === "sys" ? `<p class="lane-h">Lane 2 · Systems &amp; architecture</p>` : p.lane === "evals" ? `<p class="lane-h">The Evals Book · ten short chapters</p>` : p.id === PATH.parts[0].id ? `<p class="lane-h">Lane 1 · AI infra</p>` : ""}<div class="yr" data-yr="${p.id}"><b>${p.num}</b><ul>${byYear[p.id].map((l) => `<li><a href="#lesson/${l.id}" data-lesson="${l.id}" class="${store.owned(l.id) ? "own" : store.isRead(l.id) ? "rd" : l.status === "ready" ? "" : "soon"}">${esc(l.title)}</a>${nDives(l.id) ? `<small class="dv-n">+${nDives(l.id)} optional deep dive${nDives(l.id) > 1 ? "s" : ""} inside</small>` : ""}</li>`).join("")}</ul></div>`).join("") +
    "";
  const c = coreCounts("ai"), dv = lessons.filter((l) => l.track === "dive" && l.status === "ready").length;
  const cs = coreCounts("sys"); $(".own-n").textContent = `AI infra: ${c.owned} of ${c.core} owned, ${c.ready} written · Systems: ${cs.owned} of ${cs.core} owned · ${dv} deep dives ready`;
}
document.addEventListener("click", (e) => {
  const r = e.target.closest("[data-review]"); if (r && r.dataset.review) { e.preventDefault(); openReview(); return; }
  const a = e.target.closest("[data-lesson]"); if (!a || !a.dataset.lesson) return; e.preventDefault(); openLesson(a.dataset.lesson);
});
async function openReview(origin) {
  const cards = DUE.length ? DUE : await dueCards(getLesson);
  if (!cards.length) { flash("Nothing to review right now. Cards from what you read today come back tomorrow."); return; }
  current && current.destroy();
  current = renderReview(cards, { onDone: () => { DUE = []; const ds = dayState(), nx = ds && ds.day.lessons.find((x) => !(store.isRead(x) || store.owned(x)) && (lessons.find((l) => l.id === x) || {}).status === "ready"); refreshProgress(); if (nx && !ds.finishedToday) { history.replaceState(null, "", location.pathname + location.search); openLesson(nx); } else closeReader(); }, open: (id) => { history.replaceState(null, "", location.pathname + location.search); openLesson(id); } });
  showReader(`Review · ${cards.length} question${cards.length === 1 ? "" : "s"}`, "Pull it back from memory", "Answer in your head first, then check. Honest marks decide when each question comes back.", current.el, "#review", origin, "reader--review");
}


/* ------------------------------------------------------------------ motes */
const MOTES = 700;
const moteGeo = new THREE.BufferGeometry();
{ const p = new Float32Array(MOTES * 3), s = new Float32Array(MOTES);
  for (let i = 0; i < MOTES; i++) { p[i * 3] = (Math.random() - 0.5) * 70; p[i * 3 + 1] = 12 - Math.random() * (DY * N + 30); p[i * 3 + 2] = 30 - Math.random() * (DZ * N + 20); s[i] = Math.random(); }
  moteGeo.setAttribute("position", new THREE.BufferAttribute(p, 3)); moteGeo.setAttribute("seed", new THREE.BufferAttribute(s, 1)); }
const moteMat = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false,
  uniforms: { time: { value: 0 }, color: { value: new THREE.Color() }, px: { value: 1 }, vel: { value: 0 }, ...fogU() },
  vertexShader: `attribute float seed; uniform float time, px, vel; varying float vDepth; varying float vA;
    void main(){ vec3 p = position; p.y += mod(time * (.25 + seed * .35) + seed * 40., 40.) - 20.; p.x += sin(time * .2 + seed * 30.) * .6;
      vec4 mv = modelViewMatrix * vec4(p, 1.); vDepth = -mv.z; vA = .25 + seed * .5;
      gl_PointSize = px * (1.2 + seed * 2.2) * (30. / max(vDepth, 1.)) * (1. + vel * 2.5); gl_Position = projectionMatrix * mv; }`,
  fragmentShader: `uniform vec3 color, fogColor; uniform float fogNear, fogFar; varying float vDepth; varying float vA;
    void main(){ vec2 q = gl_PointCoord - .5; float a = smoothstep(.5, .1, length(q)) * vA * (1. - smoothstep(fogNear * .9, fogFar, vDepth)) * smoothstep(1., 4., vDepth);
      gl_FragColor = vec4(color, a * .45); ${END} }`,
});
scene.add(new THREE.Points(moteGeo, moteMat));

/* ------------------------------------------------------------------ captions + gauge */
const caps = [...document.querySelectorAll(".cap")];
const stops = $(".gauge__stops");
stops.innerHTML = LAYERS.map((n, i) => `<li style="top:${(i / (N - 1)) * 100}%"><button type="button" data-i="${i}">${i ? "−" + i + " " : ""}${n}</button></li>`).join("");
stops.addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) go(+b.dataset.i); });
const tip = $(".tip"), nudge = $(".nudge"), ringNav = $(".ring"), ringT = $(".ring__t"), ringN = $(".ring__n"), ringBar = $(".ring__bar u");
$(".ring__prev").addEventListener("click", () => ringStep(+ringNav.dataset.l || 1, -1));
$(".ring__next").addEventListener("click", () => ringStep(+ringNav.dataset.l || 1, 1));

/* ------------------------------------------------------------------ scroll → depth */
let P = 0, Pg = 0, Pv = 0, idle = 0, tween = null, rest = 0;
const H = () => innerHeight;
addEventListener("scroll", () => { Pg = scrollY / H(); idle = 0; }, { passive: true });
function go(i, dur) {
  rest = i;
  const from = scrollY, to = i * H(), d = dur || Math.min(2600, 900 + Math.abs(to - from) / H() * 420);
  if (RM) { scrollTo(0, to); return; }
  tween = { from, to, t0: performance.now(), d };
}
$(".up").addEventListener("click", () => go(0, 3400));
$(".me").addEventListener("click", (e) => { e.preventDefault(); go(0, 3400); });

/* ------------------------------------------------------------------ pointer */
const ptr = { x: 0, y: 0, nx: 0, ny: 0, down: false, seen: false, moved: 0 };
const ray = new THREE.Raycaster(), v2 = new THREE.Vector2();
let opening = false;
// where a card sits on screen, so the opening can wrap around it
function screenRect(face, w, h) {
  const c = new THREE.Vector3(), sc = new THREE.Vector3(); face.getWorldPosition(c); face.getWorldScale(sc);
  const a = c.clone().project(camera), b = c.clone().add(new THREE.Vector3((w / 2) * sc.x, (h / 2) * sc.y, 0)).project(camera);
  return { x: (a.x + 1) / 2 * innerWidth, y: (1 - a.y) / 2 * innerHeight, w: Math.abs(b.x - a.x) * innerWidth, h: Math.abs(b.y - a.y) * innerHeight };
}
addEventListener("pointermove", (e) => { ptr.seen = true; ptr.x = e.clientX; ptr.y = e.clientY; ptr.nx = e.clientX / innerWidth - 0.5; ptr.ny = e.clientY / innerHeight - 0.5; });
addEventListener("pointerdown", (e) => { ptr.x = e.clientX; ptr.y = e.clientY; ptr.nx = e.clientX / innerWidth - 0.5; ptr.ny = e.clientY / innerHeight - 0.5; // a tap has no hover first
  if (e.target.closest("button, a, .reader")) return; ptr.down = true; ptr.moved = 0; ptr.sx = e.clientX; ptr.sy = e.clientY; });
addEventListener("pointerup", (e) => { ptr.down = false; ptr.moved = Math.hypot(e.clientX - (ptr.sx || 0), e.clientY - (ptr.sy || 0)); });
addEventListener("click", (e) => {
  if (e.target.closest("button, a, .reader")) return;
  if (ptr.moved > 6) return;
  const hit = pick();
  if (near0Click()) return;
  if (!hit || opening || shatter.busy) return;
  if (hit.kind === "sheet") { const s = sheets[hit.i], R = RING[3], dG = wrapD(s.i - R.goal, sheets.length); if (Math.abs(dG) > 0.5) { R.goal = Math.round(R.goal + Math.round(dG)); return; } }
  if (hit.kind === "tile" && tiles[hit.i].W.ring) { const s = tiles[hit.i], R = RING[s.W.layer], dG = wrapD(s.i - R.goal, s.W.items().length); if (Math.abs(dG) > 0.5) { R.goal = Math.round(R.goal + Math.round(dG)); return; } }
  const isSheet = hit.kind === "sheet", it = isSheet ? sheets[hit.i] : tiles[hit.i], w = isSheet ? SHW : it.tw, h = isSheet ? SHH : it.th, r = screenRect(it.face, w, h), m = M();
  if (!isSheet && it.W.layer === 1 && it.x.status !== "ready") { flash(`<b>${esc(it.x.title)}</b> is being written. It joins the path soon.`); return; }
  const enter = (from) => { opening = false; const o = { ...r, from }; isSheet ? openNews(it.a.id, o) : it.W.layer === 1 ? openLesson(it.x.id, o) : openShelf(it.x.id, o); };
  if (RM) return enter(null);
  opening = true; tip.hidden = true; document.documentElement.classList.add("diving");
  shatter.play({ face: it.face, w, h, uv: hit.uv, layer: isSheet ? 3 : it.W.layer, groupX: it.group.position.x, m, dark: mode === "dark" }, enter);
});
// a bar on Today opens its lesson
function near0Click() {
  if (Math.round(P) !== 0 || hoverBar < 0 || !laneLessons()[hoverBar]) return false;
  const l = laneLessons()[hoverBar]; if (l.status !== "ready") { flash(`<b>${esc(l.title)}</b> is being written.`); return true; }
  openLesson(l.id); return true;
}
let flashT = 0; const flashEl = document.querySelector(".flash");
function flash(html) { flashEl.innerHTML = html; flashEl.hidden = false; clearTimeout(flashT); flashT = setTimeout(() => (flashEl.hidden = true), 2600); }
// Path, Shelf and Wire are rings of cards orbiting the layer's dust object; drag, swipe or ← → to turn them
const RING = { 1: { rot: 0, goal: 0, idle: 9, g0: 0, drag: false }, 2: { rot: 0, goal: 0, idle: 9, g0: 0, drag: false }, 3: { rot: 0, goal: 0, idle: 9, g0: 0, drag: false } };
const WR = { layer: 3, items: () => articles, tw: SHW, dy: -1.2, ring: true }; // writing becomes a ring on phones
const wrapD = (d, n) => ((((d + n / 2) % n) + n) % n) - n / 2;
const ringAt = () => { const L = Math.round(P); return RING[L] && Math.abs(P - L) < 0.25 && reader.hidden ? L : 0; };
function ringStep(L, k) { const R = RING[L]; R.goal = Math.round(R.goal) + k; R.idle = 9; }
addEventListener("wheel", (e) => { const L = ringAt(); if (!L || Math.abs(e.deltaX) <= Math.abs(e.deltaY) * 1.2) return; RING[L].goal += e.deltaX / 260; RING[L].idle = 0; }, { passive: true });
addEventListener("pointermove", (e) => {
  const L = ringAt(); if (!L || !ptr.down) return; const R = RING[L], dx = e.clientX - (ptr.sx || 0);
  if (!R.drag && Math.abs(dx) > 8) { R.drag = true; R.g0 = R.goal; }
  if (R.drag) { R.goal = R.g0 - dx / (innerWidth < 760 ? 150 : 260); R.idle = 0; }
});
addEventListener("pointerup", () => { for (const k in RING) if (RING[k].drag) { RING[k].drag = false; RING[k].idle = 9; RING[k].goal = Math.round(RING[k].goal); } });
function ringPlace(s, W, mob, t, mine) {
  const R = RING[W.layer], n = W.items().length, d = wrapD(s.i - R.rot, n); s.d = d;
  const step = mob ? 0.74 : n > 6 ? 0.36 : 0.44, Rr = mob ? 16 : 19, a = d * step, front = Math.max(0, 1 - Math.abs(d));
  const edge = sm(clamp((n / 2 - Math.abs(d)) / 0.7)), fade = clamp(1.2 - Math.abs(d) * (mob ? 0.6 : n > 6 ? 0.3 : 0.3)) * edge;
  const bob = RM ? 0 : Math.sin(t * 0.6 + s.i * 2) * 0.08;
  const sc = mob ? (14.5 / W.tw) * (0.62 + 0.38 * front * front) : 0.86 + 0.42 * front * front;
  s.group.position.set(Math.sin(a) * Rr, W.dy + bob + s.lift * 0.35 + (mob ? 0.6 : 0), (Math.cos(a) - 1) * Rr + s.lift * 1.6 + front * 1.2);
  s.group.rotation.set(-0.04 + s.lift * 0.04, -a * 0.9 + (RM ? 0 : ptr.nx * 0.08 * front), d * -0.02);
  s.group.scale.setScalar(sc);
  s.vis = fade;
  s.face.material.uniforms.opacity.value *= fade; s.group.children[0].material.uniforms.opacity.value *= fade;
  s.face.material.uniforms.glow.value = s.lift * 0.7 * front;
  blastOff(s, W.layer, s.group.position.x, mine);
}
function pick() {
  const near = Math.round(P); if (Math.abs(P - near) > 0.2) return null;
  v2.set(ptr.nx * 2, -ptr.ny * 2); ray.setFromCamera(v2, camera);
  const wall = tiles.filter((s) => s.W.layer === near && (s.vis === undefined || s.vis > 0.25));
  if (wall.length) { const h = ray.intersectObjects(wall.map((s) => s.face))[0]; if (h) return { kind: "tile", i: tiles.findIndex((s) => s.face === h.object), uv: h.uv }; }
  if (near === 3) { const h = ray.intersectObjects(sheets.filter((s) => s.vis === undefined || s.vis > 0.25).map((s) => s.face))[0]; if (h) return { kind: "sheet", i: sheets.find((s) => s.face === h.object).i, uv: h.uv }; }
  return null;
}
addEventListener("keydown", (e) => {
  if ($(".reader").classList.contains("open")) { if (e.key === "Escape") closeReader(); return; }
  { const L = ringAt(); if (L && (e.key === "ArrowLeft" || e.key === "ArrowRight")) { e.preventDefault(); ringStep(L, e.key === "ArrowRight" ? 1 : -1); return; } }
  if (e.key === "ArrowDown" || e.key === "PageDown" || e.key === " ") { e.preventDefault(); go(clamp(Math.round(P) + 1, 0, N - 1)); }
  if (e.key === "ArrowUp" || e.key === "PageUp") { e.preventDefault(); go(clamp(Math.round(P) - 1, 0, N - 1)); }
});

/* ------------------------------------------------------------------ mode */
$(".mode").addEventListener("click", () => { mode = mode === "dark" ? "light" : "dark"; localStorage.setItem("bedrock-mode", mode); document.documentElement.dataset.mode = mode; applyMode(); });
let fontsReady = false;
function applyMode() {
  const m = M();
  moteMat.uniforms.color.value.set(m.mote);
  hemi.intensity = m.sky; sun.intensity = m.sun;
  hemi.color.set(mode === "dark" ? "#d8d4cc" : "#ffffff"); hemi.groundColor.set(mode === "dark" ? "#202024" : "#b9b2a4");
  colourYear();
  strata.forEach((s) => s.mesh.material.forEach((x) => x.color.set(m.bar0)));
  if (fontsReady) { buildWalls(); buildWriting(); }
  [...sheets.map((s) => s.face), ...tiles.map((s) => s.face)].forEach((f) => f.material.uniforms.acc.value.set(m.acc));
  dust.colours(m, mode === "dark");
  scene.traverse((o) => { if (o.userData.isShadow) o.material.uniforms.ink.value.set(mode === "dark" ? "#000000" : m.ink); });
}

/* ------------------------------------------------------------------ reader */
let current = null, openedAt = 0;
const reader = $(".reader");
function showReader(kick, title, dek, el, hash, origin, cls = "") {
  origin = origin || { x: innerWidth / 2, y: innerHeight / 2 };
  reader.style.setProperty("--ox", origin.x + "px"); reader.style.setProperty("--oy", origin.y + "px");
  reader.classList.remove("reader--cs", "open", "reveal", "reader--shelf", "reader--news"); reader.classList.add("reader--fx", "reader--v2"); cls && reader.classList.add(cls);
  reader.classList.toggle("reader--through", !!(origin && origin.from && SX.phase === "open"));
  $(".reader__body").replaceChildren(el);
  $(".reader__h .kick").textContent = kick; $(".reader__h h1").textContent = title; $(".reader__h .dek").innerHTML = dek; $(".reader__t").textContent = title;
  reader.hidden = false; reader.querySelector(".reader__scroll").scrollTop = 0;
  const rh = $(".reader__h"); rh.classList.remove("lit"); rh.querySelector(".cs-herodust") && rh.querySelector(".cs-herodust").remove();
  requestAnimationFrame(() => requestAnimationFrame(() => {
    reader.classList.add("open", "reveal"); current && current.mount && current.mount(); openedAt = performance.now();
    const mm = M(), hd = heroDust(rh, reader.querySelector(".reader__scroll"), { reduced: RM, origin, dustInk: mm.ink, dustAcc: mm.acc });
    const d0 = current && current.destroy; current && (current.destroy = () => { hd.stop(); d0 && d0.call(current); });
  }));
  if (location.hash !== hash) history.pushState({ r: hash }, "", hash);
}
const LESSON_CACHE = {};
const getLesson = (id) => (LESSON_CACHE[id] ||= fetch(`data/lessons/${id}.json`).then((r) => (r.ok ? r.json() : null)).catch(() => null));
async function openLesson(id, origin) {
  const meta = lessons.find((l) => l.id === id), L = await getLesson(id); if (!meta || !L) return;
  current && current.destroy();
  const k = lessons.indexOf(meta), lane = laneOf(meta), pn = nextInPlan(id), pnm = pn && lessons.find((l) => l.id === pn && l.status === "ready");
  const next = pnm || lessons.slice(k + 1).find((l) => inLane(l, lane) && l.status === "ready");
  const skipped = next ? lessons.slice(k + 1, lessons.indexOf(next)).filter((l) => inLane(l, lane)).length : 0;
  // the deep dives that belong to this lesson (or, inside a dive, the ones after it), ready or not
  const home = isCore(meta) ? meta.id : meta.parent, dives = home ? lessons.filter((l) => l.parent === home && lessons.indexOf(l) > k) : [];
  const parent = !isCore(meta) && meta.parent ? lessons.find((l) => l.id === meta.parent) : null;
  // phone bar: previous ready lesson in the lane, the lane's list, and a way to jump
  const prev = lessons.slice(0, k).reverse().find((l) => inLane(l, lane) && l.status === "ready");
  const go = (to) => { history.replaceState(null, "", location.pathname + location.search); openLesson(to); };
  const nav = { prev, next, current: id, open: go, laneName: lane === "sys" ? "Systems & architecture" : lane === "evals" ? "The Evals Book" : "The core path",
    lane: lessons.filter((l) => inLane(l, lane) || l.id === id).map((l) => ({ id: l.id, num: l.num, title: l.title, minutes: l.minutes, ready: l.status === "ready", done: store.owned(l.id) })) };
  current = renderLesson(L, { titleOf: (x) => (lessons.find((l) => l.id === x) || {}).title, meta, next, skipped, dives, parent, nav, onNext: () => { history.replaceState(null, "", location.pathname + location.search); openLesson(next.id); }, onOwn: refreshProgress, onRead: refreshProgress });
  showReader(`${lessonLabel(meta)} · ${lessonMinutes(L)} min${isCore(meta) && L.depth === "gist" ? " · the gist" : ""}`, L.title, esc(L.promise), current.el, "#lesson/" + id, origin);
}
// a thread from another lesson was opened in the Ask history
addEventListener("ask:open-doc", (e) => { const id = e.detail && e.detail.id; if (lessons.some((l) => l.id === id)) openLesson(id); });
// the shelf ring holds SHELF_MAX unread pieces that fit the next lessons on your path (each card is a 3D tile; the full list is long)
const SHELF_MAX = 24;
function shelfPick() {
  const ahead = lessons.filter((l) => isCore(l) && !store.owned(l.id)).slice(0, 6), want = new Set(ahead.flatMap((l) => l.tags || []));
  const score = (x) => 3 * (x.tags || []).filter((t) => want.has(t)).length + (x.kind === "classic" ? 1.5 : 0) + (x.fame === "rising" ? 1 : 0) + Math.min(2, (x.points || 0) / 400) - (x.kind === "blog to follow" ? 1 : 0);
  return SHELF.filter((x) => !store.onShelf(x.url)).map((x) => [score(x), x]).sort((a, b) => b[0] - a[0]).slice(0, SHELF_MAX).map((p) => p[1]);
}
function shelfLabel() {
  const left = SHELF.filter((x) => !store.onShelf(x.url)).length;
  $(".shelf-n").textContent = !SHELF.length ? "The shelf is being stocked." : `${left} pieces worth your evening, famous and rising. These ${shelf.length} fit where you are on the path.`;
}
function openShelf(id, origin) {
  const x = SHELF.find((s) => s.id === id); if (!x) return;
  current && current.destroy();
  const el = document.createElement("article"); el.className = "rd ls sh";
  const fits = lessons.filter((l) => (l.tags || []).some((t) => (x.tags || []).includes(t))).slice(0, 4);
  el.innerHTML = `<p class="rd-p">${esc(x.why)}</p>
    <p class="sh-meta">${[x.by, x.date && x.date !== "no date" ? x.date : "", x.kind].filter(Boolean).map(esc).join(" · ")}${x.fame === "rising" ? ' · <b class="sh-rising">rising</b>' : ""}</p>
    <div class="ls-row"><a class="ls-btn ls-btn--solid" href="${esc(x.url)}" target="_blank" rel="noopener">Open it ↗</a><button type="button" class="ls-btn sh-done">${store.onShelf(x.url) ? "Read ✓" : "Mark as read"}</button></div>
    ${fits.length ? `<div class="ls-take"><p class="ls-tag">Pairs with these lessons</p><ol>${fits.map((l) => `<li><a href="#lesson/${l.id}" data-lesson="${l.id}">${esc(l.title)}</a></li>`).join("")}</ol></div>` : ""}`;
  el.querySelector(".sh-done").addEventListener("click", (e) => { store.shelf(x.url); e.target.textContent = "Read ✓ · it leaves the shelf"; shelfDirty = true; });
  current = { el, destroy() {} };
  showReader(`Shelf · ${(x.tags || []).slice(0, 2).join(" · ")}`, x.title, esc(x.by || ""), el, "#shelf/" + id, origin, "reader--shelf");
}
function openNews(id, origin) {
  const x = NEWS.find((s) => s.id === id); if (!x) return;
  current && current.destroy();
  const el = document.createElement("article"); el.className = "rd ls nw";
  el.innerHTML = `${(x.summary ? [x.summary] : []).map((p) => `<p class="rd-p">${esc(p)}</p>`).join("")}
    ${x.why ? `<div class="ls-call"><p class="ls-tag">Why it matters to you</p><p>${esc(x.why)}</p></div>` : ""}
    <p class="sh-meta">${[x.source, fmtDate(x.date), (x.tags || []).join(" · ")].filter(Boolean).map(esc).join(" · ")}${x.points ? ` · ${x.points} points on HN` : ""}</p>
    <div class="ls-row"><a class="ls-btn ls-btn--solid" href="${esc(x.url)}" target="_blank" rel="noopener">Read at the source ↗</a>${x.discuss ? `<a class="ls-btn" href="${esc(x.discuss)}" target="_blank" rel="noopener">Discussion ↗</a>` : ""}</div>
    <p class="nw-gone">Opened, so it leaves the wire when you go back.</p>`;
  store.seen(x.url); wireDirty = true;
  current = { el, destroy() {} };
  showReader(`Wire · ${x.source || ""}`, x.title, "", el, "#news/" + id, origin, "reader--news");
}
let wireDirty = false, shelfDirty = false;
function refreshProgress() { buildYear(pathBars()); colourYear(); placeBars(1, 0); buildRoots(); applyMode(); updateToday(); }
let DUE = [];
async function updateToday() {
  const ds = dayState();
  if (ds) {
    DUE = await dueCards(getLesson);
    const d = ds.day, byId = (x) => lessons.find((l) => l.id === x) || { id: x, title: x, minutes: 6, status: "mapped" };
    const items = d.lessons.map(byId), read = (l) => store.isRead(l.id) || store.owned(l.id);
    const rv = DUE.length ? { review: true, title: `Review · ${DUE.length} quick question${DUE.length === 1 ? "" : "s"}`, minutes: Math.max(2, Math.ceil(DUE.length * 0.4)) } : null;
    const list = [...(rv ? [rv] : []), ...items];
    const nxt = list.find((x) => (x.review ? true : !read(x) && x.status === "ready"));
    const mins = list.reduce((a, x) => a + (x.review || !read(x) ? x.minutes || 6 : 0), 0);
    $(".today-k").textContent = ds.all ? "All 15 days read" : ds.finishedToday ? `Day ${d.n} of ${ds.of} · done` : `Day ${d.n} of ${ds.of} · about ${mins} min left`;
    $(".today-t").textContent = ds.finishedToday ? "That's today. Sleep on it." : nxt ? (nxt.review ? "Start with a short review" : nxt.title) : "Today's reads are being written";
    $(".today-p").textContent = ds.finishedToday ? (ds.next ? `Tomorrow, day ${ds.next.n}: ${byId(ds.next.lessons[0]).title}. Your review is ready then too.` : "") : nxt && !nxt.review ? nxt.promise : nxt ? "A few questions from what you've read. Two minutes, and it makes the rest stick." : "";
    let ul = $(".day-list"); if (!ul) { $(".cap--0 .today-row").insertAdjacentHTML("beforebegin", '<ol class="day-list"></ol>'); ul = $(".day-list"); }
    ul.innerHTML = list.map((x) => `<li class="${x.review ? "rv" : ""}${!x.review && read(x) ? " done" : ""}${x === nxt ? " now" : ""}${!x.review && x.status !== "ready" ? " soon" : ""}"><button type="button" ${x.review ? 'data-review="1"' : `data-lesson="${esc(x.id)}"`} ${!x.review && x.status !== "ready" ? "disabled" : ""}><i>${!x.review && read(x) ? "✓" : ""}</i><span>${esc(x.title)}</span><small>${x.status === "ready" || x.review ? `${x.minutes} min` : "soon"}</small></button></li>`).join("");
    const go = $(".today-go");
    if (ds.finishedToday && ds.next) { go.textContent = `Start day ${ds.next.n} anyway`; go.dataset.lesson = ds.next.lessons.find((x) => byId(x).status === "ready") || ""; delete go.dataset.review; go.disabled = !go.dataset.lesson; }
    else if (nxt && nxt.review) { go.textContent = "Start the review"; go.dataset.review = "1"; go.dataset.lesson = ""; go.disabled = false; }
    else if (nxt) { go.textContent = store.counts().read ? "Continue" : "Start day 1"; go.dataset.lesson = nxt.id; delete go.dataset.review; go.disabled = false; }
    else { go.textContent = "Being written"; go.disabled = true; }
    $(".today-c").textContent = `${Object.values(PLAN.days).filter((x) => x.lessons.every((i) => store.isRead(i) || store.owned(i))).length} of ${ds.of} days done`;
    const ob = $(".today-2"); if (ob) ob.hidden = true;
    const eb = $(".ev-entry"); if (eb) eb.hidden = true;
    return;
  }
  const nx = nextLesson(LANE), c = store.counts(); if (!nx) return;
  $(".today-t").textContent = nx.title; $(".today-p").textContent = nx.promise;
  $(".today-k").textContent = `Next · ${lessonLabel(nx)} · ${nx.minutes} min`;
  // when the next core lesson isn't written yet, say so, and offer a deep dive meanwhile (never promote a dive as "next")
  const go = $(".today-go");
  if (nx.status === "ready") { go.dataset.lesson = nx.id; go.textContent = "Start reading"; go.disabled = false; }
  else {
    const dv = lessons.find((l) => l.track === "dive" && l.status === "ready" && !store.owned(l.id) && !store.isRead(l.id));
    $(".today-k").textContent = `Next · ${lessonLabel(nx)} · being written`;
    go.dataset.lesson = dv ? dv.id : ""; go.textContent = dv ? `Meanwhile, a deep dive: ${dv.title} →` : "Being written"; go.disabled = !dv;
  }
  // the Evals Book has its own place on the surface, under the next read
  const ev = lessons.find((l) => l.id === EVALS), eb = $(".ev-entry");
  if (eb) { eb.hidden = !ev || ev.status !== "ready"; if (ev && ev.status === "ready") { const chs = lessons.filter((l) => isEv(l) && l.id !== EVALS), done = chs.filter((l) => store.owned(l.id) || store.isRead(l.id)).length; eb.querySelector(".ev-entry__m").textContent = done ? `${done} of ${chs.length} chapters read${done === chs.length ? " ✓" : ""}` : `${chs.length} short chapters · one to four minutes each`; } }
  const cc = coreCounts("ai"), cs = coreCounts("sys"); $(".today-c").textContent = `AI infra ${cc.owned}/${cc.core} owned · Systems ${cs.owned}/${cs.core} owned`;
  // the other lane, one line under the main one
  const other = LANE === "sys" ? "ai" : "sys", ox = nextLesson(other), ob = $(".today-2");
  if (ob) { ob.hidden = !ox; if (ox) { ob.dataset.lesson = ox.status === "ready" ? ox.id : ""; ob.innerHTML = `<span>${other === "sys" ? "Lane 2 · Systems &amp; architecture" : "Lane 1 · AI infra"}</span> ${esc(ox.title)}${ox.status === "ready" ? ` · ${ox.minutes} min →` : " · being written"}`; } }
}
function closeReader() {
  reader.classList.remove("open", "reader--through"); shatter.reverse(); document.documentElement.classList.remove("diving");
  if (shelfDirty) { shelfDirty = false; setTimeout(() => { shelf = shelfPick(); buildWalls(); shelfLabel(); applyMode(); }, 950); }
  if (wireDirty) { wireDirty = false; setTimeout(() => { articles = wirePick(); buildWriting(); wireLabel(); applyMode(); }, 950); }
  setTimeout(() => { if (!reader.classList.contains("open")) { reader.hidden = true; current && current.destroy(); current = null; } }, 900);
  if (history.state && history.state.r) history.back();
}
$(".reader__x").addEventListener("click", closeReader);
addEventListener("popstate", () => { if ((!history.state || !history.state.r) && reader.classList.contains("open")) { reader.classList.remove("open", "reader--through"); shatter.reverse(); document.documentElement.classList.remove("diving"); setTimeout(() => (reader.hidden = true), 900); } });

/* ------------------------------------------------------------------ layout */
const VIEW_HALF_W = 19;
let narrow = 1;
function resize() {
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  const vfovFit = 2 * Math.atan(Math.tan(Math.atan(VIEW_HALF_W / VIEW)) / camera.aspect) * 180 / Math.PI;
  camera.fov = clamp(Math.max(34, vfovFit), 34, 78);
  camera.updateProjectionMatrix();
  moteMat.uniforms.px.value = renderer.getPixelRatio() * (innerHeight / 900);
  narrow = clamp(camera.aspect * 1.25, 0.56, 1);
  dust.layout(innerWidth, renderer.getPixelRatio(), objectSlots());
  // leave the right margin to the dust on desktop
  const mobY = innerWidth < 760; year.visible = !mobY; year.scale.setScalar(mobY ? 0.62 : 0.9); // on a phone, today's list fills the first screen: the object would sit on it year.position.set(mobY ? -0.5 : 4.5, mobY ? -5.6 : -4.2, mobY ? 4 : 2); year.rotation.y = mobY ? 0.95 : 0; strata.forEach((s) => (s.mesh.visible = narrow > 0.8));
}
// Where the Work/Tools/Writing dust objects fit: measure the real title + subtitle text and the depth gauge,
// take the free gap beside the text (Work, Writing left; Tools right) and size the object to it, in world units
// at the layer's resting view. Too small a gap: that layer keeps the soft drift instead of an object.
function objectSlots() {
  const W = innerWidth, H = innerHeight, halfH = Math.tan(camera.fov * Math.PI / 360) * VIEW, halfW = halfH * camera.aspect;
  const g = document.querySelector(".gauge"), railL = g ? g.getBoundingClientRect().left : W - 120;
  const textBox = (el) => { const r = document.createRange(); r.selectNodeContents(el); return r.getBoundingClientRect(); };
  return [1, 2, 3].map((i) => {
    const cap = document.querySelector(".cap--" + i); if (!cap) return null;
    const tf = cap.style.transform; cap.style.transform = "none"; // measure the caption at rest, not mid-animation
    const boxes = [...cap.querySelectorAll("h2, p")].filter((e) => e.offsetParent !== null).map(textBox).filter((b) => b.width > 0);
    cap.style.transform = tf;
    if (!boxes.length) return null;
    const L = Math.min(...boxes.map((b) => b.left)), R = Math.max(...boxes.map((b) => b.right));
    const T = Math.min(...boxes.map((b) => b.top)), B = Math.max(...boxes.map((b) => b.bottom));
    const side = i === 2 ? 1 : -1, pad = 28;
    const g0 = side < 0 ? 24 : R + pad, g1 = side < 0 ? L - pad : railL - 24, gw = g1 - g0;
    const top = 74, bot = B + 64; // below the top bar, above the cards
    const size = Math.min(gw * 0.78, bot - top, H * 0.22, 230);
    if (size < 110) return { i, loose: 1 };
    const cx = (g0 + g1) / 2, cy = (top + bot) / 2;
    const pxPerUnit = W / (2 * halfW);
    return { i, loose: 0, x: ((cx / W) * 2 - 1) * halfW, y: (1 - (cy / H) * 2) * halfH, scale: size / pxPerUnit / 2.5 };
  });
}
addEventListener("resize", resize);

/* ------------------------------------------------------------------ frame */
const camPos = new THREE.Vector3(), camLook = new THREE.Vector3(), lookNow = new THREE.Vector3(), sway = { x: 0, y: 0 }, tmp = new THREE.Vector3();
const gaugeFill = $(".gauge__fill"), gaugeDot = $(".gauge__dot"), gaugeNum = $(".gauge__num"), stopEls = [...stops.children];
let last = performance.now(), frames = 0, hoverBar = -1;
function pathAt(p) {
  const i = Math.floor(clamp(p, 0, N - 1 - 1e-6)), f = clamp(p - i, 0, 1), e = lerp(f, sm(f), 0.55);
  const pos = new THREE.Vector3().lerpVectors(layerPos(i), layerPos(Math.min(i + 1, N - 1)), e);
  pos.z += VIEW; pos.y += 0.6 - Math.sin(f * Math.PI) * 2.2; pos.x += Math.sin(f * Math.PI) * 2.4 * (i % 2 ? -1 : 1);
  return pos;
}
// the opening blows the neighbouring cards back; the burned card's shadow goes with it
function blastOff(s, layer, x, mine) {
  const sh = s.group.children[0];
  if (mine) { sh.visible = !(SX.phase === "held" || (SX.phase === "open" && SX.T > 0.7) || (SX.phase === "close" && SX.T < 0.9)); return; }
  sh.visible = true;
  if (SX.blast < 0.001 || SX.layer !== layer) return;
  const dx = x - SX.cx, dir = Math.sign(dx) || 1, f = 1 / (1 + Math.abs(dx) * 0.08), b = SX.blast;
  s.group.position.x += dir * b * 4.2 * f; s.group.position.z -= b * 3.5; s.group.position.y += b * (s.i % 2 ? -1 : 1) * 0.9 * f;
  s.group.rotation.y += dir * b * 0.9 * f; s.group.rotation.z -= dir * b * 0.3 * f; s.group.rotation.x += b * 0.15;
  s.face.material.uniforms.opacity.value *= 1 - 0.6 * b;
}
function project(obj, x, y) { tmp.set(x, y, 0); obj.localToWorld(tmp); tmp.project(camera); return [(tmp.x * 0.5 + 0.5) * innerWidth, (-tmp.y * 0.5 + 0.5) * innerHeight]; }
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now; frames++;
  const t = now / 1000, m = M();
  if (tween) { const k = clamp((now - tween.t0) / tween.d); const e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2; scrollTo(0, lerp(tween.from, tween.to, e)); if (k >= 1) tween = null; }
  idle += dt;
  // settle on a layer once scrolling pauses, in the direction you were going: any deliberate nudge moves on
  if (!tween && !ptr.down && idle > 0.16 && idle < 0.18 + dt) {
    const d = Pg - rest; let n = rest;
    if (d > 0.08) n = Math.max(rest + 1, Math.round(Pg)); else if (d < -0.08) n = Math.min(rest - 1, Math.round(Pg));
    n = clamp(n, 0, N - 1);
    if (Math.abs(Pg - n) > 0.004) go(n, 650); else rest = n;
  }
  const pPrev = P;
  P += (Pg - P) * (RM ? 1 : damp(5.5, dt)); Pv = lerp(Pv, Math.abs(P - pPrev) / Math.max(dt, 1e-3), damp(6, dt));
  const pc = clamp(P, 0, N - 1);

  camPos.copy(pathAt(pc));
  const swayOn = !RM ? 1 : 0;
  sway.x += (ptr.nx * 2.2 * swayOn - sway.x) * damp(3, dt); sway.y += (-ptr.ny * 1.3 * swayOn - sway.y) * damp(3, dt);
  camera.position.set(camPos.x + sway.x, camPos.y + sway.y, camPos.z);
  camLook.copy(camPos); camLook.z -= VIEW; camLook.y -= 0.6; camLook.x *= 0.4;
  lookNow.lerp(camLook, frames < 3 ? 1 : damp(9, dt));
  camera.lookAt(lookNow.x + sway.x * 0.35, lookNow.y + sway.y * 0.35, lookNow.z);
  shatter.update(dt, t);
  if (SX.push > 0.001) {
    camera.position.lerp(SX.camTo, SX.push);
    if (SX.shake) { camera.position.x += (Math.random() - 0.5) * SX.shake; camera.position.y += (Math.random() - 0.5) * SX.shake; }
    tmp.set(lookNow.x + sway.x * 0.35, lookNow.y + sway.y * 0.35, lookNow.z).lerp(SX.C, SX.push); camera.lookAt(tmp);
  }
  camera.updateMatrixWorld();

  const bg = new THREE.Color(m.top).lerp(new THREE.Color(m.bottom), sm(pc / (N - 1)));
  renderer.setClearColor(bg); FOG.color.value.copy(bg); scene.fog.color.copy(bg);
  const bgHex = "#" + bg.getHexString(); document.documentElement.style.setProperty("--bg", bgHex); shatter.veilColour(bgHex);
  // the page stays see-through while the burst plays (the scene paints the page colour under the grains), then takes over
  if (reader.classList.contains("reader--through") && SX.phase !== "open") reader.classList.remove("reader--through");

  const layerOp = [];
  L.forEach((g, i) => {
    const dz = camera.position.z - g.position.z;
    const ahead = (i - pc) * 70; // layers still ahead of you stay faint, so they don't crowd the one you're on
    const op = sm(clamp((dz - 9) / 15)) * (1 - sm(clamp((ahead - 18) / 30))); layerOp[i] = op;
    g.visible = dz > 1.5 && dz < 190;
    g.traverse((o) => {
      if (!o.material) return;
      if (o.material.uniforms && o.material.uniforms.opacity) o.material.uniforms.opacity.value = op;
      else if (o.isMesh && Array.isArray(o.material)) { o.material.forEach((x) => { x.transparent = op < 0.999; x.opacity = op; }); }
      else if (o.isMesh) { const base = o.material.isShadowMaterial ? (mode === "dark" ? 0.45 : 0.16) : 1; o.material.transparent = op < 0.999 || o.material.isShadowMaterial; o.material.opacity = base * op; }
    });
  });
  const near = Math.round(pc), atRest = Math.abs(pc - near) < 0.15;
  let tipText = null;

  // NOW — bars grow in as you arrive, lean toward the pointer, and the day under it rises
  if (bars) {
    year.rotation.z += ((swayOn ? ptr.nx * 0.05 : 0) - year.rotation.z) * damp(4, dt);
    year.rotation.x += ((0.62 + (swayOn ? ptr.ny * 0.08 : 0)) - year.rotation.x) * damp(4, dt);
    rise += ((pc < 0.6 ? 1 : 0.15) - rise) * damp(pc < 0.6 ? 1.6 : 4, dt);
    let hit = -1;
    if (near === 0 && atRest && HOVER && ptr.seen) {
      v2.set(ptr.nx * 2, -ptr.ny * 2); ray.setFromCamera(v2, camera);
      const h = ray.intersectObject(bars)[0]; if (h) hit = h.instanceId;
    }
    hoverBar = hit;
    if (hit >= 0 && laneLessons()[hit]) { const l = laneLessons()[hit]; tipText = `<b>${l.num} · ${esc(l.title)}</b> · ${store.owned(l.id) ? "owned" : store.isRead(l.id) ? "read" : l.status === "ready" ? `${l.minutes} min` : "being written"}`; }
    const cells = bars.userData.cells, hx = hit >= 0 ? cells[hit][0] : 1e9, hz = hit >= 0 ? cells[hit][1] : 1e9;
    for (let i = 0; i < cells.length; i++) {
      const d2 = (cells[i][0] - hx) ** 2 + (cells[i][1] - hz) ** 2;
      const goal = i === hit ? 0.9 : Math.exp(-d2 / 0.9) * 0.4;
      barLift[i] += (goal - barLift[i]) * damp(i === hit ? 14 : 7, dt);
    }
    if (layerOp[0] > 0.01) placeBars(rise, t);
  }

  const over = atRest && HOVER && ptr.seen ? pick() : null;
  const overSheet = over && over.kind === "sheet" ? over : null, overTile = over && over.kind === "tile" ? over : null;
  canvas.style.cursor = over ? "pointer" : "";

  // WORK + TOOLS — walls of cards; the one under the pointer lifts toward you
  { const mob = innerWidth < 760;
    tiles.forEach((s, k) => {
      const W = s.W, n = W.items().length, cols = W.cols[mob ? 1 : 0], sx = s.tw + 0.5, sy = s.th + 0.5, rows = Math.ceil(n / cols), sc = mob ? W.scaleM : 1;
      const mine = SX.face === s.face && SX.phase !== "idle";
      s.lift += (((overTile && overTile.i === k && (!W.ring || Math.abs(s.d || 0) < 0.5)) || mine ? 1 : 0) - s.lift) * damp(10, dt);
      if (W.ring) { ringPlace(s, W, mob, t, mine); return; }
      const r = Math.floor(s.i / cols), c = s.i % cols, inRow = Math.min(cols, n - r * cols);
      const fl = W.float && !mob, fx = fl ? (c - (inRow - 1) / 2) : 0; // floating sheets: staggered heights, a slight fan
      const x = ((c - (inRow - 1) / 2) * (fl ? s.tw + 0.75 : sx) + (mob ? 0 : W.dx)) * sc;
      const y = ((((rows - 1) / 2 - r) * sy) + W.dy + (fl ? (s.i % 2 ? -0.55 : 0.45) : 0)) * sc;
      const bob = RM ? 0 : fl ? Math.sin(t * 0.6 + s.i * 2) * 0.07 : Math.sin(t * 0.7 + s.i * 1.3) * 0.04;
      s.group.position.set(x, y + s.lift * (fl ? 0.6 : 0.35) + bob, s.lift * (fl ? 2.2 : 1.8) + (fl ? -Math.abs(fx) * 0.35 : 0));
      const rz = fl ? fx * -0.045 + (s.i % 2 ? 0.015 : -0.02) : 0;
      s.group.rotation.set((fl ? -0.05 + s.lift * 0.05 : -0.04), (swayOn ? ptr.nx * (fl ? 0.12 : 0.1) : 0) * (1 - s.lift) + (fl ? fx * -0.04 * (1 - s.lift) : 0), rz * (1 - s.lift));
      s.group.scale.setScalar(sc);
      s.face.material.uniforms.glow.value = s.lift * 0.7;
      blastOff(s, W.layer, x, mine);
    });
    if (overTile) { const s = tiles[overTile.i]; if (!s.W.ring) tipText = `Open <b>${s.x.title}</b>`; shatter.warm(s.face, s.tw, s.th, m, mode === "dark"); }
  }

  // WRITING — sheets lift toward you under the pointer
  sheets.forEach((s) => {
    if (true) { const mine = SX.face === s.face && SX.phase !== "idle"; s.lift += (((overSheet && overSheet.i === s.i && Math.abs(s.d || 0) < 0.5) || mine ? 1 : 0) - s.lift) * damp(9, dt); ringPlace(s, WR, innerWidth < 760, t, mine); return; }
    s.lift += ((overSheet && overSheet.i === s.i) || (SX.face === s.face && SX.phase !== "idle") ? 1 - s.lift : -s.lift) * damp(9, dt);
    const b = s.base, k = innerWidth < 760 ? 0.6 : 1;
    s.group.position.set(b.x * k, b.y + s.lift * 0.6 + (RM ? 0 : Math.sin(t * 0.6 + s.i * 2) * 0.06), s.lift * 2.2);
    s.group.rotation.set(-0.05 + s.lift * 0.05, (swayOn ? ptr.nx * 0.12 : 0) * (1 - s.lift), b.rz * (1 - s.lift));
    s.group.scale.setScalar(k);
    s.face.material.uniforms.glow.value = s.lift * 0.7;
    blastOff(s, 3, b.x, SX.face === s.face && SX.phase !== "idle");
  });
  if (overSheet) { shatter.warm(sheets[overSheet.i].face, SHW, SHH, m, mode === "dark"); }

  // ROOTS — the year you hover in the list lifts out of the stack
  const hy = near === 4 ? document.querySelector(".yr:hover") : null;
  strata.forEach((s) => { s.lift += ((hy && hy.dataset.yr === s.yr ? 1 : 0) - s.lift) * damp(9, dt); s.mesh.position.x = 9.5 * narrow + s.lift * 1.4; s.mesh.material.forEach((x) => x.color.set(s.lift > 0.5 ? m.acc : m.bar0)); });

  if (shatter.busy || !reader.hidden) tipText = null;
  if (tipText) { if (tip.innerHTML !== tipText) tip.innerHTML = tipText; tip.hidden = false; const tw = tip.offsetWidth; tip.style.left = (ptr.x + tw + 40 > innerWidth ? ptr.x - tw - 28 : ptr.x) + "px"; tip.style.top = ptr.y + "px"; } else tip.hidden = true;

  // captions ride the dive
  caps.forEach((c, i) => {
    const d = pc - i, o = clamp(1 - Math.abs(d) * 2.4);
    c.style.opacity = o;
    c.style.transform = (i === 4 && innerWidth > 760 ? "translateY(-50%) " : "") + `translateY(${-d * 90}px)`;
    c.classList.toggle("live", o > 0.6);
  });

  nudge.style.opacity = clamp(1 - pc * 3);
  for (const k in RING) { const R = RING[k]; R.idle += dt; if (!R.drag && R.idle > 0.16 && R.idle < 0.17 + dt) R.goal = Math.round(R.goal); R.rot += (R.goal - R.rot) * (RM ? 1 : damp(7, dt)); }
  { const Lr = clamp(Math.round(pc), 1, 3), items = Lr === 1 ? laneLessons() : Lr === 2 ? shelf : articles, n = items.length, o = n ? clamp(1 - Math.abs(pc - Lr) * 3.5) : 0, idx = n ? ((Math.round(RING[Lr].goal) % n) + n) % n : 0;
    ringNav.style.opacity = reader.hidden && !shatter.busy ? o : 0; ringNav.style.pointerEvents = o > 0.5 && reader.hidden ? "auto" : "none"; ringNav.dataset.l = Lr;
    const label = n ? items[idx].title : ""; if (ringT.textContent !== label) ringT.textContent = label;
    ringN.textContent = String(idx + 1).padStart(2, "0") + " / " + String(n).padStart(2, "0");
    if (n) { ringBar.style.left = (((RING[Lr].rot % n) + n) % n) / n * 100 + "%"; ringBar.style.width = 100 / n + "%"; } }
  const g = pc / (N - 1);
  gaugeFill.style.height = g * 100 + "%"; gaugeDot.style.top = g * 100 + "%";
  gaugeNum.textContent = pc === 0 ? "0.00" : "−" + pc.toFixed(2);
  stopEls.forEach((s, i) => s.classList.toggle("on", Math.abs(pc - i) < 0.5));

  moteMat.uniforms.time.value = RM ? 0 : t; moteMat.uniforms.vel.value = clamp(Pv * 0.6, 0, 1.5);
  // once a page fully covers the scene, stop drawing it: reading scrolls at full frame rate
  const covered = !reader.hidden && reader.classList.contains("open") && !shatter.busy && now - openedAt > 1200;
  if (!covered) { renderer.render(scene, camera); dust.update(dt, t, pc, ptr, RM, 1); }
  requestAnimationFrame(frame);
}

/* ------------------------------------------------------------------ start */
const SHOT_IMG = new Map();
const J = (u, d) => fetch(u, { cache: "no-store" }).then((r) => (r.ok ? r.json() : d)).catch(() => d);
Promise.all([
  J("data/path.json", { parts: [], lessons: [] }), J("data/shelf.json", []), J("data/news.json", { items: [] }), J("data/plan.json", { days: [] }), J("data/glossary.json", {}),
  document.fonts.load('300 40px "Fraunces"'), document.fonts.load('italic 300 30px "Fraunces"'), document.fonts.load('400 25px "Inter Tight"'), document.fonts.load('500 20px "JetBrains Mono"'),
]).then(([path, sh, news, plan, gloss]) => {
  PATH = path; setPlan(plan, gloss);
  lessons = path.lessons.map((l) => ({ ...l, kind: l.track === "evals" ? "The Evals Book" : l.track === "dive" ? `Deep dive · ${l.num} · optional` : l.track === "systems" ? `Systems · ${l.num}` : `Part ${(path.parts.find((p) => p.id === l.part) || {}).num} · Lesson ${l.num}`, line: l.promise,
    stat: [l.status === "ready" ? `${l.minutes} min` : "soon", l.status === "ready" ? (l.track === "evals" ? (l.num === "E" ? "start here: the ten chapters, one to four minutes each" : `chapter ${l.num.slice(1)} of the Evals Book`) : l.track === "dive" ? "optional: the mechanics underneath" : l.track === "systems" ? "lane 2: systems & architecture" : "the core: what you need, in plain words") : "being written"],
    cta: l.status === "ready" ? "READ  →" : "BEING WRITTEN", done: store.owned(l.id) }));
  coreLessons = lessons.filter(isCore); sysLessons = lessons.filter(isSys);
  SHELF = sh.map((x) => ({ ...x, line: x.why, group: x.by || x.kind || "", year: x.date && x.date !== "no date" ? String(x.date).slice(0, 7) : "" })); shelf = shelfPick();
  const week = Date.now() - 7 * 864e5;
  NEWS = (news.items || []).filter((x) => !x.date || new Date(x.date).getTime() >= week);
  articles = wirePick();
  wireLabel();
  shelfLabel();
  fontsReady = true;
  buildYear(pathBars()); buildRoots(); updateToday();
  { const k = laneLessons().indexOf(nextLesson()); if (k > 0) RING[1].goal = RING[1].rot = k; }
  paintLanes();
  applyMode(); resize(); document.fonts.ready.then(resize);
  document.body.classList.add("ready");
  shatter.prewarm();
  requestAnimationFrame(frame);
  if (location.hash === "#evals") location.hash = "#lesson/" + EVALS;
  if (location.hash === "#review") { history.replaceState(null, "", location.pathname + location.search); openReview(); }
  const m = location.hash.match(/^#(lesson|shelf|news)\/(.+)$/);
  if (m) { history.replaceState(null, "", location.pathname + location.search); ({ lesson: openLesson, shelf: openShelf, news: openNews })[m[1]](m[2]); }
});
window.__bedrock = window.__descent = { get P() { return P; }, go, camera, renderer, dust };

/* ------------------------------------------------------------------ lanes */
function paintLanes() {
  document.querySelectorAll(".lanes button").forEach((b) => { const on = b.dataset.lane === LANE; b.classList.toggle("on", on); b.setAttribute("aria-pressed", on); const c = coreCounts(b.dataset.lane); b.querySelector("small").textContent = `${c.owned}/${c.core}`; });
}
function setLane(lane) {
  if (lane === LANE) return; LANE = lane; localStorage.setItem("bedrock-lane", lane);
  const k = laneLessons().indexOf(nextLesson()); RING[1].goal = RING[1].rot = Math.max(0, k);
  buildWalls(); refreshProgress(); paintLanes();
}
document.querySelectorAll(".lanes button").forEach((b) => b.addEventListener("click", () => setLane(b.dataset.lane)));
document.querySelector(".today-2")?.addEventListener("click", (e) => { const id = e.currentTarget.dataset.lesson; if (id) { setLane(LANE === "sys" ? "ai" : "sys"); location.hash = "#lesson/" + id; } });
