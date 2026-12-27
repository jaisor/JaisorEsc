// SPDX-License-Identifier: MIT
// Writes the project footprints into JaisorEsc.pretty.
// Usage: node tools/gen-footprints.js [project dir, default: repo root]
const fs = require("fs"), path = require("path"), crypto = require("crypto");
const DIR = path.join(process.argv[2] || path.join(__dirname, ".."), "JaisorEsc.pretty");
fs.mkdirSync(DIR, { recursive: true });
const uid = (k) => { const h = crypto.createHash("sha1").update("fp/" + k).digest("hex"); return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`; };
function footprint(name, descr, items, crt, body, refY) {
  let k = 0; const u = () => `(uuid "${uid(name + k++)}")`;
  const rect = (l, [a, b, c, d], w) => `\t(fp_rect (start ${a} ${b}) (end ${c} ${d}) (stroke (width ${w}) (type solid)) (fill no) (layer "${l}") ${u()})`;
  const prop = (n, v, y, l, hide) => `\t(property "${n}" "${v}" (at 0 ${y} 0) (layer "${l}") ${hide ? "(hide yes) " : ""}${u()} (effects (font (size 0.6 0.6) (thickness 0.1))))`;
  const pads = items.map((p) => {
    const net = p.n === undefined ? "" : p.n;
    return `\t(pad "${net}" ${p.drill ? "thru_hole circle" : `smd ${p.rr ? "roundrect" : "rect"}`} (at ${p.x} ${p.y}) (size ${p.w} ${p.h ?? p.w})${p.drill ? ` (drill ${p.drill})` : ""} (layers ${p.l.map((s) => `"${s}"`).join(" ")})${p.rr ? ` (roundrect_rratio ${p.rr})` : ""}${p.solid ? " (zone_connect 2)" : ""} ${u()})`;
  });
  fs.writeFileSync(path.join(DIR, name + ".kicad_mod"), `(footprint "${name}"\n\t(version 20260206)\n\t(generator "pcbnew")\n\t(generator_version "10.0")\n\t(layer "F.Cu")\n\t(descr "${descr}")\n${prop("Reference", "REF**", -refY, "F.SilkS")}\n${prop("Value", name, refY, "F.Fab")}\n${prop("Datasheet", "", 0, "F.Fab", true)}\n${prop("Description", "", 0, "F.Fab", true)}\n\t(attr smd)\n${Array.isArray(crt[0]) ? `\t(fp_poly (pts ${crt.map(([x, y]) => `(xy ${x} ${y})`).join(" ")}) (stroke (width 0.05) (type solid)) (fill no) (layer "F.CrtYd") ${u()})` : rect("F.CrtYd", crt, 0.05)}\n${rect("F.Fab", body, 0.1)}\n${pads.join("\n")}\n)\n`);
}
const CU = ["F.Cu", "F.Mask"], P = ["F.Paste"];
// Infineon PG-TSON-8-4, board pad per IQE013N04LM6 datasheet rev 2.0 figure 3. Pads 1-3 source, 4 gate, 5 drain (package pins 5-8).
const box = (n, x1, y1, x2, y2, l) => ({ n, x: +((x1 + x2) / 2).toFixed(4), y: +((y1 + y2) / 2).toFixed(4), w: +(x2 - x1).toFixed(4), h: +(y2 - y1).toFixed(4), l, solid: l === CU });
const at = (x, y, w, h) => ({ x, y, w, h, l: P });
footprint("Infineon_PG-TSON-8-4_3.3x3.3mm", "Infineon PG-TSON-8-4 source-down power MOSFET 3.3x3.3 mm, IQE013N04LM6 datasheet figure 3", [
  box(1, -1.23, -0.655, 1.23, 0.36, CU), box(1, -1.23, 0.36, 0.5, 1.225, CU),
  ...[-0.975, -0.325, 0.325].map((x, i) => box(i + 1, x - 0.175, 1.225, x + 0.175, 1.9, CU)),
  box(2, -0.5, 1.1, -0.15, 1.225, CU), box(3, 0.15, 1.1, 0.5, 1.225, CU),
  box(4, 0.8, 0.76, 1.15, 1.9, CU),
  box(5, -1.15, -1.45, 1.15, -1.1, CU), ...[-0.975, -0.325, 0.325, 0.975].map((x) => box(5, x - 0.175, -1.9, x + 0.175, -1.45, CU)),
  ...[-0.975, -0.325, 0.325, 0.975].map((x) => at(x, -1.675, 0.3, 0.4)), at(-0.595, -1.235, 1.06, 0.22), at(0.595, -1.235, 1.06, 0.22),
  ...[-0.43, 0.05].flatMap((y) => [at(-0.615, y, 1.1, 0.35), at(0.615, y, 1.1, 0.35)]), at(-0.372, 0.53, 1.59, 0.35), at(-0.372, 1.01, 1.59, 0.35),
  ...[-0.975, -0.325, 0.325].map((x) => at(x, 1.605, 0.3, 0.54)), at(0.975, 1.01, 0.3, 0.45), at(0.975, 1.65, 0.3, 0.45),
], [-1.75, -2, 1.75, 2], [-1.65, -1.65, 1.65, 1.65], 2.6);
const solder = (name, w, h, extra = [], m = 0.1) => footprint(name, `Wire solder pad ${w} x ${h} mm`, [{ n: 1, x: 0, y: 0, w, h, l: CU, rr: 0.08, solid: 1 }, ...extra], [-w / 2 - m, -h / 2 - m, w / 2 + m, h / 2 + m], [-w / 2, -h / 2, w / 2, h / 2], h / 2 + 0.6);
solder("Pad_Battery_4.2x7.4mm", 4.2, 7.4);
solder("Pad_1.5x1.9mm", 1.5, 1.9);
// Bare L-shaped pad for a copper strip soldered on by hand: from the shunt, then down past all three phases.
footprint("Pad_Bar_VM", "Bare pad for a copper strip, 1.3 x 15.3 mm with a 2.7 mm foot", [{ n: 1, x: 0, y: 0, w: 1.3, h: 15.3, l: CU, solid: 1 }, { n: 1, x: -2, y: -6.45, w: 2.7, h: 2.4, l: CU, solid: 1 }], [[-3.35, -7.65], [0.65, -7.65], [0.65, 7.65], [-0.65, 7.65], [-0.65, -5.25], [-3.35, -5.25]], [-0.65, -7.65, 0.65, 7.65], 8.3);
// Motor pad: full size on top, 2.2 mm deep on the bottom at the board edge (+X side).
solder("Pad_Motor_3.75x4.8mm", 3.75, 4.8, [{ n: 1, x: 0.775, y: 0, w: 2.2, h: 4.8, l: ["B.Cu", "B.Mask"], rr: 0.08, solid: 1 }], 0);
// Shunt: Yezhan ASR-S-3 (2512) land pattern from its datasheet: 7.0 overall, 3.4 wide, 1.8 long pads.
footprint("R_Shunt_2512_Yezhan_ASR", "2512 metal alloy current shunt, Yezhan ASR-S-3 recommended land pattern", [-2.6, 2.6].map((x, i) => ({ n: i + 1, x, y: 0, w: 1.8, h: 3.4, l: ["F.Cu", "F.Mask", "F.Paste"], solid: 1 })), [-3.6, -1.8, 3.6, 1.8], [-3.15, -1.55, 3.15, 1.55], 2.4);
footprint("TestPad_0.9x0.9mm", "Bare test pad 0.9 mm", [{ n: 1, x: 0, y: 0, w: 0.9, h: 0.9, l: CU, rr: 0.25 }], [-0.55, -0.55, 0.55, 0.55], [-0.45, -0.45, 0.45, 0.45], 1.1);
footprint("TestPad_1.4x1.9mm", "Bare power contact for a programming jig, 1.4 x 1.9 mm", [{ n: 1, x: 0, y: 0, w: 1.4, h: 1.9, l: CU, rr: 0.15, solid: 1 }], [-0.8, -1.05, 0.8, 1.05], [-0.7, -0.95, 0.7, 0.95], 1.6);
