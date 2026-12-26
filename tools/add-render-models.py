# SPDX-License-Identifier: MIT
# Adds stand-in 3D bodies to a scratch copy of the board, for the README renders only. KiCad has no model of
# the MOSFET or the shunt, so a generic 3.3 x 3.3 mm VSON-8 and a plain 2512 resistor stand in for them.
# Run with KiCad's Python on a COPY: python.exe tools/add-render-models.py <copy of JaisorEsc.kicad_pcb>
import sys

import pcbnew

MODELS = "C:/Program Files/KiCad/10.0/share/kicad/3dmodels/"
FET = MODELS + "Package_SON.3dshapes/VSON-8_3.3x3.3mm_P0.65mm_NexFET.step"
SHUNT = MODELS + "Resistor_SMD.3dshapes/R_2512_6332Metric.step"
board = pcbnew.LoadBoard(sys.argv[1])
for f in board.GetFootprints():
    name = FET if f.GetReference().startswith("Q") else SHUNT if f.GetReference() == "RS1" else None
    if name:
        m = pcbnew.FP_3DMODEL()
        m.m_Filename = name
        m.m_Show = True
        f.Models().push_back(m)
board.Save(sys.argv[1])
