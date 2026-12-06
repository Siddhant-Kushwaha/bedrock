// Text-quote anchors, the W3C TextQuoteSelector shape: { exact, prefix, suffix }.
// A highlight is stored as the words themselves plus a little context either side, never as DOM paths,
// so it finds its passage again after the page re-renders, the text size changes or markup moves around.
const CTX = 32;
const skip = (n) => n.parentElement && n.parentElement.closest("[data-ask-skip], script, style");

function index(root) {
  const nodes = [];
  let text = "";
  const tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, { acceptNode: (n) => (skip(n) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT) });
  for (let n; (n = tw.nextNode()); ) { nodes.push({ node: n, start: text.length }); text += n.data; }
  return { nodes, text };
}

function toOffset(idx, container, offset) {
  if (container.nodeType === Node.TEXT_NODE) {
    const e = idx.nodes.find((x) => x.node === container);
    if (e) return e.start + offset;
  }
  const at = document.createRange();
  at.setStart(container, offset);
  for (const e of idx.nodes) if (at.comparePoint(e.node, 0) >= 0) return e.start;
  return idx.text.length;
}

function toPoint(idx, off, end) {
  for (const e of idx.nodes) {
    const L = e.node.data.length;
    if (end ? off > e.start && off <= e.start + L : off >= e.start && off < e.start + L) return [e.node, off - e.start];
  }
  return null;
}

/** Range inside root → anchor, or null when the range is empty or outside root. */
export function describe(root, range) {
  const idx = index(root);
  const a = toOffset(idx, range.startContainer, range.startOffset), b = toOffset(idx, range.endContainer, range.endOffset);
  if (!(b > a)) return null;
  let s = a, e = b;
  while (s < e && /\s/.test(idx.text[s])) s++; // trim, so the stored quote starts and ends on words
  while (e > s && /\s/.test(idx.text[e - 1])) e--;
  if (e <= s) return null;
  return { exact: idx.text.slice(s, e), prefix: idx.text.slice(Math.max(0, s - CTX), s), suffix: idx.text.slice(e, e + CTX) };
}

const squash = (s) => s.replace(/\s+/g, " ");
const common = (a, b, fromEnd) => {
  let n = 0;
  const L = Math.min(a.length, b.length);
  while (n < L && (fromEnd ? a[a.length - 1 - n] === b[b.length - 1 - n] : a[n] === b[n])) n++;
  return n;
};

/** Anchor → live Range in root, or null if the passage is gone. Picks the occurrence whose context fits best. */
export function resolve(root, anchor) {
  if (!anchor || !anchor.exact) return null;
  const idx = index(root);
  const hits = [];
  for (let at = idx.text.indexOf(anchor.exact); at >= 0; at = idx.text.indexOf(anchor.exact, at + 1)) hits.push([at, at + anchor.exact.length]);
  if (!hits.length) {
    // whitespace may differ after a re-render: match word for word
    const words = squash(anchor.exact).trim().split(" ").map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
    const re = new RegExp(words.join("\\s+"), "g");
    for (let m; (m = re.exec(idx.text)); ) hits.push([m.index, m.index + m[0].length]);
  }
  if (!hits.length) return null;
  let best = hits[0], score = -1;
  for (const h of hits) {
    const sc = common(idx.text.slice(Math.max(0, h[0] - CTX), h[0]), anchor.prefix || "", true) + common(idx.text.slice(h[1], h[1] + CTX), anchor.suffix || "", false);
    if (sc > score) { score = sc; best = h; }
  }
  const s = toPoint(idx, best[0], false), e = toPoint(idx, best[1], true);
  if (!s || !e) return null;
  const r = document.createRange();
  r.setStart(...s); r.setEnd(...e);
  return r;
}
