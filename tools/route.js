// SPDX-License-Identifier: MIT
// Negotiated-congestion grid router for the JaisorEsc board.
// Usage: node tools/route.js <pads.json from build-pcb.py> <placement.json> <layout.json out> [seconds] [seed]
// Signals use F.Cu, In2 (outside the VM plane), In3, B.Cu and, in the control half only (x < XC), In4.
// In1 stays an unbroken GND plane everywhere; In4 is unbroken GND under the power stage.
const fs = require("fs");
const [, , padsFile, placeFile, outFile, secs = "60", seed = "1"] = process.argv;
const { pads, zones, W, H } = JSON.parse(fs.readFileSync(padsFile));
const G = 0.05, NX = Math.round(W / G) + 1, NY = Math.round(H / G) + 1, NL = NX * NY, LN = ["F", "2", "3", "B", "4"], NLAY = 5;
const XC = 14.8, XF = 25.15, ROWS = [4.1, 9.4, 14.5]; // end of the control half, centre of the MOSFET column, its three rows
const CLR = 0.16, VR = 0.175, EDGE = 0.25, WC = [0.16, 0.2, 0.4];
let s0 = +seed * 7919 + 1; const rnd = () => { s0 = (s0 * 1103515245 + 12345) & 0x7fffffff; return s0 / 0x7fffffff; };
const id = {}, names = []; const nid = (n) => (id[n] ??= (names.push(n), names.length));
pads.forEach((p) => nid(p.net || `nc:${p.ref}.${p.n}`)); const netOf = (p) => nid(p.net || `nc:${p.ref}.${p.n}`);
const cx = (c) => (c % NX) * G, cy = (c) => Math.floor(c / NX) * G, cell = (x, y) => Math.round(y / G) * NX + Math.round(x / G);
const inPoly = (x, y, P) => { let k = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) if (P[i][1] > y !== P[j][1] > y && x < ((P[j][0] - P[i][0]) * (y - P[i][1])) / (P[j][1] - P[i][1]) + P[i][0]) k = !k; return k; };
const inZone = (net, l, x, y) => zones.some((z) => z[0] === net && z[1].includes(l) && inPoly(x, y, z[3]));

// ---------- hard obstacles ----------
const hard = WC.map(() => new Int32Array(NL * NLAY)), vhard = new Int32Array(NL);
const own = (a, i, n) => { a[i] = a[i] === 0 || a[i] === n ? n : -1; };
function eachNear([x1, y1, x2, y2], r, f) {
  for (let j = Math.max(0, Math.ceil((y1 - r) / G - 1e-6)); j <= Math.min(NY - 1, Math.floor((y2 + r) / G + 1e-6)); j++)
    for (let i = Math.max(0, Math.ceil((x1 - r) / G - 1e-6)); i <= Math.min(NX - 1, Math.floor((x2 + r) / G + 1e-6)); i++) {
      const x = i * G, y = j * G, dx = Math.max(x1 - x, 0, x - x2), dy = Math.max(y1 - y, 0, y - y2);
      if (dx * dx + dy * dy < r * r - 1e-7) f(j * NX + i);
    }
}
for (let c = 0; c < NL; c++) {
  const d = Math.min(cx(c), cy(c), W - cx(c), H - cy(c));
  WC.forEach((w, k) => { if (d < EDGE + w / 2 - 1e-6) for (let l = 0; l < NLAY; l++) hard[k][l * NL + c] = -1; });
  if (d < EDGE + VR - 1e-6) vhard[c] = -1;
}
for (const p of pads) {
  const n = netOf(p);
  for (const L of p.layers) { const l = L === "F" ? 0 : 3; WC.forEach((w, k) => eachNear(p.box, CLR + w / 2, (c) => own(hard[k], l * NL + c, n))); }
  eachNear(p.box, CLR + VR, (c) => own(vhard, c, n));
}
// ---------- cost map ----------
const mult = new Float32Array(NL * NLAY).fill(1), block = new Uint8Array(NL * NLAY);
for (let c = 0; c < NL; c++) {
  const x = cx(c), y = cy(c);
  for (const [net, ls, , poly] of zones) {
    if (net === "GND" || !inPoly(x, y, poly)) continue;
    LN.forEach((L, l) => { if (!ls.includes(L)) return; const k = l * NL + c;
      if (net === "/VBAT") mult[k] = 12; else if (net === "/VM") mult[k] = L === "2" ? (x < XC + 0.6 ? 4 : 14) : L === "F" ? 2.5 : 1.2; else mult[k] = L === "F" || L === "B" ? 4 : 2; });
  }
  mult[4 * NL + c] = 1.5; if (x > XC) for (let k = 0; k < WC.length; k++) hard[k][4 * NL + c] = -1;
  if (x > XC && x < XF + 1) mult[3 * NL + c] = Math.max(mult[3 * NL + c], 2.5);
}
// ---------- soft occupancy ----------
const cnt = WC.map(() => new Uint8Array(NL * NLAY)), vcnt = new Uint8Array(NL), hist = new Float32Array(NL * NLAY), vhist = new Float32Array(NL);
const jobs = [];
const segBox = (a, b) => [a, b];
function eachSeg(x1, y1, x2, y2, r, f) {
  const dx = x2 - x1, dy = y2 - y1, L2 = dx * dx + dy * dy;
  for (let j = Math.max(0, Math.ceil((Math.min(y1, y2) - r) / G)); j <= Math.min(NY - 1, Math.floor((Math.max(y1, y2) + r) / G)); j++)
    for (let i = Math.max(0, Math.ceil((Math.min(x1, x2) - r) / G)); i <= Math.min(NX - 1, Math.floor((Math.max(x1, x2) + r) / G)); i++) {
      const x = i * G, y = j * G, t = L2 ? Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / L2)) : 0, ex = x - x1 - t * dx, ey = y - y1 - t * dy;
      if (ex * ex + ey * ey < r * r - 1e-7) f(j * NX + i);
    }
}
const mark = WC.map(() => new Uint32Array(NL * NLAY)), vmark = new Uint32Array(NL); let pstamp = 0;
const buf = new Int32Array(NL * NLAY);
function paintList(net) {
  pstamp++; const st = pstamp, segs = net.segs.map(([l, w, a, b]) => [l, w, cx(a), cy(a), cx(b), cy(b)]), out = { sets: [], v: null };
  WC.forEach((q, k) => { let m = 0; const M = mark[k];
    for (const [l, w, x1, y1, x2, y2] of segs) eachSeg(x1, y1, x2, y2, CLR + w / 2 + q / 2, (c) => { const u = l * NL + c; if (M[u] !== st) { M[u] = st; buf[m++] = u; } });
    for (const c0 of net.vias) eachSeg(cx(c0), cy(c0), cx(c0), cy(c0), CLR + VR + q / 2, (c) => { for (let l = 0; l < NLAY; l++) { const u = l * NL + c; if (M[u] !== st) { M[u] = st; buf[m++] = u; } } });
    out.sets.push(buf.slice(0, m)); });
  let m = 0; const add = (c) => { if (vmark[c] !== st) { vmark[c] = st; buf[m++] = c; } };
  for (const [, w, x1, y1, x2, y2] of segs) eachSeg(x1, y1, x2, y2, CLR + w / 2 + VR, add);
  for (const c0 of net.vias) eachSeg(cx(c0), cy(c0), cx(c0), cy(c0), CLR + 2 * VR, add);
  out.v = buf.slice(0, m); return out;
}
const apply = (n, d) => { if (!n.paint) return; n.paint.sets.forEach((s, k) => { for (const c of s) cnt[k][c] += d; }); for (const c of n.paint.v) vcnt[c] += d; };

// ---------- preplaced vias: power stitching that must exist ----------
const fixed = []; // [net, cell]
const holeR = 0.42;
function tryVia(net, x, y, sp = 0.5) {
  const c = cell(x, y), n = nid(net); if (vhard[c] !== 0 && vhard[c] !== n) return false;
  for (const [m, q] of fixed) { const d = Math.hypot(cx(q) - cx(c), cy(q) - cy(c)); if (d < (m === net ? sp : 2 * VR + CLR) - 1e-6) return false; }
  fixed.push([net, c]); return true;
}
const box = (ref, n) => pads.filter((p) => p.ref === ref && p.n === String(n));
const fillVias = (net, [x1, y1, x2, y2], pitch, m = 0.2) => { let k = 0; const nx = Math.max(0, Math.floor((x2 - x1 - 2 * m) / pitch + 1e-6)), ny = Math.max(0, Math.floor((y2 - y1 - 2 * m) / pitch + 1e-6)); const ox = (x1 + x2 - nx * pitch) / 2, oy = (y1 + y2 - ny * pitch) / 2; for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) k += tryVia(net, ox + i * pitch, oy + j * pitch, Math.min(0.5, pitch - 0.03)); return k; };
const rep = {};
// Kelvin taps under the shunt body, from the inner pad edges
const rs1 = box("RS1", 1)[0].box, rs2 = box("RS1", 2)[0].box, ky = (rs1[1] + rs1[3]) / 2;
const K1 = cell(rs1[2] + 0.35, ky), K2 = cell(rs2[0] - 0.35, ky);
for (const [k, n] of [[K1, "/VBAT"], [K2, "/VM"]]) if (vhard[k] !== 0 && vhard[k] !== nid(n)) { console.log("FENCED Kelvin via", n); process.exit(0); }
fixed.push(["/VBAT", K1], ["/VM", K2]);
for (const [ph, h, l, j] of [["A", 1, 2, 6], ["B", 3, 4, 7], ["C", 5, 6, 8]]) {
  const net = "/PHASE_" + ph; let k = 0;
  for (const p of box("Q" + l, 5)) k += fillVias(net, p.box, 0.55, 0.15);
  const m = box("J" + j, 1).find((p) => p.layers.includes("F")).box;
  k += fillVias(net, [m[0], m[1], m[2], m[3]], 0.65);
  rep[net] = k;
}
rep.BATn = fillVias("GND", box("J2", 1)[0].box, 1.1); rep.RS = fillVias("/VM", box("RS1", 2)[0].box, 0.6);
const slim = ([a, b, c, d]) => [(a + c) / 2 - 0.1, b, (a + c) / 2 + 0.1, d]; // one GND column per capacitor, or the VM plane gets walled off
for (const c of [21, 22, 23, 25, 26, 27, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38, 39, 40, 41, 42, 43]) { rep["C" + c] = fillVias("/VM", box("C" + c, 1)[0].box, 0.45, 0.19) + "/" + fillVias("GND", c % 4 === 3 && c < 32 ? box("C" + c, 2)[0].box : slim(box("C" + c, 2)[0].box), 0.45, 0.1); }
for (const [r, p] of [["U3", 29], ["U5", 25], ["U2", 7]]) rep[r] = fillVias("GND", box(r, p)[0].box, r === "U2" ? 0.6 : 0.85);
// ground vias along each low-side MOSFET, where its source current drops into the ground planes; the gate corner stays open
rep.SRC = 0; for (const r of ROWS) for (const [dy, x1] of [[1.65, 26.6], [-1.65, 23.7]]) for (let x = 22.6; x < x1; x += 0.45) rep.SRC += tryVia("GND", x, r + dy, 0.43);
const fixNet = {}; fixed.forEach(([n, c]) => (fixNet[n] ??= []).push(c));
for (const [net, c0] of fixed) { const n = nid(net), x = cx(c0), y = cy(c0), b = [x, y, x, y];
  WC.forEach((w, k) => eachNear(b, CLR + VR + w / 2, (c) => { for (let l = 0; l < NLAY; l++) own(hard[k], l * NL + c, n); })); eachNear(b, CLR + 2 * VR, (c) => own(vhard, c, n)); }
const holes = new Uint8Array(NL); fixed.forEach(([, c0]) => eachNear([cx(c0), cy(c0), cx(c0), cy(c0)], holeR, (c) => { if (c !== c0) holes[c] = 1; }));

// ---------- jobs ----------
const padCells = (p) => { const o = [], m = 0.04, [a, b, c, d] = p.box; for (const L of p.layers) { const l = L === "F" ? 0 : 3; for (let j = Math.ceil((b + m) / G - 1e-6); j <= Math.floor((d - m) / G + 1e-6); j++) for (let i = Math.ceil((a + m) / G - 1e-6); i <= Math.floor((c - m) / G + 1e-6); i++) o.push(l * NL + j * NX + i); if (!o.length) o.push(l * NL + cell((a + c) / 2, (b + d) / 2)); } return o; };
const viaCells = (c) => [0, 1, 2, 3, 4].map((l) => l * NL + c);
const WIDE = { "/SW": 2, "/VBUCK": 2 }, MID = /^\/(HO|LO|PHASE)_|VB\d|^Net-\(Q|^\+10V|^\+3V3/;
const byNet = {}; pads.forEach((p) => { if (p.net) (byNet[p.net] ??= []).push(p); });
const inOwnPour = (p) => { const x = (p.box[0] + p.box[2]) / 2, y = (p.box[1] + p.box[3]) / 2; return p.net !== "GND" && p.layers.some((l) => inZone(p.net, l, x, y)); };
const addJob = (net, groups, wc, plane) => { // all plane drops of a net are one job, so they never fight each other
  if (plane) { const j = jobs.find((q) => q.plane === plane); if (j) { j.tasks.push([groups[0], wc]); return; } }
  jobs.push({ net, n: nid(net), groups, wc, plane, tasks: plane ? [[groups[0], wc]] : null, segs: [], vias: [], paint: null });
};
for (const [net, ps] of Object.entries(byNet)) {
  if (net === "GND" || net === "/VM") {
    const done = new Set();
    for (const p of ps) {
      if (done.has(p.ref + p.n)) continue; done.add(p.ref + p.n);
      if (p.ref === "U4" && net === "/VM") { addJob(net, [padCells(p), viaCells(K2)], 0, null); continue; }
      const has = fixed.some(([m, c]) => m === net && cx(c) >= p.box[0] - 0.01 && cx(c) <= p.box[2] + 0.01 && cy(c) >= p.box[1] - 0.01 && cy(c) <= p.box[3] + 0.01);
      if (has || /^(Q|J)/.test(p.ref) || (net === "/VM" && inOwnPour(p))) continue;
      const wc = /^(D1|C6|C9|C10|U1)$/.test(p.ref) ? 2 : /^(FB1|C|U5|D2|J)/.test(p.ref) ? 1 : 0;
      addJob(net, [padCells(p)], wc, net);
    }
    continue;
  }
  if (net === "/VBAT") { addJob(net, [padCells(box("U4", 4)[0]), viaCells(K1)], 0, null); continue; }
  const pour = [], rest = []; const seen = {};
  for (const p of ps) { if (inOwnPour(p)) pour.push(...padCells(p)); else { const k = p.ref + "." + p.n; if (seen[k]) seen[k].push(...padCells(p)); else rest.push((seen[k] = padCells(p))); } }
  if (pour.length) { for (const c of fixNet[net] || []) pour.push(...viaCells(c)); rest.unshift(pour); }
  if (rest.length > 1) addJob(net, rest, WIDE[net] ?? (MID.test(net) ? 1 : 0), null);
}
// ---------- A* ----------
const g = new Float32Array(NL * NLAY), from = new Int32Array(NL * NLAY), st = new Uint32Array(NL * NLAY), closed = new Uint32Array(NL * NLAY); let stamp = 0;
let hk = new Float32Array(1 << 21), hv = new Int32Array(1 << 21), hn = 0;
const push = (k, v) => { let i = hn++; if (hn >= hk.length) { const a = new Float32Array(hk.length * 2); a.set(hk); hk = a; const b = new Int32Array(hv.length * 2); b.set(hv); hv = b; } while (i) { const p = (i - 1) >> 1; if (hk[p] <= k) break; hk[i] = hk[p]; hv[i] = hv[p]; i = p; } hk[i] = k; hv[i] = v; };
const pop = () => { const r = hv[0], k = hk[--hn], v = hv[hn]; let i = 0; for (;;) { let c = 2 * i + 1; if (c >= hn) break; if (c + 1 < hn && hk[c + 1] < hk[c]) c++; if (hk[c] >= k) break; hk[i] = hk[c]; hv[i] = hv[c]; i = c; } hk[i] = k; hv[i] = v; return r; };
const DX = [1, -1, 0, 0, 1, 1, -1, -1], DY = [0, 0, 1, -1, 1, -1, 1, -1], VIAC = 0.7, STRICT = { "/VBAT": 1 };
let pres = 0.5; const tmap = new Uint8Array(NL * NLAY);
function search(job, wc, src, tgt, plane) { const r = search0(job, wc, src, tgt, plane); if (tgt) for (const grp of tgt) for (const q of grp) tmap[q] = 0; return r; }
function search0(job, wc, src, tgt, plane) {
  stamp++; hn = 0; const n = job.n, hd = hard[wc], ct = cnt[wc], T = tgt ? tmap : null; let bx = null;
  if (tgt) { bx = tgt.map((grp) => { let a = 1e9, b = 1e9, c = -1, d = -1; for (const q of grp) { T[q] = 1; const i = (q % NL) % NX, j = Math.floor((q % NL) / NX); a = Math.min(a, i); c = Math.max(c, i); b = Math.min(b, j); d = Math.max(d, j); } return [a, b, c, d]; }); }
  const h = (i, j) => { if (!bx || plane) return 0; let m = 1e9; for (const [a, b, c, d] of bx) { const x = Math.max(a - i, 0, i - c), y = Math.max(b - j, 0, j - d); const v = x > y ? x + 0.4142 * y : y + 0.4142 * x; if (v < m) m = v; } return m * G; };
  const kel = job.net === "/VBAT" || (job.net === "/VM" && !plane);
  const near = new Set(); for (const c0 of job.vias) eachNear([cx(c0), cy(c0), cx(c0), cy(c0)], holeR, (c) => { if (c !== c0) near.add(c); });
  for (const q of src) { g[q] = 0; st[q] = stamp; from[q] = -1; push(h((q % NL) % NX, Math.floor((q % NL) / NX)), q); }
  let best = 1e9, end = -1;
  while (hn) {
    const kmin = hk[0], q = pop(); if (kmin >= best) break; if (closed[q] === stamp) continue; closed[q] = stamp;
    if (T && T[q]) return trace(q);
    const l = Math.floor(q / NL), c = q - l * NL, i = c % NX, j = (c - i) / NX, gq = g[q];
    const vok = (vhard[c] === 0 || vhard[c] === n) && !holes[c] && !near.has(c);
    if (plane && vok && (plane === "GND" ? !(cx(c) > 19.9 && 0) : inZone("/VM", "2", cx(c), cy(c)))) { const v = gq + VIAC * (1 + vhist[c]) + pres * vcnt[c] * 1.5; if (v < best) { best = v; end = q; } }
    const pf = from[q];
    for (let d = 0; d < 8; d++) {
      const a = i + DX[d], b = j + DY[d]; if (a < 0 || b < 0 || a >= NX || b >= NY) continue; const u = l * NL + b * NX + a;
      if (closed[u] === stamp) continue; const o = hd[u]; if (o !== 0 && o !== n) continue; if (kel && mult[u] > 1.2 && !T[u]) continue;
      const turn = pf >= 0 && u - q !== q - pf ? 0.012 : 0;
      const w = gq + (d < 4 ? G : G * 1.4142) * (mult[u] * (1 + hist[u]) + pres * ct[u] * 6) + turn;
      if (st[u] !== stamp || w < g[u] - 1e-6) { st[u] = stamp; g[u] = w; from[u] = q; push(w + h(a, b), u); }
    }
    if (vok) for (let m = 0; m < NLAY; m++) { if (m === l) continue; const u = m * NL + c; if (closed[u] === stamp) continue; const w = gq + VIAC * (1 + vhist[c]) + pres * vcnt[c] * 1.5; if (st[u] !== stamp || w < g[u] - 1e-6) { st[u] = stamp; g[u] = w; from[u] = q; push(w + h(i, j), u); } }
  }
  if (end >= 0) { const p = trace(end); p.via = end % NL; return p; }
  return null;
}
const trace = (q) => { const p = []; while (q >= 0) { p.push(q); q = from[q]; } return p.reverse(); };
function addPath(job, p, w) {
  let i = 0; while (i < p.length - 1) { const l = Math.floor(p[i] / NL); if (Math.floor(p[i + 1] / NL) !== l) { const c = p[i] % NL; if (!job.vias.includes(c) && !(fixNet[job.net] || []).includes(c)) job.vias.push(c); i++; continue; }
    const d = p[i + 1] - p[i]; let k = i + 1; while (k < p.length - 1 && p[k + 1] - p[k] === d && Math.floor(p[k + 1] / NL) === l) k++; job.segs.push([l, w, p[i] % NL, p[k] % NL]); i = k; }
  if (p.via !== undefined && !job.vias.includes(p.via)) job.vias.push(p.via);
}
function route(job) {
  apply(job, -1); job.segs = []; job.vias = []; job.paint = null; job.ok = true; job.cells = [];
  const left = job.groups.slice(); let tree = left.shift().slice();
  if (job.plane) for (const [cells, w0] of job.tasks) { let p = null; const own = job.vias.length ? [job.vias.flatMap(viaCells)] : null;
    for (let k = w0; k >= 0 && !p; k--) { p = search(job, k, cells, own, job.plane); if (p) { addPath(job, p, WC[k]); job.cells.push([k, p]); } } if (!p) job.ok = false; }
  else while (left.length) {
    let p = null, k = job.wc; for (; k >= 0 && !p; k--) { p = search(job, k, tree, left, null); if (p) { addPath(job, p, WC[k]); job.cells.push([k, p]); } }
    if (!p) { job.ok = false; break; }
    const e = p[p.length - 1], gi = left.findIndex((x) => x.includes(e)); tree.push(...left[gi], ...p); for (const v of job.vias) tree.push(...viaCells(v)); left.splice(gi, 1);
  }
  job.paint = paintList(job); apply(job, 1);
}
// conflicts of a routed job, not counting its own paint
function conflicts(job, upd) {
  apply(job, -1); let s = 0;
  for (const [k, p] of job.cells) for (const q of p) if (cnt[k][q]) { s++; if (upd) hist[q] += 0.35; }
  for (const c of job.vias) if (vcnt[c]) { s += 5; if (upd) vhist[c] += 0.6; }
  apply(job, 1); return s;
}
const same = (a, b) => a.net === b.net;
// same-net jobs may touch: give them zero mutual cost by grouping paints of plane jobs per net is not needed; they rarely meet
if (process.env.CHECK) { // which terminals are fenced in by pads alone?
  const p0 = pres; pres = 0;
  for (const j of jobs) for (const grp of j.tasks ? j.tasks.map((q) => q[0]) : j.groups) {
    const seen = new Uint8Array(NL * NLAY), q = grp.slice(); q.forEach((c) => (seen[c] = 1)); let k = 0, vv = 0;
    while (q.length) { const u = q.pop(), l = Math.floor(u / NL), c = u % NL; k++; const go = (w) => { if (!seen[w] && (hard[0][w] === 0 || hard[0][w] === j.n)) { seen[w] = 1; q.push(w); } };
      go(u + 1); go(u - 1); go(u + NX); go(u - NX); if ((vhard[c] === 0 || vhard[c] === j.n) && !holes[c]) { vv++; for (let m = 0; m < NLAY; m++) go(m * NL + c); } }
    if (k < 60000) { const c = grp[0] % NL; console.log("FENCED", j.net, pads.filter((p) => p.net === j.net && cx(c) >= p.box[0] && cx(c) <= p.box[2] && cy(c) >= p.box[1] && cy(c) <= p.box[3]).map((p) => p.ref + "." + p.n).join(","), "cells", k, "vias", vv); }
  }
  pres = p0; process.exit(0);
}
const t0 = Date.now(), lim = +secs * 1000; let order = jobs.slice().sort((a, b) => a.groups.length - b.groups.length || rnd() - 0.5), best = null, it = 0;
order = order.filter((j) => j.plane).concat(order.filter((j) => !j.plane));
// Warm start: WARM=<file saved by an earlier run> keeps every trace that still fits the (nudged) parts.
const sig = (j) => (j.tasks ? j.tasks.map((q) => q[0]) : j.groups).map((g) => g.join()).join("|");
const warm = process.env.WARM ? JSON.parse(fs.readFileSync(process.env.WARM)) : null; let kept = 0;
const fits = (j, w) => w && w.net === j.net && w.ok && w.sig === sig(j)
  && w.cells.every(([k, p]) => p.every((q) => hard[k][q] === 0 || hard[k][q] === j.n)) && w.vias.every((c) => (vhard[c] === 0 || vhard[c] === j.n) && !holes[c]);
const cold = [];
for (const j of order) { const w = warm && warm.find((q) => q.net === j.net && q.i === jobs.indexOf(j)); if (fits(j, w)) { j.segs = w.segs; j.vias = w.vias; j.cells = w.cells; j.ok = true; j.paint = paintList(j); apply(j, 1); kept++; } else cold.push(j); }
if (warm) pres = 3; cold.forEach(route);
for (; !best || Date.now() - t0 < lim; it++) {
  const bad = jobs.filter((j) => { j.c = j.ok ? conflicts(j, true) : 999; return j.c > 0; }), sc = bad.reduce((s, j) => s + j.c, 0);
  if (!best || sc < best.sc) best = { sc, n: bad.length, names: bad.map((j) => j.net + (j.ok ? "" : "!FAIL") + ":" + j.groups[0].length), snap: jobs.map((j, i) => ({ i, net: j.net, segs: j.segs, vias: j.vias, cells: j.cells, ok: j.ok })) };
  if (process.env.LOG && it % 5 === 0) console.log(it, ((Date.now() - t0) / 1000).toFixed(1), "pres", pres.toFixed(1), "bad", bad.length, "cells", sc, bad.slice(0, 14).map((j) => j.net + (j.ok ? "" : "!") + j.c).join(" "));
  if (!bad.length) break;
  pres = Math.min(pres * 1.15, 12); bad.sort(() => rnd() - 0.5); bad.forEach(route);
}
// ---------- stitching ----------
const tracks = [], vias = fixed.map(([n, c]) => [n, +cx(c).toFixed(3), +cy(c).toFixed(3)]);
for (const j of best.snap) { for (const [l, w, a, b] of j.segs) tracks.push([j.net, LN[l], w, [+cx(a).toFixed(3), +cy(a).toFixed(3)], [+cx(b).toFixed(3), +cy(b).toFixed(3)]]); for (const c of j.vias) vias.push([j.net, +cx(c).toFixed(3), +cy(c).toFixed(3)]); }
tracks.push(["/VBAT", "F", 0.25, [+(rs1[2] - 0.3).toFixed(3), +cy(K1).toFixed(3)], [+cx(K1).toFixed(3), +cy(K1).toFixed(3)]], ["/VM", "F", 0.25, [+(rs2[0] + 0.3).toFixed(3), +cy(K2).toFixed(3)], [+cx(K2).toFixed(3), +cy(K2).toFixed(3)]]);
let st1 = {};
if (best.sc === 0) for (const [net, pitch, ok] of [["/VM", 0.7, (x, y) => inZone("/VM", "F", x, y) && inZone("/VM", "2", x, y) && x > 11.9], ["GND", 0.7, (x, y) => x < XF + 0.85 && (x < XC || ROWS.every((r) => Math.abs(y - r) > 1.25))]]) {
  const n = nid(net);
  for (let y = 0.45; y <= H - 0.45; y += 0.15) for (let x = 0.45; x <= W - 0.45; x += 0.15) {
    const c = cell(x, y); if (!ok(x, y) || (vhard[c] !== 0 && vhard[c] !== n) || vcnt[c] || holes[c]) continue;
    if (vias.some(([m, a, b]) => Math.hypot(a - cx(c), b - cy(c)) < (m === net ? pitch : 2 * VR + CLR))) continue;
    vias.push([net, +cx(c).toFixed(3), +cy(c).toFixed(3)]); st1[net] = (st1[net] || 0) + 1;
  }
}
for (let i = vias.length - 1; i > 0; i--) if (vias.findIndex((v) => v[1] === vias[i][1] && v[2] === vias[i][2] && v[0] === vias[i][0]) < i) vias.splice(i, 1);
if (process.env.SAVEWARM) fs.writeFileSync(process.env.SAVEWARM, JSON.stringify(best.snap.map((s) => ({ ...s, sig: sig(jobs[s.i]) }))));
const placement = JSON.parse(fs.readFileSync(placeFile)); fs.writeFileSync(outFile, JSON.stringify({ score: best.sc, placement: placement.res || placement, tracks, vias }));
const len = tracks.reduce((s, t) => s + Math.hypot(t[3][0] - t[4][0], t[3][1] - t[4][1]), 0);
console.log(`${outFile} jobs ${jobs.length} iters ${it} ${((Date.now() - t0) / 1000).toFixed(0)}s conflicts ${best.sc} in ${best.n} len ${len.toFixed(0)}mm vias ${vias.length} stitch ${JSON.stringify(st1)}\n  ${best.names.join(" ")}\n  ${JSON.stringify(rep)}`);
