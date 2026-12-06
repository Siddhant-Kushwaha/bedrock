// Title dust (from the Descent): the page title assembles from grains that arrive from the burst.
export function heroDust(hero, scroller, opts) {
  const h1 = hero && hero.querySelector("h1"); if (!h1 || opts.reduced) { hero && hero.classList.add("lit"); return { stop() {} }; }
  const cv = document.createElement("canvas"); cv.className = "cs-herodust"; hero.prepend(cv);
  const dpr = Math.min(2, devicePixelRatio || 1), ctx = cv.getContext("2d");
  const hb = hero.getBoundingClientRect(), W = hb.width, H = hb.height + 40;
  // dust handed over from the 3D opening starts anywhere on screen, so then the canvas covers the whole view
  // (positioned so the header's own coordinates still apply); otherwise it is the header's box
  const WIDE = !!(opts.origin && opts.origin.from && opts.origin.from.length);
  const vw = scroller ? scroller.clientWidth : innerWidth, CX = WIDE ? hb.left - (scroller ? scroller.getBoundingClientRect().left : 0) : 0, CY = WIDE ? Math.max(0, hb.top - (scroller ? scroller.getBoundingClientRect().top : 0)) : 0;
  const CW = WIDE ? vw : W, CH = WIDE ? Math.max(H + CY, scroller ? scroller.clientHeight : innerHeight) : H;
  cv.width = CW * dpr; cv.height = CH * dpr; cv.style.width = CW + "px"; cv.style.height = CH + "px";
  if (WIDE) { cv.style.left = -CX + "px"; cv.style.top = -CY + "px"; }
  // sample the title's own glyphs
  const tb = h1.getBoundingClientRect(), cs = getComputedStyle(h1);
  const off = document.createElement("canvas"); off.width = Math.ceil(tb.width) + 20; off.height = Math.ceil(tb.height) + 20;
  const oc = off.getContext("2d"); oc.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`; oc.textBaseline = "alphabetic"; oc.fillStyle = "#000";
  const fs = parseFloat(cs.fontSize); try { oc.letterSpacing = cs.letterSpacing; } catch (e) {}
  // draw every word where the page really put it (a title that wraps to two lines gets two lines of dust),
  // each stretched onto its measured box so the dust lands exactly on the glyphs
  const fm = oc.measureText("Hg"), asc = fm.fontBoundingBoxAscent || fs * 0.86, dsc = fm.fontBoundingBoxDescent || fs * 0.24;
  const tw = document.createTreeWalker(h1, NodeFilter.SHOW_TEXT), rg = document.createRange();
  for (let n = tw.nextNode(); n; n = tw.nextNode()) {
    const re = /\S+/g; let mt;
    while ((mt = re.exec(n.data))) {
      rg.setStart(n, mt.index); rg.setEnd(n, mt.index + mt[0].length); const r = rg.getBoundingClientRect(); if (!r.width) continue;
      const mw = oc.measureText(mt[0]).width || 1;
      oc.setTransform(r.width / mw, 0, 0, 1, r.left - tb.left + 10, 0);
      oc.fillText(mt[0], 0, r.top - tb.top + 10 + asc * (r.height / (asc + dsc)));
    }
  }
  oc.setTransform(1, 0, 0, 1, 0, 0);
  const data = oc.getImageData(0, 0, off.width, off.height).data, step = Math.max(2, Math.round(fs / 26));
  const tg = [], x0 = tb.left - hb.left - 10, y0 = tb.top - hb.top - 10;
  for (let y = 0; y < off.height; y += step) for (let x = 0; x < off.width; x += step) if (data[(y * off.width + x) * 4 + 3] > 140) tg.push([x0 + x, y0 + y]);
  const o = opts.origin || { x: hb.left + W / 2, y: hb.top + H }, ox = o.x - hb.left, oy = o.y - hb.top;
  const R = Math.random, P = [];
  // in v2 the grains arrive from the 3D opening: start each one where a real grain was on screen
  const FROM = (opts.origin && opts.origin.from && opts.origin.from.length) ? opts.origin.from : null;
  const K = FROM ? 0.45 : 1; // v2: the grains are already moving when they arrive, so the title forms fast
  const pickFrom = () => { const f = FROM[(R() * FROM.length) | 0]; return [f.x - hb.left, f.y - hb.top]; };
  tg.forEach(([tx, ty]) => { const [sx0, sy0] = FROM ? pickFrom() : [ox + (R() - 0.5) * 140, oy + (R() - 0.5) * 140];
    P.push({ x: sx0, y: sy0, tx, ty, d: FROM ? R() * 0.3 + (tx / W) * 0.2 : R() * 0.55 + (tx / W) * 0.35, cx: (R() - 0.5) * (FROM ? 160 : 260), cy: -R() * (FROM ? 120 : 220), a: 1 }); });
  const amb = Array.from({ length: Math.round(W / 9) }, () => ({ x: R() * W, y: R() * H, vx: (R() - 0.5) * 0.12, vy: -R() * 0.08 - 0.02, s: R() * 1.2 + 0.4, acc: R() < 0.12 }));
  // the galaxy: the opening's dust settles into a slow spiral in the header's open half
  const orb = hero.querySelector(".cs-orb"), ob = orb && orb.getBoundingClientRect();
  const gx = ob ? ob.left - hb.left + ob.width / 2 : 0, gy = ob ? ob.top - hb.top + ob.height / 2 : 0, gR = ob ? Math.min(ob.width, ob.height * 1.6) * 0.46 : 0;
  const GAL = ob && ob.width > 120 ? Array.from({ length: 900 }, (_, i) => {
    const arm = i % 3, r = Math.pow(R(), 0.7) * gR, th = arm * 2.094 + r / gR * 3.2 + (R() - 0.5) * 0.9;
    return { r, th, w: 0.18 + 0.5 * (1 - r / gR), s: R() * 1.3 + 0.5, glint: R() < 0.045, tw: R() * 6.3, ...(FROM ? (([a, b]) => ({ sx: a, sy: b }))(pickFrom()) : { sx: ox + (R() - 0.5) * 200, sy: oy + (R() - 0.5) * 200 }), d: R() * 0.6, ox2: 0, oy2: 0 };
  }) : null;
  if (GAL) amb.length = Math.round(amb.length * 0.4);
  const ink = opts.dustInk || "#1c1f1d", acc = opts.dustAcc || "#df573a";
  let raf = 0, t0 = performance.now(), lit = false, mx = -1e4, my = -1e4, live = true;
  const onMove = (e) => { const b = hero.getBoundingClientRect(); mx = e.clientX - b.left; my = e.clientY - b.top; };
  hero.addEventListener("pointermove", onMove); hero.addEventListener("pointerleave", () => { mx = my = -1e4; });
  const ease = (p) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);
  const frame = (now) => {
    raf = requestAnimationFrame(frame);
    if (scroller && scroller.scrollTop > H + 200) return;
    const t = (now - t0) / 1000;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, CW, CH); if (WIDE) ctx.translate(CX, CY);
    // the title in dust
    const fade = Math.max(0, Math.min(1, (t - 2.0 * K) / (0.9 * K)));
    if (fade < 1) {
      ctx.fillStyle = ink; ctx.globalAlpha = 0.85 * (1 - fade);
      for (const q of P) {
        const p = ease(Math.max(0, Math.min(1, (t - q.d * K) / (1.35 * K)))), u = 1 - p;
        const x = u * u * q.x + 2 * u * p * (q.x + q.cx) + p * p * q.tx, y = u * u * q.y + 2 * u * p * (q.y + q.cy) + p * p * q.ty;
        ctx.fillRect(x, y, 1.6, 1.6);
      }
    }
    if (!lit && t > 1.75 * K) { lit = true; hero.classList.add("lit"); }
    // ambient drift behind the header
    ctx.globalAlpha = Math.min(1, t / (1.5 * K)) * 0.55;
    for (const a of amb) {
      const dx = a.x - mx, dy = a.y - my, d2 = dx * dx + dy * dy;
      if (d2 < 9000) { const f = (9000 - d2) / 9000 * 0.9; a.x += dx / Math.sqrt(d2 + 1) * f; a.y += dy / Math.sqrt(d2 + 1) * f; }
      a.x += a.vx + Math.sin(t * 0.4 + a.y * 0.01) * 0.05; a.y += a.vy;
      if (a.y < -4) { a.y = H + 4; a.x = R() * W; } if (a.x < -4) a.x = W + 4; if (a.x > W + 4) a.x = -4;
      ctx.fillStyle = a.acc ? acc : ink; ctx.fillRect(a.x, a.y, a.s, a.s);
    }
    if (GAL) {
      const tilt = 0.42, rot = -0.35, cr = Math.cos(rot), sr = Math.sin(rot);
      for (const q of GAL) {
        q.th += q.w * 0.006;
        let lx = Math.cos(q.th) * q.r, ly = Math.sin(q.th) * q.r * tilt;
        let x = gx + lx * cr - ly * sr, y = gy + lx * sr + ly * cr;
        const dx = x - mx, dy = y - my, d2 = dx * dx + dy * dy;
        if (d2 < 7000) { const f = (7000 - d2) / 7000 * 18; q.ox2 += (dx / Math.sqrt(d2 + 1) * f - q.ox2) * 0.12; q.oy2 += (dy / Math.sqrt(d2 + 1) * f - q.oy2) * 0.12; } else { q.ox2 *= 0.94; q.oy2 *= 0.94; }
        x += q.ox2; y += q.oy2;
        const p = ease(Math.max(0, Math.min(1, (t - q.d * K) / (1.6 * K))));
        const px = q.sx + (x - q.sx) * p, py = q.sy + (y - q.sy) * p;
        const depth = 0.45 + 0.55 * (Math.sin(q.th) * 0.5 + 0.5);
        if (q.glint) { const a = Math.abs(Math.sin(t * 1.7 + q.tw)), rr = 1 + a * 3.2; ctx.globalAlpha = 0.35 + a * 0.6; ctx.fillStyle = acc; ctx.fillRect(px - rr, py - 0.5, rr * 2, 1); ctx.fillRect(px - 0.5, py - rr, 1, rr * 2); }
        else { ctx.globalAlpha = Math.min(1, t * 1.2) * 0.75 * depth; ctx.fillStyle = ink; ctx.fillRect(px, py, q.s, q.s); }
      }
      // a soft core
      ctx.globalAlpha = 0.07; ctx.fillStyle = acc; ctx.beginPath(); ctx.ellipse(gx, gy, gR * 0.22, gR * 0.22 * 0.42, rot, 0, 6.29); ctx.fill();
    }
    ctx.globalAlpha = 1;
  };
  raf = requestAnimationFrame(frame);
  return { stop() { cancelAnimationFrame(raf); hero.removeEventListener("pointermove", onMove); cv.remove(); } };
}
