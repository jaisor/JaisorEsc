# SPDX-License-Identifier: MIT
# Solves the DC current flow through the board's real copper (poured zones, pads, tracks, vias) at a
# given current and reports voltage drop, copper loss and peak current density per net.
# Run with KiCad's Python: python.exe tools/check-current.py <JaisorEsc.kicad_pcb> [amps, default 50] [part, e.g. VM-A, GND-B, PH; default all]
# Copper: 2 oz (70 um) on all six layers (set OUTER_OZ and INNER_OZ for other weights, BAR_MM for a strip on the bar pad), at about 90 C. Vias: 0.2 mm hole, 20 um plating.
import os
import sys

import numpy as np
import pcbnew
from PIL import Image, ImageDraw

G = 0.1  # mm
RHO = 1.72e-8 * (1 + 0.0039 * 70)
LAYERS = [pcbnew.F_Cu, pcbnew.In1_Cu, pcbnew.In2_Cu, pcbnew.In3_Cu, pcbnew.In4_Cu, pcbnew.B_Cu]
INNER = 35e-6 * float(os.environ.get("INNER_OZ", "2"))
OUTER = 35e-6 * float(os.environ.get("OUTER_OZ", "2"))
T = [OUTER] + [INNER] * 4 + [OUTER]
GAP = [0.2e-3, 0.4e-3, 0.4e-3, 0.4e-3, 0.2e-3]
SS = 4  # supersampling when rasterizing

board = pcbnew.LoadBoard(sys.argv[1])
AMPS = float(sys.argv[2]) if len(sys.argv) > 2 else 50.0
edge = board.GetBoardEdgesBoundingBox()
NX, NY = round(pcbnew.ToMM(edge.GetWidth()) / G), round(pcbnew.ToMM(edge.GetHeight()) / G)
BAR = 1e-3 * float(os.environ.get("BAR_MM", "0"))  # thickness of a copper strip soldered to the bar pad J11; 0 = none


def raster(draw_fn):
    im = Image.new("L", (NX * SS, NY * SS), 0)
    draw_fn(ImageDraw.Draw(im))
    a = np.asarray(im, dtype=float).reshape(NY, SS, NX, SS).mean(axis=(1, 3)) / 255
    return a


def px(p):
    return ((pcbnew.ToMM(p.x) - 100) / G * SS, (pcbnew.ToMM(p.y) - 100) / G * SS)


def polyset(d, ps):
    for i in range(ps.OutlineCount()):
        o = ps.Outline(i)
        d.polygon([px(o.CPoint(k)) for k in range(o.PointCount())], fill=255)
        for h in range(ps.HoleCount(i)):
            q = ps.Hole(i, h)
            d.polygon([px(q.CPoint(k)) for k in range(q.PointCount())], fill=0)


def pads_mask(refs, layer):
    def f(d):
        for ref, num in refs:
            for p in board.FindFootprintByReference(ref).Pads():
                if p.GetNumber() == num and p.IsOnLayer(layer):
                    b = p.GetBoundingBox()
                    d.rectangle([*px(b.GetPosition()), *px(b.GetEnd())], fill=255)
    return raster(f)


def solve(name, net, src, snk):
    """Inject AMPS spread over src pads, take it out over snk pads. src/snk: list of (ref, pad, layer, share)."""
    cov = []
    for l in LAYERS:
        def f(d, l=l):
            for z in board.Zones():
                if z.GetNetname() == net and z.IsOnLayer(l):
                    polyset(d, z.GetFilledPolysList(l))
            for fp in board.GetFootprints():
                for p in fp.Pads():
                    if p.GetNetname() == net and p.IsOnLayer(l):
                        b = p.GetBoundingBox()
                        d.rectangle([*px(b.GetPosition()), *px(b.GetEnd())], fill=255)
        cov.append(raster(f))
    cov = np.array(cov)
    cov[cov < 0.3] = 0
    sheet = np.array(T)[:, None, None] / RHO * cov
    for ref in ("J11",):
        fp = board.FindFootprintByReference(ref)
        if BAR and fp and any(p.GetNetname() == net for p in fp.Pads()):
            sheet[0] += BAR / RHO * pads_mask([(ref, "1")], LAYERS[0]) * (cov[0] > 0)
    hm = lambda a, b: np.where((a > 0) & (b > 0), 2 * a * b / np.maximum(a + b, 1e-30), 0)
    gx, gy = hm(sheet[:, :, 1:], sheet[:, :, :-1]), hm(sheet[:, 1:, :], sheet[:, :-1, :])
    gz = np.zeros((5, NY, NX))
    nv = 0
    for t in board.GetTracks():
        if isinstance(t, pcbnew.PCB_VIA) and t.GetNetname() == net:
            x, y = px(t.GetPosition())
            i, j = min(NX - 1, int(x / SS)), min(NY - 1, int(y / SS))
            nv += 1
            for k in range(5):
                gz[k, j, i] += np.pi * 0.2e-3 * 20e-6 / (RHO * GAP[k])
    # a via passes straight through layers without copper of this net: give those cells a floor conductance only vertically
    b = np.zeros_like(sheet)
    for lst, sg in ((src, 1), (snk, -1)):
        for ref, num, l, share in lst:
            m = pads_mask([(ref, num)], LAYERS[l]) * (cov[l] > 0)
            b[l] += sg * AMPS * share * m / m.sum()
    diag = np.zeros_like(sheet)
    diag[:, :, 1:] += gx; diag[:, :, :-1] += gx; diag[:, 1:, :] += gy; diag[:, :-1, :] += gy
    diag[1:] += gz; diag[:-1] += gz
    act = diag > 0
    D = np.where(act, diag, 1)

    def A(v):
        r = diag * v
        r[:, :, 1:] -= gx * v[:, :, :-1]; r[:, :, :-1] -= gx * v[:, :, 1:]
        r[:, 1:, :] -= gy * v[:, :-1, :]; r[:, :-1, :] -= gy * v[:, 1:, :]
        r[1:] -= gz * v[:-1]; r[:-1] -= gz * v[1:]
        return r

    v = np.zeros_like(b); r = b.copy(); z = r / D; p = z.copy(); rz = (r * z).sum(); n0 = np.abs(b).sum()
    for it in range(6000):
        q = A(p); a = rz / (p * q).sum(); v += a * p; r -= a * q
        if np.abs(r).sum() < 1e-4 * n0:
            break
        z = r / D; r2 = (r * z).sum(); p = z + r2 / rz * p; rz = r2
    P = (b * v).sum()
    vs = (np.maximum(b, 0) * v).sum() / AMPS - (np.maximum(-b, 0) * v).sum() / AMPS
    jx, jy = np.zeros_like(v), np.zeros_like(v)
    jx[:, :, 1:] = gx * (v[:, :, :-1] - v[:, :, 1:]); jy[:, 1:, :] = gy * (v[:, :-1, :] - v[:, 1:, :])
    lin = np.hypot(jx, jy) / (G * 1e-3) / 1000  # A per mm of width
    iv = np.abs(gz * (v[:-1] - v[1:]))
    hot = np.unravel_index(iv.argmax(), iv.shape)
    top = [f"{n}:{np.percentile(lin[k][cov[k] > 0], 99.5):.0f}" if (cov[k] > 0).any() else f"{n}:-" for k, n in enumerate("F1234B")]
    print(f"{name:34s} drop {vs*1000:6.1f} mV  R {vs/AMPS*1e6:5.0f} uOhm  loss {P:5.2f} W  vias {nv:3d} max {iv.max():.1f} A/via at {hot[2] * G:.1f},{hot[1] * G:.1f}  A/mm by layer {' '.join(top)}  (cg {it})")
    return P


if __name__ == "__main__":
    print(f"at {AMPS:.0f} A DC:")
    PH = {"A": ("Q1", "Q2", "J6"), "B": ("Q3", "Q4", "J7"), "C": ("Q5", "Q6", "J8")}
    part = sys.argv[3] if len(sys.argv) > 3 else ""
    if part in ("", "PH"):
        solve("BAT+ pad -> shunt", "/VBAT", [("J1", "1", 0, 1)], [("RS1", "1", 0, 1)])
    for ph, (h, l, j) in PH.items():
        if part in ("", "VM-" + ph):
            solve(f"shunt -> high side {ph} (all current)", "/VM", [("RS1", "2", 0, 1)], [(h, "5", 0, 1)])
        if part in ("", "GND-" + ph):
            solve(f"low side {ph} -> BAT- pad (all current)", "GND", [(l, n, 5, 1 / 3) for n in "123"], [("J2", "1", 0, 1)])
        if part in ("", "PH"):
            solve(f"high side {ph} -> motor pad", "/PHASE_" + ph, [(h, n, 0, 1 / 3) for n in "123"], [(j, "1", 0, 1)])
            solve(f"low side {ph} drain -> motor pad", "/PHASE_" + ph, [(l, "5", 5, 1)], [(j, "1", 0, 1)])
