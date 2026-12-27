# JaisorEsc

Single-motor ESC for FPV drones: 3–6S, designed for 50 A, running [AM32](https://github.com/am32-firmware/AM32) firmware. It's an individual ESC, one per arm, not a 4-in-1. 32 × 16.7 mm, with large solder pads for the battery and motor wires.

> **Status: v0.1, still in design. No board has been built or tested yet.** The current and heat figures below are calculated, not measured.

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
| Status LEDs | Red and green on each side. They need a custom firmware build, see [Status LEDs](#status-leds) |
| BEC | None. The board makes 10 V and 3.3 V for itself only |
| Board | 32 × 16.7 mm, 6 layers, 1.6 mm, 2 oz copper, parts on both sides |

**Low noise:** eighteen 10 µF 50 V X7R capacitors sit next to the MOSFETs, six per phase, with a snubber on each phase, a 26 V surge clamp on the supply and unbroken ground planes under the power stage. A low-ESR capacitor on the battery leads is required too; see [Wiring](#wiring).

**Heat at 50 A (calculated):** about 5.5 W in the copper and about 15 W in total, before switching losses. A copper strip on the [VM bar](#copper-bar-optional) brings the copper loss down to about 4.9 W.

## Wiring

Example: a quadcopter with four of these ESCs and a 6S battery.

![Four JaisorEsc boards wired to a flight controller, a PDB, four motors and a 6S battery](docs/images/wiring-quad.svg)

- **Power:** the battery feeds the power distribution board (PDB), which feeds each ESC's BAT + and BAT −. The PDB has to be rated for 25.2 V and for the current of all four motors together. The ESC has no 5 V output, so the flight controller needs its own supply.
- **Signal:** run SIG and G from each ESC to the matching motor output on the flight controller. Telemetry comes back on the same signal wire, so no other wire is needed.
- **Motor numbers and directions** are Betaflight's defaults. Check them against your flight controller's setup.
- **First battery connection:** take the props off, check + and − on every ESC, and use a current-limited supply or a smoke stopper.

### Battery and motor pads

![Top](docs/images/pcb-top.png)

Top side, with the battery pads on the left:

| Pads | Where | Size |
|---|---|---|
| **BAT +** | left, upper, marked + | 4.2 × 7.4 mm |
| **BAT −** | left, lower, marked − | 4.2 × 7.4 mm |
| **Motor** | right, three pads, on both sides of the board | 3.7 × 4.8 mm on top, 2.2 × 4.8 mm below |
| **VM bar** | the long bare strip in the middle | 1.3 × 15.3 mm |

**Capacitor (required):** solder a low-ESR electrolytic capacitor across the battery leads, right at the ESC's BAT + and BAT − pads.

- Use 1000 µF 35 V, or two 470 µF 35 V in parallel, such as Panasonic EEU-FR1V471. On 6S, don't go below 35 V.
- The stripe on the can marks −. A capacitor fitted backwards can burst.
- Keep its leads as short as you can, ideally under 10 mm. Fit it at the ESC end, not at the battery: it absorbs the voltage spikes that the battery wires cause.
- Insulate the leads and secure the can with heat-shrink, glue or a zip tie.

The three motor wires can go in any order; swap any two to reverse the motor.

### Copper bar (optional)

The bare L-shaped strip next to the capacitors carries battery current from the shunt to all three phases. The board works without anything on it. To carry high current with less heat, solder a copper strip along it, about 1.2 mm wide and 0.8 mm thick, or a bare 1 mm copper wire. By calculation that saves about 0.6 W at 50 A.

The strip is at battery voltage and the nearest capacitor pads, some of them ground, are only 0.25 mm away. Keep it inside the pad, and check for a short between BAT + and BAT − afterwards.

### Signal and programming pads

![Bottom](docs/images/pcb-bottom.png)

Bottom side, seen from below:

| Pads | Where | Use |
|---|---|---|
| **SIG** | top right corner | DShot signal from the flight controller |
| **G** | below SIG | Signal ground |

Everything needed for programming is on this side, so a pogo-pin jig can reach it all from below. Positions are pad centres in mm, seen from the top: X from the battery end, Y from the long edge on the BAT − side.

| Pad | Signal | X | Y | Size | Where, seen from below |
|---|---|---|---|---|---|
| TP1 | SWDIO | 12.85 | 6.10 | 0.9 × 0.9 | middle, lower of the vertical pair |
| TP2 | SWCLK | 12.85 | 8.60 | 0.9 × 0.9 | middle, upper of the vertical pair |
| TP3 | Reset | 12.70 | 15.10 | 0.9 × 0.9 | top edge, left of the + |
| TP4 | 3.3 V, for checking only | 3.85 | 14.90 | 0.9 × 0.9 | next to the SIG label |
| TP5 | Battery +, for programming only | 10.70 | 15.25 | 1.4 × 1.9 | top edge, right of the + |
| SIG | DShot signal | 1.25 | 15.20 | 1.5 × 1.9 | top right corner |
| G | Ground | 1.25 | 12.95 | 1.5 × 1.9 | below SIG |

**For a jig:** pins are at least 2 mm apart, so standard P75 pogo pins fit. Leave room for parts up to about 2 mm tall on this side. Key the pocket or mark it clearly: a board put in backwards doesn't short the supply, but can put battery voltage on the programmer. Limit the supply to 200 mA. TP5 is behind the current shunt and is not for running a motor.

## First power-up

1. Check for a short between BAT + and BAT −.
2. Power the battery pads, or TP5 and G, from a bench supply at about 12 V, limited to 100–200 mA, with no motor connected.
3. Check for 3.3 V on TP4, then program the board as below.

## Programming

A blank board needs the AM32 bootloader once, through the test pads. After that, firmware goes in over the signal wire. These steps haven't been tried on a real board yet.

You need:

- An AT-Link programmer, such as the AT-Link-EZ. An ST-Link needs a version of OpenOCD that supports AT32 chips.
- The bootloader, [`AM32_F421_BOOTLOADER_PB4_V20.hex`](https://github.com/am32-firmware/AM32-bootloader/releases/tag/v20.0.0). It must be the **PB4** version, because PB4 is the signal pin.
- The firmware, `AM32_AT32DEV_F421_<version>.hex`, from the [AM32 releases](https://github.com/am32-firmware/AM32/releases). The board's pins and sensor scaling were checked against version 2.22.
- A flight controller running Betaflight.

**Bootloader, once per board:**

1. Use a jig, or solder thin wires on the bottom side: TP1 to SWDIO, TP2 to SWCLK and G to GND. Leave the programmer's 3.3 V and 5 V outputs disconnected.
2. Power the board as in the first power-up, with no motor connected.
3. In the AT-Link software, choose AT32F421 and connect. If it reports read protection, disable it, which erases the chip. If it won't connect, hold TP3 to G and release it as you click connect.
4. Add the bootloader file, flash it and wait for the verify message. Power off before removing the board or wires.

**Firmware, and later updates:**

1. Connect SIG and G to a motor output and ground on the flight controller, plug its USB into the computer and power the ESC.
2. Close Betaflight, open [am32.ca](https://am32.ca) in Chrome or Edge, and connect to the flight controller's port.
3. Select the ESC. A new board may show "No EEprom", which is normal.
4. Load the `AT32DEV_F421` file and flash it. If it still shows no settings, write the defaults.
5. Connect a motor **without a prop** and spin it up gently from Betaflight's Motors tab, with the current limit still low.

## Status LEDs

There is one red and one green LED on each side. AM32 uses them like this:

| LED | Meaning |
|---|---|
| Red | Powered up, not armed yet |
| Green | Armed |
| Red again | Stopped by the stuck-motor protection |

The stock `AT32DEV_F421` firmware has no LED support, so the LEDs stay dark with it. Everything else works. To use them, build AM32 with a target of your own: in `Inc/targets.h`, copy the `AT32DEV_F421` block, rename it to `JAISORESC_F421` in both the `#ifdef` and `FILE_NAME`, and add these lines before its `#endif`:

```c
#define USE_RGB_LED
#define RED_PORT   GPIOB
#define RED_PIN    GPIO_PINS_7
#define GREEN_PORT GPIOB
#define GREEN_PIN  GPIO_PINS_5
#define BLUE_PORT  GPIOB
#define BLUE_PIN   GPIO_PINS_3
```

Then run `make JAISORESC_F421`. AM32 expects a blue pin, but never turns blue on; PB3 isn't connected on this board. This was worked out from AM32's source and hasn't been built or tried yet.

## Schematic

![Schematic](docs/images/schematic.svg)

Also as a [PDF](docs/JaisorEsc-schematic.pdf). The [parts list](docs/JaisorEsc-bom.csv) has manufacturer and LCSC part numbers.

## Fabrication

The design rules and part numbers are chosen for JLCPCB. The fab package isn't tracked in git; the commands are in [CLAUDE.md](CLAUDE.md).

| Option | Value |
|---|---|
| Layers, thickness | 6 layers, 1.6 mm |
| Copper | 2 oz outside and inside. 1 oz inside also works, but adds about 1.6 W at 50 A |
| Vias | 0.2 mm hole, 0.35 mm pad, filled and capped, because some sit in solder pads |
| Minimum track and gap | 0.16 mm |
| Panel separation | Mouse bites, not V-cut: copper runs to 0.25 mm from the edge |
| Assembly | Both sides, with 0201 parts |

Before approving an order, check the direction of the chips, MOSFETs, LEDs and both diodes in the assembler's preview. The parts on the board came to about $21 per ESC on 2026-12-26, without the board, assembly or the external capacitor.

In the images, generic models stand in for the MOSFETs and the shunt.

## Safety

This is an experimental design, provided as is, with no warranty. It has no fuse and **no reverse-polarity protection**: connecting the battery backwards will destroy it. Take the prop off for all bench work.

## License

Copyright 2026 Jordan Marinov (JaisorGadgets).

**Hardware:** the design (schematic, board, symbols, footprints) and its documentation, including the images, are licensed under the [CERN Open Hardware Licence Version 2 – Permissive](LICENSE) (CERN-OHL-P-2.0). You may redistribute and modify them, and make and sell products from them, under the terms of the licence. They are distributed WITHOUT ANY EXPRESS OR IMPLIED WARRANTY, INCLUDING OF MERCHANTABILITY, SATISFACTORY QUALITY AND FITNESS FOR A PARTICULAR PURPOSE. See section 5 of the licence for the disclaimer and limitation of liability.

**Software:** the scripts in `tools/` are licensed under the [MIT License](tools/LICENSE).

**Not covered:** the Jaisor Gadgets name and logo, including `tools/logo.json`. If you sell your own version of the board, replace them with your own. Symbols and footprints from KiCad's libraries stay under [KiCad's library licence](https://www.kicad.org/libraries/license/), which allows their use in any design. The AM32 firmware is a separate project with its own licence and isn't included here.

Source location: https://github.com/jaisor/JaisorEsc
