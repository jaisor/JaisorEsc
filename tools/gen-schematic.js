// SPDX-License-Identifier: MIT
// Generates the JaisorEsc schematic for KiCad 10: a single-motor AM32 ESC, 3-6S, 50 A class.
// Usage: node tools/gen-schematic.js [project dir, default: repo root]
// WARNING: overwrites JaisorEsc.kicad_sch. Once you edit by hand in KiCad, stop using this.
const fs = require("fs"), crypto = require("crypto"), path = require("path");
const LIBDIR = "C:/Program Files/KiCad/10.0/share/kicad/symbols";
const PROJ = process.argv[2] || path.join(__dirname, "..");
const NAME = "JaisorEsc";
function uuid(key) {
  const h = crypto.createHash("sha1").update(`${NAME}/${key}`).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-${(8 | (parseInt(h[16], 16) & 3)).toString(16)}${h.slice(17, 20)}-${h.slice(20, 32)}`;
}
const r = (v) => Math.round(v * 1e4) / 1e4;
const P = (x, y) => ({ x: r(x), y: r(y) });

// ---------- library access ----------
function block(t, i) {
  let d = 0, q = false;
  for (let j = i; j < t.length; j++) {
    if (t[j] === '"' && t[j - 1] !== "\\") q = !q;
    if (q) continue;
    if (t[j] === "(") d++;
    else if (t[j] === ")" && --d === 0) return t.slice(i, j + 1);
  }
  throw new Error("unbalanced");
}
const findSym = (t, n) => {
  const k = t.indexOf(`\n\t(symbol "${n}"\n`);
  if (k < 0) throw new Error("symbol not found: " + n);
  return block(t, k + 2);
};
function propBlocks(s) {
  const out = {};
  for (let i = s.indexOf('\n\t\t(property "'); i >= 0; i = s.indexOf('\n\t\t(property "', i + 1)) {
    const b = block(s, i + 3);
    out[b.match(/^\(property "([^"]+)"/)[1]] = b;
  }
  return out;
}
function libSymbol(lib, name) {
  const t = fs.readFileSync(`${LIBDIR}/${lib}.kicad_sym`, "utf8").replace(/\r\n/g, "\n");
  let s = findSym(t, name);
  const ext = s.match(/\(extends "([^"]+)"\)/);
  if (ext) {
    const base = findSym(t, ext[1]);
    let flat = base.replace(`(symbol "${ext[1]}"`, `(symbol "${name}"`).split(`(symbol "${ext[1]}_`).join(`(symbol "${name}_`);
    const bp = propBlocks(base);
    for (const [k, v] of Object.entries(propBlocks(s)))
      flat = bp[k] ? flat.replace(bp[k], () => v) : flat.replace(`\n\t\t(symbol "${name}_`, () => `\n\t\t${v}\n\t\t(symbol "${name}_`);
    s = flat;
  }
  return s;
}
function pinsOf(t) {
  const out = {};
  for (const m of t.matchAll(/\(pin \w+ \w+\s*\(at ([-\d.]+) ([-\d.]+) (\d+)\)[\s\S]*?\(number "([^"]*)"/g)) out[m[4]] = { x: +m[1], y: +m[2] };
  return out;
}

// ---------- project symbols ----------
const font = "(effects (font (size 1.27 1.27)))";
function ic(name, w, h, meta, pins) {
  const pr = (n, v, x, y, hide) => `\t\t(property "${n}" "${v}"\n\t\t\t(at ${x} ${y} 0)\n\t\t\t${hide ? "(hide yes)\n\t\t\t" : ""}(effects (font (size 1.27 1.27))${hide ? "" : " (justify left)"})\n\t\t)`;
  const pin = ([num, nm, type, x, y, a]) =>
    `\t\t\t(pin ${type} line\n\t\t\t\t(at ${x} ${y} ${a})\n\t\t\t\t(length 2.54)\n\t\t\t\t(name "${nm}" ${font})\n\t\t\t\t(number "${num}" ${font})\n\t\t\t)`;
  return `\t(symbol "${name}"
		(pin_names
			(offset 1.016)
		)
		(exclude_from_sim no)
		(in_bom yes)
		(on_board yes)
${pr("Reference", "U", -w, h + 1.27)}
${pr("Value", name, -w + 7.62, h + 1.27)}
${pr("Footprint", meta.fp, 0, 0, true)}
${pr("Datasheet", meta.ds, 0, 0, true)}
${pr("Description", meta.desc, 0, 0, true)}
		(symbol "${name}_0_1"
			(rectangle
				(start ${-w} ${h})
				(end ${w} ${-h})
				(stroke (width 0.254) (type default))
				(fill (type background))
			)
		)
		(symbol "${name}_1_1"
${pins.map(pin).join("\n")}
		)
		(embedded_fonts no)
	)`;
}
const L = (w) => (n, nm, t, y) => [n, nm, t, -w - 2.54, y, 0];
const R = (w) => (n, nm, t, y) => [n, nm, t, w + 2.54, y, 180];
const B = (h) => (n, nm, t, x) => [n, nm, t, x, -h - 2.54, 90];
const mL = L(15.24), mR = R(15.24), mB = B(25.4);
const dL = L(10.16), dR = R(10.16), dB = B(27.94);
const bL = L(10.16), bR = R(10.16), bB = B(10.16);
const OWN = {
  AT32F421G8U7: ic("AT32F421G8U7", 15.24, 25.4, {
    fp: "Package_DFN_QFN:QFN-28-1EP_4x4mm_P0.4mm_EP2.4x2.4mm",
    ds: "https://www.arterychip.com/download/DS/DS_AT32F421_V2.02_EN.pdf",
    desc: "Arm Cortex-M4 MCU, 120 MHz, 64 KB flash, comparator, QFN-28 4x4 mm",
  }, [
    mL("17", "VDD", "power_in", 22.86), mL("5", "VDDA", "power_in", 20.32),
    mL("4", "NRST", "input", 15.24), mL("1", "BOOT0", "input", 12.7),
    mL("25", "PB4/SIGNAL", "bidirectional", 7.62), mL("27", "PB6/TLM_TX", "output", 5.08),
    mL("21", "PA13/SWDIO", "bidirectional", 0), mL("22", "PA14/SWCLK", "input", -2.54),
    mL("9", "PA3/CURR", "input", -7.62), mL("12", "PA6/VSENSE", "input", -10.16),
    mR("20", "PA10/AH", "output", 22.86), mR("19", "PA9/BH", "output", 20.32), mR("18", "PA8/CH", "output", 17.78),
    mR("15", "PB1/AL", "output", 12.7), mR("14", "PB0/BL", "output", 10.16), mR("13", "PA7/CL", "output", 7.62),
    mR("6", "PA0/BEMF_A", "input", 2.54), mR("10", "PA4/BEMF_B", "input", 0), mR("11", "PA5/BEMF_C", "input", -2.54), mR("7", "PA1/BEMF_COM", "input", -5.08),
    mR("2", "PF0", "bidirectional", -10.16), mR("3", "PF1", "bidirectional", -12.7), mR("8", "PA2", "bidirectional", -15.24), mR("23", "PA15", "bidirectional", -17.78), mR("24", "PB3", "bidirectional", -20.32), mR("26", "PB5/LED_G", "output", -22.86), mL("28", "PB7/LED_R", "output", -15.24),
    mB("16", "VSS", "power_in", -2.54), mB("29", "EP", "passive", 2.54),
  ]),
  NSG2065Q: ic("NSG2065Q", 10.16, 27.94, {
    fp: "Package_DFN_QFN:QFN-24-1EP_4x4mm_P0.5mm_EP2.6x2.6mm",
    ds: "https://www.lcsc.com/product-detail/C41414478.html",
    desc: "Three-phase half-bridge gate driver, 1.2/1.5 A, integrated bootstrap diodes, 200 ns dead time, QFN-24 4x4 mm",
  }, [
    dL("4", "VCC", "power_in", 25.4),
    dL("22", "HIN1", "input", 15.24), dL("23", "HIN2", "input", 12.7), dL("24", "HIN3", "input", 10.16),
    dL("1", "LIN1", "input", 5.08), dL("2", "LIN2", "input", 2.54), dL("3", "LIN3", "input", 0),
    ...["5", "7", "8", "21"].map((n, i) => dL(n, "NC", "no_connect", -10.16 - 2.54 * i)),
    dR("20", "VB1", "passive", 25.4), dR("18", "VS1", "passive", 17.78), dR("19", "HO1", "output", 15.24),
    dR("17", "VB2", "passive", 10.16), dR("15", "VS2", "passive", 2.54), dR("16", "HO2", "output", 0),
    dR("14", "VB3", "passive", -5.08), dR("12", "VS3", "passive", -12.7), dR("13", "HO3", "output", -15.24),
    dR("11", "LO1", "output", -20.32), dR("10", "LO2", "output", -22.86), dR("9", "LO3", "output", -25.4),
    dB("6", "COM", "power_in", -2.54), dB("25", "EP", "passive", 2.54),
  ]),
  LMR51606Y: ic("LMR51606Y", 10.16, 10.16, {
    fp: "Package_TO_SOT_SMD:SOT-23-6", ds: "https://www.ti.com/lit/ds/symlink/lmr51606.pdf",
    desc: "4-65 V, 0.6 A synchronous buck converter, 1.1 MHz, forced PWM (LMR51606YFDBVR), SOT-23-6",
  }, [
    bL("5", "VIN", "power_in", 7.62), bL("4", "EN", "input", 0),
    bR("1", "CB", "passive", 7.62), bR("6", "SW", "power_out", 0), bR("3", "FB", "input", -7.62),
    bB("2", "GND", "power_in", 0),
  ]),
  // Infineon source-down 3.3x3.3 FET on KiCad's generic S-S-S-G-D drawing.
  IQE013N04LM6: (() => {
    let s = libSymbol("Transistor_FET", "BSC026N08NS5").split("BSC026N08NS5").join("IQE013N04LM6");
    const set = (k, v) => (s = s.replace(new RegExp(`(\\(property "${k}" ")[^"]*"`), (_, a) => a + v + '"'));
    set("Datasheet", "https://www.infineon.com/assets/row/public/documents/24/49/infineon-iqe013n04lm6-datasheet-en.pdf");
    set("Description", "40 V, 205 A (Tc) N-channel OptiMOS 6, 1.35 mOhm max at 10 V, Qg 41 nC, source-down PG-TSON-8-4 3.3x3.3 mm");
    set("Footprint", "JaisorEsc:Infineon_PG-TSON-8-4_3.3x3.3mm");
    return "\t" + s;
  })(),
};
const SYMS = {};
function useSym(id) {
  if (SYMS[id]) return SYMS[id];
  const [lib, n] = id.split(":");
  const t = (lib === NAME ? OWN[n].replace(/^\t/, "") : libSymbol(lib, n)).replace(`(symbol "${n}"`, `(symbol "${id}"`);
  return (SYMS[id] = { text: t, pins: pinsOf(t) });
}

// ---------- drawing helpers ----------
function xf(p, rot, mir) {
  let x = p.x, y = -p.y;
  for (let i = 0; i < (rot / 90) % 4; i++) [x, y] = [y, -x];
  return { x: mir ? -x : x, y };
}
const PARTS = [], WIRES = [], LABELS = [], TEXTS = [], NCS = [], BOXES = [];
let pwrN = 0, flgN = 0;
function place(ref, id, x, y, o = {}) {
  const sym = useSym(id), p = { ref, id, x: r(x), y: r(y), rot: o.rot || 0, o, sym };
  p.pin = (n) => { const q = xf(sym.pins[n], p.rot, o.mirror); return P(p.x + q.x, p.y + q.y); };
  PARTS.push(p);
  return p;
}
function byPin(ref, id, n, at, o = {}) {
  const q = xf(useSym(id).pins[n], o.rot || 0, o.mirror);
  return place(ref, id, at.x - q.x, at.y - q.y, o);
}
function wire(...pts) { for (let i = 1; i < pts.length; i++) if (pts[i].x !== pts[i - 1].x || pts[i].y !== pts[i - 1].y) WIRES.push([pts[i - 1], pts[i]]); return pts[pts.length - 1]; }
const lab = (name, at, ang = 0) => LABELS.push({ name, at, ang });
const off = (p, dx, dy = 0) => P(p.x + dx, p.y + dy);
const pwr = (net, at) => place(`#PWR${String(++pwrN).padStart(3, "0")}`, `power:${net}`, at.x, at.y, { value: net, power: true });
const gnd = (at) => pwr("GND", at);
const flag = (at) => place(`#FLG${String(++flgN).padStart(2, "0")}`, "power:PWR_FLAG", at.x, at.y, { value: "PWR_FLAG", power: true });
const nc = (at) => NCS.push(at);
const stub = (p, dx, name) => { wire(p, off(p, dx)); lab(name, off(p, dx), dx < 0 ? 180 : 0); };
const text = (x, y, s, size = 1.27, bold) => TEXTS.push({ at: P(x, y), text: s, size, bold });
const box = (x1, y1, x2, y2, title) => { BOXES.push([x1, y1, x2, y2]); text(x1 + 1.5, y1 + 4, title, 2, true); };

const FP = {
  r: "Resistor_SMD:R_0402_1005Metric", r2: "Resistor_SMD:R_0201_0603Metric", sh: "JaisorEsc:R_Shunt_2512_Yezhan_ASR",
  c4: "Capacitor_SMD:C_0402_1005Metric", c2: "Capacitor_SMD:C_0201_0603Metric", c6: "Capacitor_SMD:C_0603_1608Metric", c8: "Capacitor_SMD:C_0805_2012Metric",
  c12: "Capacitor_SMD:C_1206_3216Metric",
  pad: "JaisorEsc:Pad_Battery_4.2x7.4mm", padM: "JaisorEsc:Pad_Motor_3.75x4.8mm", padS: "JaisorEsc:Pad_1.5x1.9mm", bar: "JaisorEsc:Pad_Bar_VM", led: "LED_SMD:LED_0402_1005Metric", tp: "JaisorEsc:TestPad_0.9x0.9mm", tpP: "JaisorEsc:TestPad_1.4x1.9mm",
};
const n = { R: 0, C: 0, TP: 0 };
const res = (v, at, o = {}) => byPin("R" + ++n.R, "Device:R", "1", at, { value: v, fp: FP.r, ...o });
const cap = (v, at, o = {}) => byPin("C" + ++n.C, "Device:C", "1", at, { value: v, fp: FP.c4, ...o });
const capG = (v, at, o) => { const c = cap(v, at, o); gnd(c.pin("2")); return c; };
const pad = (ref, name, at, o = {}) => byPin(ref, "Connector_Generic:Conn_01x01", "1", at, { value: name, fp: FP.pad, noBom: true, ...o });

// ---------- 1. battery input, bulk capacitors, shunt ----------
box(10.16, 12.7, 205.74, 58.42, "1. BATTERY INPUT  3-6S (9.9-25.2 V)");
const Y1 = 27.94;
const J1 = pad("J1", "BAT+", P(25.4, Y1), { mirror: true });
const J2 = pad("J2", "BAT-", P(25.4, Y1 + 15.24), { mirror: true });
gnd(wire(J2.pin("1"), off(J2.pin("1"), 5.08), off(J2.pin("1"), 5.08, 2.54)));
flag(J2.pin("1"));
const RS = byPin("RS1", "Device:R", "1", P(66.04, Y1), { rot: 90, value: "0.2m 1% 6W", mpn: "ASR-S-3-0.2F", fp: FP.sh, lcsc: "C695806", desc: "Current shunt; route Kelvin sense traces from the inner pad edges" });
wire(J1.pin("1"), RS.pin("1")); lab("VBAT", P(30.48, Y1));
const Y1end = 190.5;
const D1 = byPin("D1", "Device:D_Zener", "1", P(91.44, Y1), { rot: 270, value: "SMF26A", fp: "Diode_SMD:D_SOD-123F", mpn: "SMF26A", desc: "200 W unidirectional TVS, 26 V standoff, SOD-123FL" });
gnd(D1.pin("2"));
// C1 is off the board, across the battery pads. C2 is not used; the later numbers stay as they were.
{ const c = byPin("C" + ++n.C, "Device:C_Polarized", "1", P(43.18, Y1), { value: "1000u 35V low-ESR", fp: " ", offBoard: true, desc: "Low-ESR electrolytic, soldered across BAT+ / BAT- at the ESC with short leads; or two 470 uF 35 V (EEU-FR1V471) in parallel" }); gnd(c.pin("2")); n.C++; }
text(114.3, 35.56, "C1 mounts off the board, soldered across\\nBAT+ and BAT- together with the battery leads.");
wire(RS.pin("2"), P(Y1end, Y1)); lab("VM", P(78.74, Y1)); lab("VM", P(Y1end, Y1));

// ---------- 2. current and voltage sense ----------
box(210.82, 12.7, 410.21, 58.42, "2. CURRENT SENSE 20 mV/A  +  VOLTAGE SENSE 11:1");
{
  const y = 38.1, U = place("U4", "Amplifier_Current:INA280A3xDCK", 279.4, y, { value: "INA280A3", mpn: "INA280A3IDCKR", fieldsAt: [6.35, -7.62] });
  stub(U.pin("4"), -10.16, "VBAT"); stub(U.pin("5"), -10.16, "VM");
  text(218.44, 50.8, "Kelvin taps from the inner edges of RS1's pads.\\nFilter is after the amplifier (1k + 100n).");
  pwr("+3V3", U.pin("3")); gnd(U.pin("2"));
  capG("100n", P(309.88, 20.32), { fp: FP.c2 }); pwr("+3V3", P(309.88, 20.32));
  const o = res("1k", P(294.64, y), { rot: 90, fp: FP.r2 });
  wire(U.pin("1"), o.pin("1"));
  const f = capG("100n", P(309.88, y), { fp: FP.c2 }); wire(o.pin("2"), f.pin("1"), P(320.04, y)); lab("CURR", P(320.04, y));
  // battery voltage divider
  const x = 358.14, t = res("100k 1%", P(x, 25.4)); stub(t.pin("1"), -5.08, "VM");
  const k = res("10k 1%", t.pin("2"), { fp: FP.r2 }); gnd(k.pin("2"));
  const v = P(x + 20.32, t.pin("2").y); wire(t.pin("2"), v, off(v, 7.62)); capG("100n", v, { fp: FP.c2 }); lab("VSENSE", off(v, 7.62));
}

// ---------- 3. supplies ----------
box(10.16, 63.5, 205.74, 114.3, "3. SUPPLIES  VM -> +10V gate drive -> +3V3 logic");
{
  const U = place("U1", `${NAME}:LMR51606Y`, 78.74, 86.36, { value: "LMR51606Y", mpn: "LMR51606YFDBVR" });
  const y = U.pin("5").y;
  const FB = byPin("FB1", "Device:FerriteBead", "1", P(22.86, y), { rot: 90, value: "600R", fp: "Inductor_SMD:L_0402_1005Metric", mpn: "BLM15AG601SN1D", desc: "Ferrite bead, 600 ohm at 100 MHz, 0402" });
  stub(FB.pin("1"), -2.54, "VM");
  const a = capG("4.7u 50V", P(31.75, y), { fp: FP.c8 }), b = capG("100n 50V", P(50.8, y), {});
  wire(FB.pin("2"), a.pin("1"), b.pin("1"), P(63.5, y), U.pin("5")); wire(P(63.5, y), P(63.5, U.pin("4").y), U.pin("4"));
  flag(a.pin("1")); lab("VBUCK", P(39.37, y)); gnd(U.pin("2"));
  const cb = cap("100n 25V", P(97.79, U.pin("1").y)); wire(U.pin("1"), cb.pin("1"));
  const Lx = byPin("L1", "Device:L", "1", P(109.22, U.pin("6").y), { rot: 90, value: "22u", fp: "Inductor_SMD:L_Sunlord_SWPA3015S", mpn: "SWPA3015S220MT", desc: "Shielded 3x3x1.5 mm inductor, 22 uH" });
  wire(U.pin("6"), cb.pin("2"), Lx.pin("1")); lab("SW", P(91.44, U.pin("6").y));
  const yo = Lx.pin("2").y, ft = res("100k 1%", P(121.92, yo), { fp: FP.r2 }), fb = res("8.66k 1%", ft.pin("2"), { fp: FP.r2 }); gnd(fb.pin("2"));
  wire(U.pin("3"), ft.pin("2")); lab("FB_10V", P(100.33, U.pin("3").y));
  const c1 = capG("22u 25V", P(137.16, yo), { fp: FP.c8, mpn: "CL21A226MAQNNNE" }), c2 = capG("10u 25V", P(157.48, yo), { fp: FP.c8 });
  const LDO = place("U2", "Regulator_Linear:TLV76733DRVx", 180.34, yo + 2.54, { value: "TLV76733", fp: "Package_SON:WSON-6-1EP_2x2mm_P0.65mm_EP1x1.6mm", mpn: "TLV76733DRVR" });
  wire(Lx.pin("2"), ft.pin("1"), c1.pin("1"), c2.pin("1"), P(170.18, yo), LDO.pin("6"));
  wire(P(170.18, yo), P(170.18, LDO.pin("4").y), LDO.pin("4"));
  pwr("+10V", c2.pin("1")); flag(c1.pin("1"));
  wire(LDO.pin("7"), LDO.pin("3")); gnd(LDO.pin("3"));
  const o = capG("10u 10V", P(193.04, yo), { fp: FP.c6 });
  wire(LDO.pin("1"), P(190.5, yo), o.pin("1")); wire(LDO.pin("2"), P(190.5, LDO.pin("2").y), P(190.5, yo)); pwr("+3V3", o.pin("1"));
}

// ---------- 4. MCU ----------
box(210.82, 63.5, 410.21, 139.7, "4. MCU  AM32 target AT32DEV_F421");
{
  const U = place("U3", `${NAME}:AT32F421G8U7`, 320.04, 101.6, { value: "AT32F421G8U7", lcsc: "C2765098" });
  const l = (p, nm) => stub(U.pin(p), -5.08, nm), g = (p, nm) => stub(U.pin(p), 5.08, nm);
  l("5", "VDDA"); l("4", "NRST"); gnd(wire(U.pin("1"), off(U.pin("1"), -2.54), off(U.pin("1"), -2.54, 2.54))); l("25", "DSHOT"); l("21", "SWDIO"); l("22", "SWCLK"); l("9", "CURR"); l("12", "VSENSE");
  pwr("+3V3", wire(U.pin("17"), off(U.pin("17"), -5.08)));
  g("20", "AH"); g("19", "BH"); g("18", "CH"); g("15", "AL"); g("14", "BL"); g("13", "CL"); g("6", "BEMF_A"); g("10", "BEMF_B"); g("11", "BEMF_C"); g("7", "BEMF_COM");
  l("28", "LED_R"); g("26", "LED_G");
  for (const p of ["27", "2", "3", "8", "23", "24"]) nc(U.pin(p));
  wire(U.pin("16"), U.pin("29")); gnd(U.pin("16"));
  // decoupling, filtered VDDA, reset, boot
  const y = 78.74, a = capG("1u 10V X7R", P(218.44, y)), b = capG("100n", P(236.22, y), { fp: FP.c2 });
  wire(a.pin("1"), b.pin("1")); pwr("+3V3", a.pin("1"));
  const f = res("10", P(243.84, y), { rot: 90, fp: FP.r2 }); wire(b.pin("1"), f.pin("1"));
  const c = capG("1u 10V X7R", P(256.54, y)), d = { pin: () => P(274.32, y) };
  wire(f.pin("2"), c.pin("1"), d.pin("1"), P(284.48, y)); lab("VDDA", P(284.48, y)); flag(c.pin("1"));
  const rc = capG("100n", P(218.44, 104.14), { fp: FP.c2 }); stub(rc.pin("1"), 10.16, "NRST");
  text(233.68, 104.14, "NRST uses the MCU's internal pull-up.\\nBOOT0 low: boot from flash.");
}

// ---------- 5. gate driver ----------
box(10.16, 119.38, 104.14, 195.58, "5. GATE DRIVER");
const PH = ["A", "B", "C"];
{
  const U = place("U5", `${NAME}:NSG2065Q`, 60.96, 157.48, { value: "NSG2065Q", lcsc: "C41414478" });
  const v = U.pin("4"), a = P(33.02, v.y), b = P(17.78, v.y);
  capG("1u 25V", a);
  wire(a, v); pwr("+10V", a);
  [["22", "AH"], ["23", "BH"], ["24", "CH"], ["1", "AL"], ["2", "BL"], ["3", "CL"]].forEach(([p, nm]) => stub(U.pin(p), -5.08, nm));
  [["20", "18", "19"], ["17", "15", "16"], ["14", "12", "13"]].forEach(([vb, vs, ho], i) => {
    const c = cap("1u 25V", P(80.01, U.pin(vb).y));
    wire(U.pin(vb), c.pin("1")); wire(U.pin(vs), c.pin("2"), off(c.pin("2"), 12.7)); lab("PHASE_" + PH[i], off(c.pin("2"), 12.7));
    stub(U.pin(ho), 5.08, "HO_" + PH[i]);
  });
  ["11", "10", "9"].forEach((p, i) => stub(U.pin(p), 5.08, "LO_" + PH[i]));
  wire(U.pin("6"), U.pin("25")); gnd(U.pin("6"));
}

// ---------- 6. back-EMF ----------
box(109.22, 119.38, 205.74, 195.58, "6. BACK-EMF DIVIDERS");
{
  const xb = 180.34; let pts = [];
  PH.forEach((h, i) => {
    const y = 134.62 + i * 20.32, a = res("10k 1%", P(132.08, y), { rot: 90 });
    stub(a.pin("1"), -2.54, "PHASE_" + h);
    const nd = P(149.86, y), k = res("1k 1%", nd, { fp: FP.r2 }); gnd(k.pin("2"));
    const s = res("10k 1%", P(165.1, y), { rot: 90, fp: FP.r2 });
    wire(a.pin("2"), nd, s.pin("1")); lab("BEMF_" + h, P(152.4, y)); wire(s.pin("2"), P(xb, y)); pts.push(P(xb, y));
  });
  wire(...pts); wire(pts[1], off(pts[1], 5.08)); lab("BEMF_COM", off(pts[1], 5.08));
}

// ---------- 7. signal and debug ----------
box(210.82, 144.78, 410.21, 195.58, "7. SIGNAL PAD (BIDIRECTIONAL DSHOT + EXTENDED TELEMETRY) AND SWD");
{
  const io = (ref, nm, net, y, v, dref) => {
    const j = pad(ref, nm, P(228.6, y), { mirror: true, fp: FP.padS }), k = P(243.84, y);
    const d = byPin(dref, "Diode:PESD3V3U1UL", "1", k, { rot: 270, value: "PESD3V3U1UL" }); gnd(d.pin("2"));
    const q = res(v, P(261.62, y), { rot: 90, fp: FP.r2 }); wire(j.pin("1"), k, q.pin("1")); lab(nm + "_PAD", P(246.38, y)); stub(q.pin("2"), 5.08, net);
  };
  io("J3", "SIG", "DSHOT", 157.48, "220", "D2"); 
  const g = pad("J5", "SIG_GND", P(292.1, 157.48), { mirror: true, fp: FP.padS }); gnd(wire(g.pin("1"), off(g.pin("1"), 5.08), off(g.pin("1"), 5.08, 2.54)));
  [["SWDIO", 1], ["SWCLK", 1], ["NRST", 1], ["+3V3", 0], ["VM", 1]].forEach(([nm, l], i) => {
    const x = 325.12 + i * 15.24, y = 165.1;
    place("TP" + ++n.TP, "Connector:TestPoint", x, y, { value: nm, fp: nm === "VM" ? FP.tpP : FP.tp, noBom: true, tp: true });
    if (l) { wire(P(x, y), P(x, y + 5.08)); lab(nm, P(x, y + 5.08), 270); } else if (nm === "GND") gnd(P(x, y)); else { wire(P(x, y), P(x, y + 5.08), P(x + 5.08, y + 5.08)); pwr("+3V3", P(x + 5.08, y + 5.08)); }
  });
}

// ---------- 8. half bridges ----------
PH.forEach((h, i) => {
  const x0 = 10.16 + i * 134.62;
  box(x0, 200.66, x0 + 130.81, 252.73, `8${"abc"[i]}. HALF BRIDGE ${h}`);
  const X = x0 + 40.64, Y = 210.82, fet = (ref, y) => place(ref, `${NAME}:IQE013N04LM6`, X, y, { value: "IQE013N04LM6", mpn: "IQE013N04LM6ATMA1", fieldsAt: [6.35, -1.27] });
  const H = fet(`Q${2 * i + 1}`, Y + 7.62), Lo = fet(`Q${2 * i + 2}`, Y + 27.94), ph = P(X + 2.54, Y + 15.24), xg = X - 12.7;
  [[H, "HO_"], [Lo, "LO_"]].forEach(([q, nm]) => {
    const gp = P(xg, q.pin("4").y), rg = byPin("R" + ++n.R, "Device:R", "2", gp, { rot: 90, value: "10", fp: FP.r });
    wire(gp, q.pin("4")); stub(rg.pin("1"), -2.54, nm + h);
    const pd = res("100k", gp);
    if (q === H) wire(pd.pin("2"), ph); else gnd(pd.pin("2"));
  });
  wire(H.pin("1"), ph, Lo.pin("5")); gnd(Lo.pin("1"));
  // RC snubber and motor pad
  const xs = X + 30.48, rs = res("2.2 0.2W", P(xs, ph.y), { desc: "Anti-surge 0402 resistor, 0.2 W" }), cs = capG("2.2n C0G 50V", rs.pin("2"));
  const m = pad("J" + (6 + i), "MOTOR_" + h, P(X + 71.12, ph.y), { fp: FP.padM });
  wire(ph, rs.pin("1"), m.pin("1")); lab("PHASE_" + h, P(X + 39.37, ph.y));
  // local commutation-loop ceramics
  const xs2 = [X + 30.48, X + 46.99, X + 63.5].map((x, k) => P(x, Y - 5.08 + 0));
  const cy = Y - 0;
  wire(H.pin("5"), P(X + 2.54, cy)); lab("VM", P(X + 5.08, cy));
  const cs3 = [["10u 50V X7R", FP.c12, "CL31B106KBHNNNE"], ["10u 50V X7R", FP.c12, "CL31B106KBHNNNE"], ["100n 50V", FP.c4]].map(([v, f, mm], k) => cap(v, P(X + 25.4 + k * 20.32, cy), { fp: f, mpn: mm }));
  wire(P(X + 2.54, cy), ...cs3.map((c) => c.pin("1"))); cs3.forEach((c) => gnd(c.pin("2")));
});

// ---------- 9. status LEDs ----------
const Y9 = 257.81, Y9b = 302.26, YR = 271.78;
box(10.16, Y9, 104.14, Y9b, "9. STATUS LEDS");
[["LED_R", "470", "RED", "XL-1005SURC", "top"], ["LED_G", "220", "GREEN", "XL-1005UGC", "top"], ["LED_R", "470", "RED", "XL-1005SURC", "bottom"], ["LED_G", "220", "GREEN", "XL-1005UGC", "bottom"]].forEach(([net, v, colour, mpn, side], i) => {
  const a = P(20.32 + i * 20.32, YR - 2.54), q = res(v, a, { fp: FP.r2 }); pwr("+3V3", a);
  const d = byPin("D" + (3 + i), "Device:LED", "2", q.pin("2"), { rot: 90, value: colour, fp: FP.led, mpn, desc: `Status LED, ${colour === "RED" ? "red after power-up" : "green once armed"}. Needs AM32 built with USE_RGB_LED` });
  lab(net, wire(d.pin("1"), off(d.pin("1"), 0, 2.54)), 270);
});

// ---------- 10. more bridge ceramics ----------
box(109.22, Y9, 336.55, Y9b, "10. MORE BRIDGE CERAMICS  four per phase, beside the FETs");
{
  const top = [];
  for (let i = 0; i < 12; i++) { const c = capG("10u 50V X7R", P(119.38 + i * 17.78, YR), { fp: FP.c12, mpn: "CL31B106KBHNNNE" }); top.push(c.pin("1")); }
  wire(...top); wire(top[0], off(top[0], -5.08)); lab("VM", off(top[0], -5.08));
  PH.forEach((h, i) => text(119.38 + i * 71.12, 294.64, `Half bridge ${h}`));
}

// ---------- 11. copper bars ----------
box(341.63, Y9, 410.21, Y9b, "11. COPPER BAR");
{
  const a = pad("J11", "VM_BAR", P(358.14, YR), { mirror: true, fp: FP.bar }); wire(a.pin("1"), off(a.pin("1"), 7.62)); lab("VM", off(a.pin("1"), 7.62));
  text(345.44, 281.94, "Bare pad from the shunt past all three\\nphases. Solder a copper strip along it\\nto carry more current. Optional.");
}

text(12.7, 304.8, [
  "NOTES",
  "1. Target 50 A WITH prop airflow. Each FET is rated 205 A at a 25 C case but 31 A on a bare PCB in still air. Verify thermally on the real board.",
  "2. C1 is required. Solder it across BAT+ / BAT- on the ESC with the shortest possible leads, not at the battery. Do not fly without it.",
  "3. Place the 2x 10u + 100n of each half bridge directly at its FET pair (VM to low-side source). This loop sets the switching spike.",
  "4. Snubbers (2.2 ohm + 2.2n) and 10 ohm gate resistors are starting values. Tune on the bench with a scope; FET limit is 40 V.",
  "5. D1 is a small 200 W TVS: it clips brief battery-lead spikes only and does not replace C1. No reverse-polarity protection.",
  "6. RS1: Kelvin sense. INA280A3 = 100 V/V x 0.2 mohm = 20 mV/A, full scale 165 A. Divider 110k/10k = 11.0 (AM32 value 110).",
  "7. Pins match the stock AM32 AT32DEV_F421 target. RPM, current, voltage and temperature return over DShot on the SIG pad.",
  "8. +10V = 0.8 V x (1 + 100k/8.66k) = 10.04 V. Falls to about 9.5 V at 9.9 V input; the driver needs 8 V minimum, so no 2S.",
  "9. Keep BEMF, CURR, VSENSE and VDDA away from phase copper.",
  "10. LEDs are active low: red PB7, green PB5, as on AM32's KIWI80A target. Stock AT32DEV_F421 leaves them off; a target with USE_RGB_LED turns them on.",
].join("\\n"));

// ---------- junctions: any point where 3+ wire ends / pins meet, or an end lands mid-wire ----------
const ends = new Map(), key = (p) => `${p.x},${p.y}`, add = (p) => ends.set(key(p), (ends.get(key(p)) || 0) + 1);
WIRES.forEach(([a, b]) => { add(a); add(b); });
const pinSeen = new Set();
PARTS.forEach((p) => Object.keys(p.sym.pins).forEach((k) => { const q = p.pin(k), id = p.ref + key(q); if (!pinSeen.has(id)) { pinSeen.add(id); add(q); } }));
const JUNCTIONS = [];
for (const [k, c] of ends) {
  const [x, y] = k.split(",").map(Number);
  const mid = WIRES.some(([a, b]) => (a.x === b.x ? x === a.x && y > Math.min(a.y, b.y) && y < Math.max(a.y, b.y) : a.y === b.y && y === a.y && x > Math.min(a.x, b.x) && x < Math.max(a.x, b.x)));
  if (c >= 3 || mid) JUNCTIONS.push(P(x, y));
}
WIRES.forEach(([a, b]) => { if (a.x !== b.x && a.y !== b.y) throw new Error("diagonal wire " + key(a) + " " + key(b)); });

// ---------- emit ----------
const sheet = uuid("sheet");
const esc = (s) => s.replace(/(?<!\\)"/g, '\\"');
const prop = (nm, v, x, y, hide, just, ang = 0) => `\t\t(property "${nm}" "${v}"\n\t\t\t(at ${r(x)} ${r(y)} ${ang})\n\t\t\t${hide ? "(hide yes)\n\t\t\t" : ""}(effects (font (size 1.27 1.27))${just ? ` (justify ${just})` : ""})\n\t\t)`;
// Orderable parts (MPN, LCSC number), keyed by value and footprint. Looked up 2026-12-25.
const R201 = "R_0201_0603Metric", R402 = "R_0402_1005Metric", C201 = "C_0201_0603Metric", C402 = "C_0402_1005Metric";
const BUY = {
  [`10|${R201}`]: ["0201WMF100JTEE", "C270817"], [`220|${R201}`]: ["0201WMF2200TEE", "C270356"], [`1k|${R201}`]: ["0201WMF1001TEE", "C270365"],
  [`1k 1%|${R201}`]: ["0201WMF1001TEE", "C270365"], [`10k 1%|${R201}`]: ["0201WMF1002TEE", "C473048"], [`470|${R201}`]: ["0201WMF4700TEE", "C473464"], "RED|LED_0402_1005Metric": ["XL-1005SURC", "C25503345"], "GREEN|LED_0402_1005Metric": ["XL-1005UGC", "C965793"], [`8.66k 1%|${R201}`]: ["0201WMF8661TEE", "C474123"],
  [`100k 1%|${R201}`]: ["0201WMF1003TEE", "C270364"], [`10|${R402}`]: ["0402WGF100JTCE", "C25077"], [`10k 1%|${R402}`]: ["0402WGF1002TCE", "C25744"],
  [`100k|${R402}`]: ["0402WGF1003TCE", "C25741"], [`100k 1%|${R402}`]: ["0402WGF1003TCE", "C25741"], [`2.2 0.2W|${R402}`]: ["RCS04022R20FKED", "C1881139"],
  [`100n|${C201}`]: ["GRM033Z71C104KE14D", "C668346"], [`100n 25V|${C402}`]: ["CL05B104KB54PNC", "C307331"], [`100n 50V|${C402}`]: ["CL05B104KB54PNC", "C307331"],
  [`1u 10V X7R|${C402}`]: ["GRM155Z71A105KE01D", "C528974"], [`1u 25V|${C402}`]: ["GRM155R61E105KA12D", "C77009"], [`2.2n C0G 50V|${C402}`]: ["GRM1555C1H222GA01D", "C2987940"],
  "10u 10V|C_0603_1608Metric": ["GRM188Z71A106KA73D", "C2959727"], "4.7u 50V|C_0805_2012Metric": ["GRM21BZ71H475KE15L", "C437557"],
  "10u 25V|C_0805_2012Metric": ["CL21A106KAYNNNE", "C15850"], "22u 25V|C_0805_2012Metric": ["CL21A226MAQNNNE", "C45783"], "10u 50V X7R|C_1206_3216Metric": ["CL31B106KBHNNNE", "C89632"],
  "SMF26A|D_SOD-123F": ["SMF26A-E3-08", "C1973422"], "PESD3V3U1UL|D_SOD-882": ["PESD3V3U1UL", "C19829543"], "600R|L_0402_1005Metric": ["BLM15AG601SN1D", "C76884"],
  "22u|L_Sunlord_SWPA3015S": ["SWPA3015S220MT", "C83438"], "IQE013N04LM6|Infineon_PG-TSON-8-4_3.3x3.3mm": ["IQE013N04LM6ATMA1", "C3289346"],
  "0.2m 1% 6W|R_Shunt_2512_Yezhan_ASR": ["ASR-S-3-0.2F", "C695806"], "LMR51606Y|SOT-23-6": ["LMR51606YFDBVR", "C22439294"],
  "TLV76733|WSON-6-1EP_2x2mm_P0.65mm_EP1x1.6mm": ["TLV76733DRVR", "C2848334"], "AT32F421G8U7|QFN-28-1EP_4x4mm_P0.4mm_EP2.4x2.4mm": ["AT32F421G8U7", "C2765098"],
  "INA280A3|SOT-353_SC-70-5": ["INA280A3IDCKR", "C2868045"], "NSG2065Q|QFN-24-1EP_4x4mm_P0.5mm_EP2.6x2.6mm": ["NSG2065Q", "C41414478"],
};
function emit(p) {
  const { x, y, o } = p, lv = (k) => (p.sym.text.match(new RegExp(`\\(property "${k}" "((?:[^"\\\\]|\\\\.)*)"`)) || [])[1] || "";
  let ra, va, j = "left";
  const horizSym = /^(Diode:|Device:(D_|LED))/.test(p.id), horiz = horizSym ? p.rot % 180 === 0 : p.rot % 180 !== 0;
  if (o.power) { j = ""; ra = [x, y]; va = [x, y + (o.value === "GND" ? 3.81 : -3.81)]; }
  else if (o.fieldsAt) { ra = [x + o.fieldsAt[0], y + o.fieldsAt[1]]; va = [ra[0], ra[1] + 2.54]; }
  else if (p.id.startsWith(NAME + ":")) { const m = p.sym.text.match(/\(start ([-\d.]+) ([-\d.]+)\)/); ra = [x + +m[1], y - +m[2] - 1.27]; va = [ra[0] + 7.62, ra[1]]; }
  else if (p.id.startsWith("Regulator")) { ra = [x - 5.08, y - 6.35]; va = [x + 0, y - 6.35]; }
  else if (o.tp) { j = ""; ra = [x, y - 7.62]; va = [x, y - 5.08]; }
  else if (p.id.startsWith("Connector")) { j = ""; ra = [x, y - 2.54]; va = [x, y + 2.54]; }
  else if (horiz) { j = ""; ra = [x, y - 2.54]; va = [x, y + 2.54]; }
  else if (o.labelLeft) { j = "right"; ra = [x - 2.54, y - 1.27]; va = [x - 2.54, y + 1.27]; }
  else { ra = [x + 2.54, y - 1.27]; va = [x + 2.54, y + 1.27]; }
  if (o.valueBelow) va = [x - 1.27, y + 8.89];
  if (p.id === "Device:LED") { ra[0] += 1.27; va[0] += 1.27; if (p.rot === 90) j = "right"; } // KiCad flips the text of a symbol turned 90 degrees
  if (o.mirror && j) j = j === "left" ? "right" : "left";
  const ang = p.rot % 180 ? 90 : 0;
  const pr = [prop("Reference", p.ref, ...ra, o.power, j, ang), prop("Value", esc(o.value), ...va, o.value === "PWR_FLAG", j, ang),
    prop("Footprint", (o.fp || lv("Footprint")).trim(), x, y, true), prop("Datasheet", lv("Datasheet") || "~", x, y, true), prop("Description", o.desc || lv("Description"), x, y, true)];
  const [mpn, lcsc] = BUY[`${o.value}|${(o.fp || lv("Footprint")).trim().split(":").pop()}`] || [o.mpn, o.lcsc];
  if (mpn) pr.push(prop("MPN", esc(mpn), x, y, true));
  if (lcsc) pr.push(prop("LCSC", lcsc, x, y, true));
  return `\t(symbol\n\t\t(lib_id "${p.id}")\n\t\t(at ${x} ${y} ${p.rot})\n${o.mirror ? "\t\t(mirror y)\n" : ""}\t\t(unit 1)\n\t\t(exclude_from_sim no)\n\t\t(in_bom ${o.power || o.noBom ? "no" : "yes"})\n\t\t(on_board ${o.power || o.offBoard ? "no" : "yes"})\n\t\t(dnp no)\n\t\t(uuid "${uuid("sym/" + p.ref)}")\n${pr.join("\n")}\n${Object.keys(p.sym.pins).map((k) => `\t\t(pin "${k}"\n\t\t\t(uuid "${uuid(`pin/${p.ref}/${k}`)}")\n\t\t)`).join("\n")}\n\t\t(instances\n\t\t\t(project "${NAME}"\n\t\t\t\t(path "/${sheet}"\n\t\t\t\t\t(reference "${p.ref}")\n\t\t\t\t\t(unit 1)\n\t\t\t\t)\n\t\t\t)\n\t\t)\n\t)`;
}
const JU = { 0: "left bottom", 90: "left bottom", 180: "right bottom", 270: "right bottom" };
fs.writeFileSync(path.join(PROJ, NAME + ".kicad_sch"), [
  `(kicad_sch\n\t(version 20260306)\n\t(generator "eeschema")\n\t(generator_version "10.0")\n\t(uuid "${sheet}")\n\t(paper "User" 420 342.9)\n\t(title_block\n\t\t(title "JaisorEsc - single-motor AM32 ESC, 3-6S, 50 A")\n\t\t(date "2026-12-26")\n\t\t(rev "0.1")\n\t\t(company "JaisorGadgets")\n\t\t(comment 1 "Unbuilt draft: review and bench-test before use")\n\t)\n\t(lib_symbols\n${Object.values(SYMS).map((s) => "\t\t" + s.text.replace(/\n/g, "\n\t")).join("\n")}\n\t)`,
  ...BOXES.map(([a, b, c, d]) => `\t(rectangle\n\t\t(start ${a} ${b})\n\t\t(end ${c} ${d})\n\t\t(stroke (width 0) (type dash))\n\t\t(fill (type none))\n\t\t(uuid "${uuid(`box/${a},${b}`)}")\n\t)`),
  ...JUNCTIONS.map((q) => `\t(junction\n\t\t(at ${q.x} ${q.y})\n\t\t(diameter 0)\n\t\t(color 0 0 0 0)\n\t\t(uuid "${uuid("junction/" + key(q))}")\n\t)`),
  ...NCS.map((q) => `\t(no_connect\n\t\t(at ${q.x} ${q.y})\n\t\t(uuid "${uuid("nc/" + key(q))}")\n\t)`),
  ...WIRES.map(([a, b]) => `\t(wire\n\t\t(pts (xy ${a.x} ${a.y}) (xy ${b.x} ${b.y}))\n\t\t(stroke (width 0) (type default))\n\t\t(uuid "${uuid(`wire/${key(a)}/${key(b)}`)}")\n\t)`),
  ...TEXTS.map((t) => `\t(text "${t.text}"\n\t\t(exclude_from_sim no)\n\t\t(at ${t.at.x} ${t.at.y} 0)\n\t\t(effects (font (size ${t.size} ${t.size})${t.bold ? " (bold yes)" : ""}) (justify left ${t.bold ? "bottom" : "top"}))\n\t\t(uuid "${uuid("text/" + key(t.at))}")\n\t)`),
  ...LABELS.map((l) => `\t(label "${l.name}"\n\t\t(at ${l.at.x} ${l.at.y} ${l.ang})\n\t\t(effects (font (size 1.27 1.27)) (justify ${JU[l.ang]}))\n\t\t(uuid "${uuid(`label/${l.name}/${key(l.at)}`)}")\n\t)`),
  ...PARTS.map(emit),
  `\t(sheet_instances\n\t\t(path "/"\n\t\t\t(page "1")\n\t\t)\n\t)\n\t(embedded_fonts no)\n)\n`,
].join("\n"));
fs.writeFileSync(path.join(PROJ, NAME + ".kicad_sym"), `(kicad_symbol_lib\n\t(version 20251024)\n\t(generator "kicad_symbol_editor")\n\t(generator_version "10.0")\n${Object.values(OWN).join("\n")}\n)\n`);
fs.writeFileSync(path.join(PROJ, "sym-lib-table"), `(sym_lib_table\n\t(version 7)\n\t(lib (name "${NAME}")(type "KiCad")(uri "\${KIPRJMOD}/${NAME}.kicad_sym")(options "")(descr "Project-specific symbols"))\n)\n`);
fs.writeFileSync(path.join(PROJ, "fp-lib-table"), `(fp_lib_table\n\t(version 7)\n\t(lib (name "${NAME}")(type "KiCad")(uri "\${KIPRJMOD}/${NAME}.pretty")(options "")(descr "Project-specific footprints"))\n)\n`);
console.log(`${PARTS.filter((p) => !p.o.power).length} parts, ${WIRES.length} wires, ${LABELS.length} labels, ${JUNCTIONS.length} junctions`);
