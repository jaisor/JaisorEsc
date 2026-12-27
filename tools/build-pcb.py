# SPDX-License-Identifier: MIT
# Builds the JaisorEsc board: footprints linked to their symbols, tracks and vias from
# tools/layout.json, power pours, silkscreen and outline. 32 x 16.7 mm, 6 layers.
# Run with KiCad's Python:
#   "C:\Program Files\KiCad\10.0\bin\python.exe" tools/build-pcb.py <netlist.xml> <layout.json> <output dir> [pads.json]
# Netlist: kicad-cli sch export netlist --format kicadxml -o net.xml JaisorEsc.kicad_sch
# WARNING: overwrites JaisorEsc.kicad_pcb in the output dir. pcbnew also rewrites the .kicad_pro there,
# so build into a scratch copy and copy only the .kicad_pcb back.
#
# Layers (2 oz each): F.Cu power and parts | In1 GND | In2 VM | In3 signals and VM | In4 GND | B.Cu power and parts
# Current path, left to right: BAT+ pad -> RS1 -> VM pour -> high-side FETs (top) -> motor pads;
# low-side FETs sit directly below on the bottom, their sources on the GND pour.
import json
import os
import sys
import xml.etree.ElementTree as ET

import pcbnew

FPDIR = "C:/Program Files/KiCad/10.0/share/kicad/footprints"
NAME = "JaisorEsc"
ORIGIN = (100.0, 100.0)
W, H = 32.0, 16.7
CORNER = 0.3
EDGE = 0.25  # copper to board edge
CLEAR = 0.16
VIA = (0.35, 0.2)
CU = {"F": pcbnew.F_Cu, "1": pcbnew.In1_Cu, "2": pcbnew.In2_Cu, "3": pcbnew.In3_Cu, "4": pcbnew.In4_Cu, "B": pcbnew.B_Cu}
L, T, R, D = EDGE, EDGE, W - EDGE, H - EDGE


def rect(a, b, c, d):
    return [(a, b), (c, b), (c, d), (a, d)]


# (net, layers, priority, polygon)
ZONES = [
    ("GND", "F1234B", 0, rect(L, T, R, D)),
    ("/VBAT", "F", 3, [(L, T), (6.6, T), (6.6, 3.95), (4.85, 3.95), (4.85, 7.9), (L, 7.9)]),
    ("/VM", "F", 2, [(10.0, T), (24.25, T), (24.25, 15.9), (14.85, 15.9), (14.85, 4.0), (10.0, 4.0)]),
    ("/VM", "2", 2, [(10.0, T), (24.25, T), (24.25, D), (10.6, D), (10.6, 3.9), (10.0, 3.9)]),
    ("/VM", "3", 1, [(12.2, T), (24.25, T), (24.25, D), (12.2, D)]),
]
for net, y1, y2 in (("/PHASE_C", T, 5.6), ("/PHASE_B", 5.8, 11.0), ("/PHASE_A", 11.2, D)):
    ZONES += [(net, "F", 2, rect(24.45, y1, R, y2)), (net, "23", 2, rect(24.55, y1, R, y2)), (net, "B", 2, rect(26.15, y1, R, y2))]


def mm(v):
    return pcbnew.FromMM(v)


def pt(x, y):
    return pcbnew.VECTOR2I(mm(ORIGIN[0] + x), mm(ORIGIN[1] + y))


def text(board, s, x, y, h, back=False, bold=0.13, rot=0, w=None):
    t = pcbnew.PCB_TEXT(board)
    t.SetText(s)
    t.SetLayer(pcbnew.B_SilkS if back else pcbnew.F_SilkS)
    t.SetTextSize(pcbnew.VECTOR2I(mm(w or h), mm(h)))
    t.SetTextThickness(mm(bold))
    t.SetMirrored(back)
    t.SetTextAngleDegrees(rot)
    t.SetPosition(pt(x, y))
    board.Add(t)


def logo(board, x, y, w):  # top left corner and width in mm; artwork in tools/logo.json
    art = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "logo.json")))
    x0, y0, x1, y1 = art["box"]
    k = w / (x1 - x0)
    m = 503 / 107.616  # the mark is 503 px wide in the logo, 107.616 units in its own drawing
    at = lambda q: pt(x + (q[0] - x0) * k, y + (q[1] - y0) * k)
    group = pcbnew.PCB_GROUP(board); group.SetName("Jaisor Gadgets logo"); board.Add(group)

    def add(s, width):
        s.SetLayer(pcbnew.F_SilkS); s.SetWidth(mm(width)); board.Add(s); group.AddItem(s)

    for p in art["polys"]:
        px = lambda q: (x0 + q[0] * m, y0 + q[1] * m) if p.get("mark") else q
        ps = pcbnew.SHAPE_POLY_SET(); ps.NewOutline()
        for q in p["pts"]:
            ps.Append(at(px(q)))
        if "hole" in p:
            h = pcbnew.SHAPE_LINE_CHAIN()
            for q in p["hole"]:
                h.Append(at(px(q)))
            h.SetClosed(True); ps.AddHole(h); ps.Fracture()
        s = pcbnew.PCB_SHAPE(board, pcbnew.SHAPE_T_POLY); s.SetPolyShape(ps); s.SetFilled(True); add(s, 0)
    g = art["gadgets"]; st = g["stroke"]
    for i, letter in enumerate(g["letters"]):
        lx = g["x0"] + i * (g["x1"] - g["x0"] - g["w"]) / (len(g["letters"]) - 1) + st / 2
        q = lambda c: at((lx + c[0] * (g["w"] - st), g["y0"] + st / 2 + c[1] * (g["y1"] - g["y0"] - st)))
        for line in letter:
            for a, b in zip(line, line[1:]):
                s = pcbnew.PCB_SHAPE(board, pcbnew.SHAPE_T_SEGMENT); s.SetStart(q(a)); s.SetEnd(q(b)); add(s, st * k)


def outline(board):
    c, k = CORNER, CORNER * (1 - 0.5 ** 0.5)
    for a, b in [((c, 0), (W - c, 0)), ((W, c), (W, H - c)), ((W - c, H), (c, H)), ((0, H - c), (0, c))]:
        s = pcbnew.PCB_SHAPE(board, pcbnew.SHAPE_T_SEGMENT)
        s.SetStart(pt(*a)); s.SetEnd(pt(*b)); s.SetLayer(pcbnew.Edge_Cuts); s.SetWidth(mm(0.05)); board.Add(s)
    for a, m, b in [((0, c), (k, k), (c, 0)), ((W - c, 0), (W - k, k), (W, c)), ((W, H - c), (W - k, H - k), (W - c, H)), ((c, H), (k, H - k), (0, H - c))]:
        s = pcbnew.PCB_SHAPE(board, pcbnew.SHAPE_T_ARC)
        s.SetArcGeometry(pt(*a), pt(*m), pt(*b)); s.SetLayer(pcbnew.Edge_Cuts); s.SetWidth(mm(0.05)); board.Add(s)


def set_stackup(path):  # pcbnew's Python can't set this, so write it into the saved file: 1.6 mm, 2 oz on all six layers
    cu, mask = 0.07, 0.01
    core = round((1.6 - 6 * cu - 2 * mask) / 5, 4)  # generic, evenly spaced; the board house uses its own stack
    names = ["F.Cu", "In1.Cu", "In2.Cu", "In3.Cu", "In4.Cu", "B.Cu"]
    rows = ['(layer "F.SilkS" (type "Top Silk Screen"))', '(layer "F.Paste" (type "Top Solder Paste"))', f'(layer "F.Mask" (type "Top Solder Mask") (thickness {mask}))']
    for i, n in enumerate(names):
        rows.append(f'(layer "{n}" (type "copper") (thickness {cu}))')
        if i < 5:
            rows.append(f'(layer "dielectric {i + 1}" (type "{"core" if i % 2 else "prepreg"}") (thickness {core}) (material "FR4") (epsilon_r 4.5) (loss_tangent 0.02))')
    rows += [f'(layer "B.Mask" (type "Bottom Solder Mask") (thickness {mask}))', '(layer "B.Paste" (type "Bottom Solder Paste"))', '(layer "B.SilkS" (type "Bottom Silk Screen"))', '(copper_finish "ENIG")', "(dielectric_constraints no)"]
    s = open(path, encoding="utf8", newline="").read()
    if "(stackup" in s or s.count("(setup") != 1:
        sys.exit("unexpected setup section")
    open(path, "w", encoding="utf8", newline="").write(s.replace("(setup", "(setup\n\t\t(stackup\n\t\t\t" + "\n\t\t\t".join(rows) + "\n\t\t)", 1))


def main():
    netfile, layfile, out = sys.argv[1:4]
    lay = json.load(open(layfile))
    root = ET.parse(netfile).getroot()
    path = os.path.join(out, NAME + ".kicad_pcb")
    board = pcbnew.NewBoard(path)
    board.SetCopperLayerCount(6)
    ds = board.GetDesignSettings()
    ds.SetBoardThickness(mm(1.6))
    ds.m_TrackMinWidth = mm(0.16); ds.m_ViasMinSize = mm(0.35); ds.m_MinThroughDrill = mm(0.2); ds.m_ViasMinAnnularWidth = mm(0.075)
    ds.m_MinClearance = mm(0.15); ds.m_CopperEdgeClearance = mm(0.2); ds.m_HoleToHoleMin = mm(0.2); ds.m_HoleClearance = mm(0.2)
    nc = ds.m_NetSettings.GetDefaultNetclass()
    nc.SetClearance(mm(CLEAR)); nc.SetTrackWidth(mm(0.16)); nc.SetViaDiameter(mm(VIA[0])); nc.SetViaDrill(mm(VIA[1]))
    ds.SetAuxOrigin(pt(0, H))  # Gerber, drill and placement files share the lower left corner as origin
    tb = board.GetTitleBlock()
    tb.SetTitle("JaisorEsc - single-motor AM32 ESC, 3-6S, 50 A"); tb.SetRevision("0.1"); tb.SetDate("2026-12-26"); tb.SetCompany("JaisorGadgets")
    tb.SetComment(0, "6 layers, 2 oz copper on all layers, 0.2 mm vias filled and capped (via-in-pad)")

    fps = {}
    for comp in root.iter("comp"):
        ref = comp.get("ref")
        if any(p.get("name") == "exclude_from_board" for p in comp.findall("property")) or not comp.findtext("footprint"):
            continue
        lib, name = comp.findtext("footprint").split(":")
        libdir = os.path.join(out, f"{lib}.pretty") if lib == NAME else f"{FPDIR}/{lib}.pretty"
        fp = pcbnew.FootprintLoad(libdir, name)
        fp.SetFPID(pcbnew.LIB_ID(lib, name))
        fp.SetReference(ref)
        fp.SetValue(comp.findtext("value"))
        fields = {f.get("name"): f.text or "" for f in comp.iter("field")}
        fields.update({"Datasheet": comp.findtext("datasheet"), "Description": comp.findtext("description")})
        for k, v in fields.items():
            if v is not None and k != "Footprint":
                new = not fp.HasField(k)
                fp.SetField(k, v)
                if new:
                    f = fp.GetField(k); f.SetVisible(False); f.SetLayer(pcbnew.F_Fab)
        if any(p.get("name") == "exclude_from_bom" for p in comp.findall("property")):
            fp.SetExcludedFromBOM(True)
        sheet = comp.find("sheetpath")
        fp.SetPath(pcbnew.KIID_PATH(sheet.get("tstamps") + comp.findtext("tstamps")))
        fp.SetSheetname(sheet.get("names")); fp.SetSheetfile(NAME + ".kicad_sch")
        p = lay["placement"][ref]
        board.Add(fp)
        fp.SetPosition(pt(p["x"], p["y"]))
        if p["side"] == "B":
            fp.Flip(pt(p["x"], p["y"]), pcbnew.FLIP_DIRECTION_LEFT_RIGHT)
        # layout.json gives bottom parts as "mirror left-right, then rotate"; KiCad stores a flipped
        # footprint mirrored top-bottom, which is the same thing turned by 180 degrees.
        fp.SetOrientationDegrees(p["rot"] + (180 if p["side"] == "B" else 0))
        fp.Reference().SetVisible(False)  # no room; the Fab layer keeps the outline
        for g in list(fp.GraphicalItems()):  # part outlines would only print over neighbouring pads
            if g.GetLayer() in (pcbnew.F_SilkS, pcbnew.B_SilkS):
                KEEP.append(g); fp.Remove(g)
        # JLCPCB wants 0.20 mm between pads at 2 oz. The stock footprints and the motor pads sit a little closer,
        # so trim them here. "Update footprints from library" in KiCad would undo this.
        for q in fp.Pads():
            s = q.GetSize()
            if ref == "U3" and min(s.x, s.y) < mm(0.3):  # 0.4 mm pitch: 0.25 -> 0.20 mm wide
                q.SetSize(pcbnew.VECTOR2I(*(mm(0.20) if v < mm(0.3) else v for v in (s.x, s.y))))
            elif "_0201_" in name and s.x > mm(0.44):  # 0201: 0.18 -> 0.20 mm gap
                q.SetSize(pcbnew.VECTOR2I(mm(0.44), s.y))
            elif ref in ("J6", "J7", "J8") and q.IsOnLayer(pcbnew.F_Cu):  # clear of the high-side gate pad
                q.SetSize(pcbnew.VECTOR2I(mm(3.71), s.y))
        fps[ref] = fp

    nets = {}
    for net in root.iter("net"):
        nm = net.get("name")
        if nm.startswith("unconnected-("):  # KiCad escapes slashes inside auto-generated names
            nm = nm.replace("/", "{slash}")
        ni = pcbnew.NETINFO_ITEM(board, nm); board.Add(ni); nets[net.get("name")] = ni
        for node in net.iter("node"):
            if node.get("ref") in fps:
                pads = [p for p in fps[node.get("ref")].Pads() if p.GetNumber() == node.get("pin")]
                if not pads:
                    sys.exit(f"{node.get('ref')} has no pad {node.get('pin')}")
                for p in pads:
                    p.SetNet(ni)

    if len(sys.argv) > 4:
        rows = []
        for ref, fp in fps.items():
            for p in fp.Pads():
                if p.GetNumber():
                    b = p.GetBoundingBox()
                    rows.append(dict(ref=ref, n=p.GetNumber(), net=p.GetNetname(), layers=[l for l in "FB" if p.IsOnLayer(CU[l])],
                                     box=[round(pcbnew.ToMM(v) - 100, 4) for v in (b.GetLeft(), b.GetTop(), b.GetRight(), b.GetBottom())]))
        json.dump(dict(pads=rows, zones=ZONES, W=W, H=H), open(sys.argv[4], "w"))
        return

    for net, layer, w, a, b in lay["tracks"]:
        t = pcbnew.PCB_TRACK(board)
        t.SetStart(pt(*a)); t.SetEnd(pt(*b)); t.SetWidth(mm(w)); t.SetLayer(CU[layer]); t.SetNet(nets[net]); board.Add(t)
    for net, x, y in lay["vias"]:
        v = pcbnew.PCB_VIA(board)
        v.SetPosition(pt(x, y)); v.SetViaType(pcbnew.VIATYPE_THROUGH); v.SetLayerPair(pcbnew.F_Cu, pcbnew.B_Cu)
        v.SetWidth(mm(VIA[0])); v.SetDrill(mm(VIA[1])); v.SetNet(nets[net]); board.Add(v)
        v.SetFillingMode(pcbnew.FILLING_MODE_FILLED); v.SetCappingMode(pcbnew.CAPPING_MODE_CAPPED)  # as ordered
    for net, layers, prio, poly in ZONES:
        for l in layers:
            z = pcbnew.ZONE(board)
            z.SetLayer(CU[l]); z.SetNet(nets[net]); z.SetAssignedPriority(prio)
            for x, y in poly:
                z.AppendCorner(pt(x, y), -1)
            z.SetLocalClearance(mm(CLEAR)); z.SetMinThickness(mm(0.16)); z.SetPadConnection(pcbnew.ZONE_CONNECTION_FULL)
            z.SetIslandRemovalMode(pcbnew.ISLAND_REMOVAL_MODE_ALWAYS)
            z.SetZoneName(f"{net.strip('/')}_{l}")
            board.Add(z)
    for args in lay.get("text", []):
        text(board, **args)
    if "logo" in lay:
        logo(board, **lay["logo"])
    outline(board)
    pcbnew.ZONE_FILLER(board).Fill(board.Zones())
    pcbnew.SaveBoard(path, board)
    set_stackup(path)
    print(f"{len(fps)} footprints, {len(lay['tracks'])} track segments, {len(lay['vias'])} vias")


KEEP = []
main()
