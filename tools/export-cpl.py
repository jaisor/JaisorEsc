# SPDX-License-Identifier: MIT
# Writes the JLCPCB placement file. Their zero angle differs per part, so each part's rotation is found by
# laying the pads of JLCPCB's own library footprint (tools/jlc-footprints.json, from EasyEDA) over ours.
# Run with KiCad's Python: python.exe tools/export-cpl.py <board.kicad_pcb> <jlc-footprints.json> <out.csv>
import csv
import json
import math
import sys

import pcbnew

ALIAS = {"C3289346": {"2": "4", "3": "5"}}  # JLCPCB numbers this MOSFET 1 source, 2 gate, 3 drain
board = pcbnew.LoadBoard(sys.argv[1])
ORIGIN = board.GetDesignSettings().GetAuxOrigin()  # lower left corner, as in the Gerbers
lib = json.load(open(sys.argv[2], encoding="utf8"))
mm = pcbnew.ToMM
rows, seen = [], {}
for fp in sorted(board.GetFootprints(), key=lambda f: (f.GetReference().rstrip("0123456789"), int(f.GetReference().lstrip("ABCDEFGHIJKLMNOPQRSTUVWXYZ")))):
    ref = fp.GetReference()
    if not fp.HasField("LCSC") or not fp.GetFieldText("LCSC"):
        continue
    lc, back = fp.GetFieldText("LCSC"), fp.IsFlipped()
    # pads as seen when looking at the part's own side, y up
    ours = [(p.GetNumber(), mm(p.GetPosition().x) * (-1 if back else 1), -mm(p.GetPosition().y)) for p in fp.Pads() if p.GetNumber()]
    theirs = [(ALIAS.get(lc, {}).get(n, n), x, -y) for n, x, y, *_ in lib[lc]["pads"]]
    best = []
    for rot in (0, 90, 180, 270):
        c, s = round(math.cos(math.radians(rot))), round(math.sin(math.radians(rot)))
        q = [(n, x * c - y * s, x * s + y * c) for n, x, y in theirs]
        nums = sorted({n for n, *_ in ours} & {n for n, *_ in q})
        mean = lambda L, n: [sum(v[k] for v in L if v[0] == n) / sum(v[0] == n for v in L) for k in (1, 2)]
        a, b = [mean(ours, n) for n in nums], [mean(q, n) for n in nums]
        d = [sum(u[k] - v[k] for u, v in zip(a, b)) / len(nums) for k in (0, 1)]
        err = max(math.hypot(u[0] - v[0] - d[0], u[1] - v[1] - d[1]) for u, v in zip(a, b)) if len(nums) > 1 else 99
        best.append((err, rot, d))
    best.sort()
    err, rot, (x, y) = best[0]
    x, y = mm(fp.GetPosition().x), -mm(fp.GetPosition().y)  # every footprint here has its origin at the body centre
    only = {n for n, *_ in ours} ^ {n for n, *_ in theirs}
    seen.setdefault((lc, lib[lc]["title"], str(fp.GetFPID().GetLibItemName())), []).append((ref, err, best[1][0], sorted(only)))
    rows.append([ref, f"{x - mm(ORIGIN.x):.4f}mm", f"{y + mm(ORIGIN.y):.4f}mm", "Bottom" if back else "Top", rot])
with open(sys.argv[3], "w", newline="") as f:
    w = csv.writer(f)
    w.writerow(["Designator", "Mid X", "Mid Y", "Layer", "Rotation"])
    w.writerows(rows)
print(len(rows), "parts placed")
for (lc, title, name), v in seen.items():
    print(f"{lc:10s} {title[:38]:38s} vs {name[:34]:34s} pad error {max(q[1] for q in v):.2f} mm, next angle {min(q[2] for q in v):.2f}, unmatched {v[0][3]}  {','.join(q[0] for q in v)[:40]}")
