# JaisorEsc

Single-motor ESC for FPV drones: 3–6S, designed for 50 A, running [AM32](https://github.com/am32-firmware/AM32) firmware. It's an individual ESC, one per arm, not a 4-in-1. 25 × 15 mm, with large solder pads for the battery and motor wires.

> **Status: v0.2 is a design only. No board has been built or tested yet.** The current and heat figures below are calculated, not measured.

![JaisorEsc](docs/images/pcb-iso.png)

## Specifications

| | |
|---|---|
| Battery | 3–6S LiPo, 25.2 V maximum. **Not for 8S** |
| Current | 50 A design target with strong prop airflow. No burst rating until it's tested |
| MOSFETs | 6 × Infineon IQE013N04LM6, 40 V, 1.35 mΩ max |
| Microcontroller | AT32F421G8U7, Cortex-M4 at 120 MHz |
| Firmware | AM32, stock target `AT32DEV_F421` |
| Gate driver | NSG2065Q, on its own 10 V supply |
| Input signal | DShot, including bidirectional DShot |
| Telemetry | RPM, current, voltage and temperature over the DShot signal wire. No separate telemetry wire |
| Current sensor | 0.2 mΩ shunt and INA280A3 amplifier, 20 mV/A |
| BEC | None. The board makes 10 V and 3.3 V for itself only |
| Board | 25 × 15 mm, 6 layers, 1.6 mm, 2 oz copper, parts on both sides |

**Low noise:** six 10 µF 50 V X7R capacitors sit next to the MOSFETs, with a snubber on each phase, a 26 V surge clamp on the supply and unbroken ground planes under the power stage. Two external 470 µF 35 V low-impedance capacitors are part of the design, not optional.

**Heat at 50 A (calculated):** about 6.5 W in the copper and about 16 W in total, before switching losses.

## Wiring

![Top](docs/images/pcb-top.png)

Top side, with the battery pads on the left:

| Pads | Where | Size |
|---|---|---|
| **BAT +** | left, upper, marked + | 4.2 × 6.7 mm |
| **BAT −** | left, lower, marked − | 4.2 × 6.7 mm |
| **Capacitors − and +** | bottom edge, middle: − on the left, + on the right | 2.6 × 2.6 mm |
| **Motor** | right, three pads, on both sides of the board | 3.7 × 4.3 mm |

Solder the two 470 µF capacitors (Panasonic EEU-FR1V471) in parallel to the capacitor pads, with the shortest leads you can manage. The three motor wires can go in any order; swap any two to reverse the motor.

![Bottom](docs/images/pcb-bottom.png)

Bottom side, seen from below:

| Pads | Where | Use |
|---|---|---|
| **SIG** | top right corner | DShot signal from the flight controller |
| **G** | below SIG | Signal ground |

The four small square pads are for programming:

| Pad | Signal | Where |
|---|---|---|
| TP1 | SWDIO | middle, lower of the close pair |
| TP2 | SWCLK | middle, upper of the close pair |
| TP3 | Reset | middle, near the top edge |
| TP4 | 3.3 V | next to the SIG label |

## First power-up

1. Check for a short between BAT + and BAT −.
2. Power the battery pads from a bench supply at about 12 V, limited to 100–200 mA, with no motor connected.
3. Check for 3.3 V on TP4, then program the board as below.

## Programming

A blank board needs the AM32 bootloader once, through the test pads. After that, firmware goes in over the signal wire. These steps haven't been tried on a real board yet.

You need:

- An AT-Link programmer, such as the AT-Link-EZ. An ST-Link needs a version of OpenOCD that supports AT32 chips.
- The bootloader, [`AM32_F421_BOOTLOADER_PB4_V20.hex`](https://github.com/am32-firmware/AM32-bootloader/releases/tag/v20.0.0). It must be the **PB4** version, because PB4 is the signal pin.
- The firmware, `AM32_AT32DEV_F421_<version>.hex`, from the [AM32 releases](https://github.com/am32-firmware/AM32/releases). The board's pins and sensor scaling were checked against version 2.22.
- A flight controller running Betaflight.

**Bootloader, once per board:**

1. Solder thin wires on the bottom side: TP1 to SWDIO, TP2 to SWCLK and G to GND. Leave the programmer's 3.3 V and 5 V outputs disconnected.
2. Power the battery pads as in the first power-up, with no motor connected.
3. In the AT-Link software, choose AT32F421 and connect. If it reports read protection, disable it, which erases the chip. If it won't connect, hold TP3 to G and release it as you click connect.
4. Add the bootloader file, flash it and wait for the verify message. Power off and remove the wires.

**Firmware, and later updates:**

1. Connect SIG and G to a motor output and ground on the flight controller, plug its USB into the computer and power the ESC.
2. Close Betaflight, open [am32.ca](https://am32.ca) in Chrome or Edge, and connect to the flight controller's port.
3. Select the ESC. A new board may show "No EEprom", which is normal.
4. Load the `AT32DEV_F421` file and flash it. If it still shows no settings, write the defaults.
5. Connect a motor **without a prop** and spin it up gently from Betaflight's Motors tab, with the current limit still low.

## Schematic

![Schematic](docs/images/schematic.svg)

Also as a [PDF](docs/JaisorEsc-schematic.pdf). The [parts list](docs/JaisorEsc-bom.csv) has manufacturer and LCSC part numbers.

## Fabrication

The design rules and part numbers are chosen for JLCPCB. The fab package isn't tracked in git; the commands are in [CLAUDE.md](CLAUDE.md).

| Option | Value |
|---|---|
| Layers, thickness | 6 layers, 1.6 mm |
| Copper | 2 oz outside and inside. 1 oz inside also works, but adds about 2.4 W at 50 A |
| Vias | 0.2 mm hole, 0.35 mm pad, filled and capped, because some sit in solder pads |
| Minimum track and gap | 0.16 mm |
| Panel separation | Mouse bites, not V-cut: copper runs to 0.25 mm from the edge |
| Assembly | Both sides, with 0201 parts |

Before approving an order, check the direction of the chips, MOSFETs and both diodes in the assembler's preview. The parts on the board came to about $20 per ESC on 2026-12-25, without the board, assembly or the two external capacitors.

In the images, generic models stand in for the MOSFETs and the shunt.

## Safety

This is an experimental design, provided as is, with no warranty. It has no fuse and **no reverse-polarity protection**: connecting the battery backwards will destroy it. Take the prop off for all bench work.
