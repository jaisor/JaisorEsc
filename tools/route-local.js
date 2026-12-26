// SPDX-License-Identifier: MIT
// Moves one bottom test pad and reroutes only the named two-pin nets around it; all other copper stays fixed.
// Usage: node tools/route-local.js <pads.json from build-pcb.py> <layout.json> <layout.json out> <ref> <x> <y> <net,net,...> [seconds]   (net names without the leading slash)
// Plane stitching vias (/VM, GND) under the moved pad are dropped. Always run DRC and check-current.py afterwards.
const fs = require("fs");
const [, , padsFile, layFile, outFile, REF, X, Y, netArg, secs = "40"] = process.argv, tx = +X, ty = +Y;
const { pads, W, H } = JSON.parse(fs.readFileSync(padsFile)), L = JSON.parse(fs.readFileSync(layFile)), nets = netArg.split(",").map((n) => "/" + n);
const G = 0.05, NX = Math.round(W / G) + 1, NY = Math.round(H / G) + 1, N = NX * NY, LY = ["F", "3", "4", "B"], CLR = 0.16, VR = 0.175;
const width = (n) => Math.max(...L.tracks.filter((t) => t[0] === n).map((t) => t[2]));
for (const p of pads) if (p.ref === REF) { const w = (p.box[2] - p.box[0]) / 2, h = (p.box[3] - p.box[1]) / 2; p.box = [tx - w, ty - h, tx + w, ty + h]; }
const me = pads.find((p) => p.ref === REF);
const box = (x, y, b, r) => { const dx = Math.max(b[0] + r - x, 0, x - b[2] + r), dy = Math.max(b[1] + r - y, 0, y - b[3] + r); return Math.hypot(dx, dy) - r; };
const rad = (p) => (/^U/.test(p.ref) ? 0 : 0.2 * Math.min(p.box[2] - p.box[0], p.box[3] - p.box[1]));
const seg = (x, y, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy, t = l ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / l)) : 0; return Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy); };
const tracks = L.tracks.filter((t) => !nets.includes(t[0])), dropped = [];
const vias = L.vias.filter((v) => { if (nets.includes(v[0])) return false; const hit = v[0] !== me.net && box(v[1], v[2], me.box, rad(me)) < VR + CLR - 1e-6; if (hit) dropped.push(v); return !hit; });
if (dropped.some((v) => v[0] !== "/VM" && v[0] !== "GND")) { console.log(REF, tx, ty, "blocked by", JSON.stringify(dropped)); process.exit(1); }
for (const t of tracks) if (t[1] === "B" && t[0] !== me.net) for (let k = 0; k <= 40; k++) if (box(t[3][0] + ((t[4][0] - t[3][0]) * k) / 40, t[3][1] + ((t[4][1] - t[3][1]) * k) / 40, me.box, rad(me)) < t[2] / 2 + CLR - 0.006) { console.log(REF, tx, ty, "blocked by track", JSON.stringify(t)); process.exit(1); }
for (const p of pads) if (p !== me && p.layers.includes("B") && p.net !== me.net && Math.max(p.box[0] - me.box[2], me.box[0] - p.box[2], p.box[1] - me.box[3], me.box[1] - p.box[3]) < 0.195) { console.log(REF, tx, ty, "too close to", p.ref); process.exit(1); }
function around(x0, y0, x1, y1, m, f) { for (let j = Math.max(0, Math.floor((y0 - m) / G)); j <= Math.min(NY - 1, Math.ceil((y1 + m) / G)); j++) for (let i = Math.max(0, Math.floor((x0 - m) / G)); i <= Math.min(NX - 1, Math.ceil((x1 + m) / G)); i++) f(j * NX + i, i * G, j * G); }
function maps(net, extraT, extraV, only) { // blocked cells for track centres (per layer) and via centres
  const hw = width(net) / 2, tr = LY.map(() => new Uint8Array(N)), vi = new Uint8Array(N), e = 1e-3;
  if (!only) for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) { const d = Math.min(i * G, j * G, W - i * G, H - j * G), c = j * NX + i; if (d < 0.2 + hw) tr.forEach((m) => (m[c] = 1)); if (d < 0.25 + VR) vi[c] = 1; if (i * G + hw > 13.8) tr[2][c] = 1; }
  if (!only) for (const p of pads) if (p.net !== net) around(...p.box, 0.45, (c, x, y) => { const d = box(x, y, p.box, rad(p)); if (d < CLR + VR - e) vi[c] = 1; for (const l of p.layers) if (d < CLR + hw - e) tr[LY.indexOf(l)][c] = 1; });
  for (const t of only ? extraT : tracks) if (t[0] !== net) around(Math.min(t[3][0], t[4][0]), Math.min(t[3][1], t[4][1]), Math.max(t[3][0], t[4][0]), Math.max(t[3][1], t[4][1]), 0.6, (c, x, y) => { const d = seg(x, y, t[3], t[4]) - t[2] / 2; if (d < CLR + VR - e) vi[c] = 1; const l = LY.indexOf(t[1]); if (l >= 0 && d < CLR + hw - e) tr[l][c] = 1; });
  for (const v of only ? extraV : vias) around(v[1], v[2], v[1], v[2], 0.6, (c, x, y) => { const d = Math.hypot(x - v[1], y - v[2]); if (v[0] !== net) { if (d < 2 * VR + CLR - e) vi[c] = 1; if (d < VR + CLR + hw - e) tr.forEach((m) => (m[c] = 1)); } else if (d < 0.42) vi[c] = 1; });
  return { tr, vi };
}
const D = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.4142], [1, -1, 1.4142], [-1, 1, 1.4142], [-1, -1, 1.4142]];
const HARD = {}, hist = new Float32Array(5 * N);
function route(net, eT, eV, pres) { // other rerouted nets only cost extra, more each round
  const { tr, vi } = (HARD[net] ??= maps(net)), s2 = maps(net, eT, eV, true), P = pads.filter((p) => p.net === net); if (P.length !== 2) throw Error(net + " needs exactly two pads");
  const inside = (p, f) => around(...p.box, 0, (c, x, y) => { if (Math.min(x - p.box[0], p.box[2] - x, y - p.box[1], p.box[3] - y) >= 0.05) for (const l of p.layers) f(LY.indexOf(l) * N + c); });
  const dist = new Float32Array(4 * N).fill(1e9), prev = new Int32Array(4 * N).fill(-1), goal = new Uint8Array(4 * N), Q = [];
  inside(P[1], (s) => (goal[s] = 1));
  const push = (s, d, p) => { if (d < dist[s] - 1e-4) { dist[s] = d; prev[s] = p; const b = Math.round(d * 4); (Q[b] ??= []).push(s); } };
  inside(P[0], (s) => { if (!tr[(s / N) | 0][s % N]) push(s, 0, -1); });
  for (let b = 0; b < Q.length; b++) for (let k = 0; Q[b] && k < Q[b].length; k++) {
    const s = Q[b][k], d = dist[s], l = (s / N) | 0, c = s % N, i = c % NX, j = (c / NX) | 0; if (Math.round(d * 4) < b) continue;
    if (goal[s]) { const path = []; for (let q = s; q >= 0; q = prev[q]) path.push(q); return { d, path }; }
    for (const [dx, dy, w] of D) { const a = i + dx, e = j + dy; if (a < 0 || e < 0 || a >= NX || e >= NY) continue; const q = e * NX + a; if (!tr[l][q]) push(l * N + q, d + w * (l === 0 && a * G > 13.4 ? 4 : 1) * (1 + hist[l * N + q]) + (s2.tr[l][q] ? pres : 0), s); }
    if (!vi[c]) for (let m = 0; m < 4; m++) if (m !== l) push(m * N + c, d + 14 + hist[4 * N + c] * 6 + (s2.vi[c] ? 3 * pres : 0), s);
  }
  return null;
}
const pt = (c) => [+((c % NX) * G).toFixed(3), +(((c / NX) | 0) * G).toFixed(3)];
function emit(net, path) {
  const T = [], V = [], w = width(net); let a = path[0];
  for (let k = 1; k < path.length; k++) { const p = path[k - 1], q = path[k];
    if (((p / N) | 0) !== ((q / N) | 0)) { if (a !== p) T.push([net, LY[(p / N) | 0], w, pt(a % N), pt(p % N)]); V.push([net, ...pt(p % N)]); a = q; continue; }
    const r = path[k + 1]; if (r === undefined || r - q !== q - p) { T.push([net, LY[(q / N) | 0], w, pt(a % N), pt(q % N)]); a = q; } }
  return { T, V };
}
const t0 = Date.now(), R = {}; let best = null, it = 0, pres = 0.6, seed = 7, bad = nets;
const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
const rest = (n) => { const o = Object.keys(R).filter((k) => k !== n); return [o.flatMap((k) => R[k].T), o.flatMap((k) => R[k].V)]; };
for (; Date.now() - t0 < +secs * 1e3; it++) {
  for (const n of [...bad].sort(() => rnd() - 0.5)) { const q = route(n, ...rest(n), pres); if (!q) { console.log(REF, tx, ty, "walled in:", n); process.exit(1); } R[n] = { ...emit(n, q.path), path: q.path, d: q.d }; }
  bad = nets.filter((n) => { const s2 = maps(n, ...rest(n), true); let k = 0; const p = R[n].path; p.forEach((s, i) => { if (s2.tr[(s / N) | 0][s % N]) { hist[s] += 0.4; k++; } if (i && ((p[i - 1] / N) | 0) !== ((s / N) | 0) && s2.vi[s % N]) { hist[4 * N + (s % N)] += 1; k++; } }); return k; });
  if (!bad.length) { best = { cost: nets.reduce((s, n) => s + R[n].path.length, 0), T: nets.flatMap((n) => R[n].T), V: nets.flatMap((n) => R[n].V) }; break; }
  pres = Math.min(pres * 1.25, 40);
}
if (!best) { console.log(REF, tx, ty, "no route after", it, "rounds, still clashing:", bad.join(" ")); process.exit(1); }
L.placement[REF] = { ...L.placement[REF], x: tx, y: ty };
L.tracks = tracks.concat(best.T); L.vias = vias.concat(best.V); fs.writeFileSync(outFile, JSON.stringify(L));
console.log(REF, tx, ty, "ROUTED cost", best.cost.toFixed(0), "vias", best.V.length, "dropped", JSON.stringify(dropped), "rounds", it, ((Date.now() - t0) / 1000).toFixed(0) + "s");
