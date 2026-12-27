// SPDX-License-Identifier: MIT
// Draws docs/images/wiring-quad.svg: four JaisorEsc boards on a quadcopter with a flight controller, PDB and 6S battery.
// Usage: node tools/make-wiring-diagram.js [output.svg]
// The ESC drawing uses the board's real pad positions in mm (x from the battery end, y from the BAT+ edge, seen from the top).
const fs = require("fs"), path = require("path");
const out = process.argv[2] || path.join(__dirname, "..", "docs", "images", "wiring-quad.svg");
const W = 1600, H = 1450, CX = 800, CY = 600, K = 7.6; // K: px per mm on the ESC
const C = { pos: "#d62828", neg: "#1d1d1f", sig: "#c26a00", gnd: "#59616e", ph: "#2563eb", pcb: "#14532d", gold: "#f2c94c", ink: "#1f2937", sub: "#374151", bg: "#c3c6cb", frame: "#e4e6e9", halo: "#eff0f2" };
const o = [], add = (s) => o.push(s), f = (v) => +v.toFixed(1);
const rect = (x, y, w, h, fill, r = 0, extra = "") => `<rect x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}" rx="${r}" fill="${fill}" ${extra}/>`;
const circ = (x, y, r, fill, extra = "") => `<circle cx="${f(x)}" cy="${f(y)}" r="${r}" fill="${fill}" ${extra}/>`;
const text = (x, y, s, size = 20, o2 = {}) => `<text x="${f(x)}" y="${f(y)}" font-size="${size}" font-weight="${o2.b ? 700 : 400}" fill="${o2.c || C.ink}" text-anchor="${o2.a || "middle"}">${s}</text>`;
// A wire with a white edge, so crossings read clearly. a, b: ends; da, db: directions in which the wire leaves each end.
// tail: an optional straight run from the second end to a final point.
const wire = (a, da, b, db, color, w, bend = 0.45, tail) => {
  const d = Math.hypot(b[0] - a[0], b[1] - a[1]) * bend;
  const p = `M${f(a[0])} ${f(a[1])}C${f(a[0] + da[0] * d)} ${f(a[1] + da[1] * d)} ${f(b[0] + db[0] * d)} ${f(b[1] + db[1] * d)} ${f(b[0])} ${f(b[1])}${tail ? `L${f(tail[0])} ${f(tail[1])}` : ""}`;
  return `<path d="${p}" fill="none" stroke="${C.halo}" stroke-width="${w + 4}" stroke-linejoin="round"/><path d="${p}" fill="none" stroke="${color}" stroke-width="${w}" stroke-linecap="round"/>`;
};

// Betaflight's default motor order, "props in" directions.
const arms = [
  { n: 1, sx: 1, sy: 1, name: "rear right", cw: true }, { n: 2, sx: 1, sy: -1, name: "front right", cw: false },
  { n: 3, sx: -1, sy: 1, name: "rear left", cw: false }, { n: 4, sx: -1, sy: -1, name: "front left", cw: true },
];
const DX = 570, DY = 370, L = Math.hypot(DX, DY), ESC = 425, BL = 32, BW = 16.7; // BL, BW: board size in mm
for (const a of arms) {
  a.u = [(a.sx * DX) / L, (a.sy * DY) / L]; a.ang = Math.atan2(a.u[1], a.u[0]); a.m = [CX + a.sx * DX, CY + a.sy * DY]; a.e = [CX + a.u[0] * ESC, CY + a.u[1] * ESC];
  a.at = (x, y) => [a.e[0] + Math.cos(a.ang) * x - Math.sin(a.ang) * y, a.e[1] + Math.sin(a.ang) * x + Math.cos(a.ang) * y]; // local px, x outwards
  a.mm = (x, y) => a.at((x - BL / 2) * K, (y - BW / 2) * K);
  a.in = [-a.u[0], -a.u[1]];
}

add(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" font-family="Segoe UI, Helvetica, Arial, sans-serif" role="img" aria-labelledby="t d">`);
add(`<title id="t">Example quadcopter wiring with four JaisorEsc boards</title><desc id="d">A 6S battery feeds a power distribution board. The board feeds four ESCs, one per arm, each with its own capacitor, and 5 V to the flight controller. Each ESC gets a signal and a ground wire from the flight controller and drives one motor with three wires.</desc>`);
add(rect(0, 0, W, H, C.bg, 28)); // mid grey, so it sits well on light and dark pages
add(text(CX, 52, "Example 6S quadcopter wiring", 32, { b: 1 }));

// frame
for (const a of arms) {
  add(circ(...a.m, 152, "#d2d5d9", 'stroke="#868d97" stroke-width="2" stroke-dasharray="7 7"'));
}
for (const a of arms) add(`<line x1="${CX}" y1="${CY}" x2="${f(a.m[0])}" y2="${f(a.m[1])}" stroke="${C.frame}" stroke-width="150" stroke-linecap="round"/>`);
add(rect(CX - 150, CY - 265, 300, 530, C.frame, 46));
for (const a of arms) add(circ(...a.m, 78, C.frame));
for (const [x, y] of [[-128, -240], [128, -240], [-128, 240], [128, 240]]) add(circ(CX + x, CY + y, 8, C.bg, 'stroke="#868d97" stroke-width="3"'));
add(`<path d="M${CX} 92l22 34h-14v34h-16v-34h-14z" fill="#5b6470"/>`); add(text(CX, 190, "FRONT", 20, { b: 1, c: C.sub }));

// part positions
const FC = [CX, CY - 150], PD = [CX, CY + 135], fw = 76, fh = 76, pw = 96, ph = 82;
const fcPad = (a, k) => [FC[0] + a.sx * (fw - 11), FC[1] + a.sy * 38 + (k ? 13 : -13) * 1];
const pdPad = (a, pos) => [PD[0] + a.sx * (pw - 15), PD[1] + (a.sy < 0 ? -42 : 34) + ((pos ? -1 : 1) * a.sx * 15)];

// signal wires go under everything: SIG and G are on the ESC's underside, and the wires come out on the side facing forward
for (const a of arms) for (const [k, x, c] of [[0, 3.4, C.sig], [1, 1.2, C.gnd]]) {
  const y = a.sx > 0 ? 0 : BW, out = a.sx > 0 ? -1 : 1, n = [-Math.sin(a.ang) * out, Math.cos(a.ang) * out];
  add(wire(fcPad(a, k), [a.sx, 0], a.mm(x, y + out * 0.4), n, c, 4.5, a.sy < 0 ? 0.45 : 0.4, a.mm(x, BW / 2 + out * 4)));
}
// battery wires run straight past the capacitor, then to the PDB
for (const a of arms) for (const pos of [0, 1]) { const y = pos ? -37 : 37; add(wire(pdPad(a, pos), [a.sx, 0], a.at(-205, y), a.in, pos ? C.pos : C.neg, 9, a.sy < 0 ? 0.5 : 0.35, a.at(-111, y))); }
// motor wires
for (const a of arms) for (const y of [2.85, 8.4, 13.95]) add(wire(a.mm(30, y), a.u, [a.m[0] - a.u[0] * 50 - a.u[1] * (y - BW / 2) * 4.1 , a.m[1] - a.u[1] * 50 + a.u[0] * (y - BW / 2) * 4.1], a.in, C.ph, 8, 0.3));

// ESCs, seen from the top
for (const a of arms) {
  const g = [], R = (x, y, w, h, c, r = 2) => g.push(rect(x * K, y * K, w * K, h * K, c, r));
  R(0, 0, BL, BW, C.pcb, 5); R(0.3, 0.35, 4.2, 7.4, C.gold, 5); R(0.3, 8.95, 4.2, 7.4, C.gold, 5);
  for (const y of [0.45, 6, 11.55]) R(28.05, y, 3.7, 4.8, C.gold, 5);
  R(14.9, 0.45, 1.3, 15.3, C.gold, 1); R(12.2, 0.45, 2.75, 2.4, C.gold, 1);
  R(4.8, 0.4, 7, 3.4, "#cbd5e1", 1); R(5.7, 0.4, 5.2, 3.4, "#111827", 1); R(9.7, 4.85, 4, 4, "#1f2937"); R(5.2, 5.4, 2.8, 1.6, "#1f2937"); R(12.7, 10, 1, 0.5, "#ef4444", 1); R(12.7, 11.05, 1, 0.5, "#22c55e", 1);
  for (const y of [4.1, 9.4, 14.5]) { for (const x of [16.55, 18.85, 21.15]) R(x, y - 2.7, 1.6, 3.3, "#a97155", 1); R(23.5, y - 1.65, 3.3, 3.3, "#1f2937"); }
  g.push(`<g transform="translate(${5 * K} ${12.6 * K}) scale(0.26)" fill="#fff"><path d="M9.97 30.35 20.59 11.96 15.76 3.59 0 30.89 15.46 57.67 20.6 48.76zM92.16 57.67 107.6 30.89 91.85 3.59 87.02 11.96 97.64 30.35 87 48.76z"/><path fill-rule="evenodd" d="M71.36 0H36.3L18.8 30.35 36.3 60.7H71.36L88.9 30.35zM66.1 51.6H41.57L29.3 30.35 41.57 9.1H66.1L78.37 30.35z"/><path d="M53.84 16.33H67.86V44.37H39.82V30.35H46.83V37.36H60.85V23.34H53.84z"/></g>`);
  add(`<g transform="translate(${f(a.e[0])} ${f(a.e[1])}) rotate(${f((a.ang * 180) / Math.PI)}) translate(${(-BL / 2) * K} ${(-BW / 2) * K})">${g.join("")}</g>`);
  add(text(...((p) => [p[0], p[1] + 10])(a.mm(2.4, 4.05)), "+", 30, { b: 1 })); add(text(...((p) => [p[0], p[1] + 9])(a.mm(2.4, 12.65)), "−", 30, { b: 1 }));
  // capacitor across the battery pads
  const c = a.at(-177, 0), r = 21;
  add(wire(a.at(-158, -8), a.u, a.mm(0.9, 6), a.in, C.pos, 4, 0.3)); add(wire(a.at(-158, 8), a.u, a.mm(0.9, 10.7), a.in, C.neg, 4, 0.3));
  add(circ(...c, r, "#334155", 'stroke="#0f172a" stroke-width="2"'));
  const s = a.ang + (Math.PI / 2), q = (t) => [c[0] + r * Math.cos(t), c[1] + r * Math.sin(t)], q1 = q(s - 0.75), q2 = q(s + 0.75);
  add(`<path d="M${f(q1[0])} ${f(q1[1])}A${r} ${r} 0 0 1 ${f(q2[0])} ${f(q2[1])}z" fill="#e2e8f0"/>`);
  const lp = a.at(8, a.sy * a.sx * 94); add(text(lp[0], lp[1] + 7, `ESC ${a.n}`, 22, { b: 1 }));
}
// motors
for (const a of arms) {
  const [x, y] = a.m; add(circ(x, y, 56, "#374151", 'stroke="#111827" stroke-width="3"')); for (let i = 0; i < 9; i++) { const t = (i * Math.PI * 2) / 9; add(circ(x + 41 * Math.cos(t), y + 41 * Math.sin(t), 7, "#b87333")); }
  add(circ(x, y, 27, "#9ca3af")); add(text(x, y + 8, `M${a.n}`, 22, { b: 1, c: "#111827" }));
  const r = 118, up = a.sy < 0 ? -1 : 1, t0 = (up * Math.PI) / 2, dir = a.cw ? 1 : -1, p = (t) => [x + r * Math.cos(t), y + r * Math.sin(t)], s = p(t0 - dir * 0.5), e = p(t0 + dir * 0.5);
  add(`<path d="M${f(s[0])} ${f(s[1])}A${r} ${r} 0 0 ${a.cw ? 1 : 0} ${f(e[0])} ${f(e[1])}" fill="none" stroke="#4b5563" stroke-width="5" marker-end="url(#ar)"/>`);
  add(text(x, y + up * 180 + (up > 0 ? 8 : 0), `Motor ${a.n}, ${a.name}, ${a.cw ? "clockwise" : "counterclockwise"}`, 19, { c: C.sub }));
}
add(`<defs><marker id="ar" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="3.6" markerHeight="3.6" orient="auto"><path d="M0 0 10 5 0 10z" fill="#4b5563"/></marker></defs>`);

// 5 V from PDB to flight controller
for (const [x, c] of [[-14, C.pos], [14, C.neg]]) add(wire([PD[0] + x, PD[1] - ph + 10], [0, -1], [FC[0] + x, FC[1] + fh - 10], [0, 1], c, 5, 0.3));
// flight controller
add(rect(FC[0] - fw, FC[1] - fh, fw * 2, fh * 2, "#1e293b", 12)); add(rect(FC[0] - 21, FC[1] - 21, 42, 42, "#0b1220", 4, `transform="rotate(45 ${FC[0]} ${FC[1]})"`));
add(text(FC[0], FC[1] - fh - 14, "Flight controller", 21, { b: 1 })); add(`<path d="M${FC[0]} ${FC[1] - 15}l9 14h-18z" fill="#fff"/>`);
for (const a of arms) for (const k of [0, 1]) { const p = fcPad(a, k); add(circ(...p, 6.5, C.gold)); add(text(p[0] - a.sx * 11, p[1] + 5, k ? "G" : `M${a.n}`, 14, { c: "#fff", b: 1, a: a.sx > 0 ? "end" : "start" })); }
for (const [x, s] of [[-14, "5V"], [14, "G"]]) { add(circ(FC[0] + x, FC[1] + fh - 10, 6.5, C.gold)); add(text(FC[0] + x + Math.sign(x) * 10, FC[1] + fh - 5, s, 13, { c: "#fff", b: 1, a: x < 0 ? "end" : "start" })); }
// battery wires to the PDB
const BY = 1075;
for (const [x, c] of [[-24, C.pos], [24, C.neg]]) add(wire([PD[0] + x, PD[1] + ph - 14], [0, 1], [CX + x, BY - 78], [0, -1], c, 13, 0.3));
// PDB
add(rect(PD[0] - pw, PD[1] - ph, pw * 2, ph * 2, "#7f1d1d", 12)); add(text(PD[0], PD[1] - 6, "PDB", 26, { b: 1, c: "#fff" })); add(text(PD[0], PD[1] + 16, "power distribution", 13, { c: "#fecaca" }));
for (const a of arms) for (const pos of [0, 1]) { const p = pdPad(a, pos); add(rect(p[0] - 11, p[1] - 11, 22, 22, C.gold, 4)); add(text(p[0], p[1] + 7, pos ? "+" : "−", 20, { b: 1 })); }
for (const [x, s] of [[-14, "5V"], [14, "G"]]) { add(circ(PD[0] + x, PD[1] - ph + 11, 6.5, C.gold)); add(text(PD[0] + x + Math.sign(x) * 10, PD[1] - ph + 16, s, 13, { c: "#fff", b: 1, a: x < 0 ? "end" : "start" })); }
for (const [x, s] of [[-24, "+"], [24, "−"]]) { add(rect(PD[0] + x - 15, PD[1] + ph - 32, 30, 26, C.gold, 4)); add(text(PD[0] + x, PD[1] + ph - 11, s, 24, { b: 1 })); }
// connector and battery
add(`<path d="M${CX - 44} ${BY - 92}h88v30l-10 12h-68l-10-12z" fill="#facc15" stroke="#a16207" stroke-width="2"/>`); add(text(CX, BY - 66, "XT60 / XT90", 12, { b: 1 }));
for (const [x, c] of [[-24, C.pos], [24, C.neg]]) add(`<line x1="${CX + x}" y1="${BY - 49}" x2="${CX + x}" y2="${BY}" stroke="${c}" stroke-width="13"/>`);
add(rect(CX - 185, BY, 370, 118, "#1f2937", 14)); for (let i = 1; i < 6; i++) add(`<line x1="${CX - 185 + (i * 370) / 6}" y1="${BY + 8}" x2="${CX - 185 + (i * 370) / 6}" y2="${BY + 110}" stroke="#4b5563" stroke-width="2"/>`);
add(rect(CX - 125, BY + 24, 250, 70, "#f8fafc", 8)); add(text(CX, BY + 55, "6S LiPo battery", 24, { b: 1 })); add(text(CX, BY + 80, "22.2 V nominal, 25.2 V full", 16, { c: C.sub }));

// legend and notes
const ly = 1232, lg = [[C.pos, 9, "Battery +"], [C.neg, 9, "Battery − / ground"], [C.ph, 8, "Motor phases, any order"], [C.sig, 4.5, "DShot signal and telemetry"], [C.gnd, 4.5, "Signal ground"]];
lg.forEach(([c, w, s], i) => { const y = ly + i * 32; add(`<line x1="60" y1="${y}" x2="116" y2="${y}" stroke="${c}" stroke-width="${w}" stroke-linecap="round"/>`); add(text(132, y + 6, s, 18, { a: "start" })); });
add(circ(88, ly + 5 * 32 + 2, 14, "#334155")); add(text(132, ly + 5 * 32 + 8, "1000 µF 35 V low-ESR capacitor, one per ESC", 18, { a: "start" }));
["Each ESC needs its own capacitor, right at its battery pads.", "SIG and G are on the underside of the ESC.", "No separate telemetry wire: it returns on the signal wire.", "The PDB must handle 25.2 V and the current of all four motors.", "No reverse-polarity protection: check + and − before plugging in.", "Swap any two motor wires to reverse a motor.", "Flight controller: 5 V from the PDB, or battery voltage if it takes 6S."].forEach((s, i) => { add(circ(960, ly + i * 32, 4, C.ink)); add(text(976, ly + i * 32 + 6, s, 18, { a: "start" })); });
add("</svg>");
fs.writeFileSync(out, o.join("\n") + "\n"); console.log("wrote", out);
