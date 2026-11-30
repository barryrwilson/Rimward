"""Lamplighter Guild Light — SERVICE SKIFF (Pass C).

Bible §4.10 light: "An open-looking but pressurized maintenance pod with
tool carousel, floodlights, handrails, and two universal clamp arms."

Pass C overhaul:
- Beveled utility-yellow armored cheek cowlings, bow bumper & dorsal cabin
  canopy over the soot-dark pressurized service pod
- Prominent rotating starboard tool carousel with beveled hot-swap tool pods
- Articulated yellow-and-steel twin clamp arms (gate_fork) with cylindrical
  elbow knuckles, hydraulic pistons & split mechanical jaws
- Exposed open-frame steel truss waist + dorsal roll-cage frame with bolted
  corner gussets (no raw pastel-blue sticks)
- Recessed cobalt diagnostic alcove on port mid flank + yellow utility module
  on starboard flank + brushed-steel handrails & yellow access gantries
- Recessed warm bow & service-band floodlights + 2 hollow glowing stern bells
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
import ship_kit as kit
from . import surface as sf
from . import service as sv
from . import hardware as hw


_SEAM_T = 0.12
_MODULE_BURY = 0.16


def _light_stations(l, b, h):
    """Blocky pressurized pod the fork and truss clamp onto."""
    _ = (b, h)
    return [
        # -- BOW: blunt flood brow ---------------------------------------
        sf.fair(l * -0.380, 0.38, 0.32, 0.05),  # loft nose
        sf.fair(l * -0.320, 0.50, 0.39, 0.04),
        sf.fair(l * -0.211, 0.54, 0.43, 0.03),  # pre-seam
        sf.fair(l * -0.210, 0.72, 0.56, 0.00),  # bow/mid pod wall

        # -- MID: fullest pressurized cabin ------------------------------
        sf.fair(l * -0.010, 0.76, 0.58, 0.00),
        sf.fair(l *  0.219, 0.70, 0.54, 0.00),
        sf.fair(l *  0.220, 0.54, 0.44, 0.02),  # mid/stern waist

        # -- STERN: calm run to the transom / drive plane ----------------
        sf.fair(l *  0.350, 0.48, 0.40, 0.02),
        sf.fair(l *  0.455, 0.42, 0.36, 0.02),  # transom
    ]


def build_light(parts, glow, l, b, h, hull_mat, glow_mat, detail):
    """Build the Lamplighter service skiff (light class)."""
    H = kit.ROLE_HULL
    stations = _light_stations(l, b, h)

    z_nose = l * -0.380
    z_bow = l * -0.210
    z_mid = l * 0.220
    z_trans = l * 0.455
    z_fork = l * -0.226

    # ── Primary pod (always, detail 0+) ─────────────────────────────────
    pod = kit.hull_loft(parts, 'light.pod', H, stations, hull_mat)
    sv.paint_col(pod, sv.SOOT_SRGB)

    # ── DRIVE FACE at the transom (always; 2 hollow glowing nozzles) ────
    d_hw, d_hh, d_yo, _ch = sf.section(stations, z_trans)
    hw.drive_face(parts, glow, 'light.drive', hull_mat, glow_mat,
                  (0.0, d_yo, z_trans), d_hw, d_hh,
                  nozzles=2, depth=0.44, detail=detail)

    if detail < 1:
        return

    # ── GATE FORK (detail 1+): two articulated clamp arms (§G2) ─────────
    yo_f = sf.section(stations, z_fork)[2]
    sv.gate_fork(parts, 'light.fork', hull_mat,
                 (0.0, yo_f, z_fork),
                 facing='nose', reach=sf.CLAMP_REACH,
                 plane='lr', detail=detail)

    # ── TOOL CAROUSEL (detail 1+): starboard mid deck (asymmetry) ───────
    z_car = l * 0.045
    x_car = 0.28
    y_deck = sf.top_y(stations, z_car, x_car)
    hw.tool_carousel(parts, 'light.carousel', hull_mat,
                     (x_car, y_deck + 0.04, z_car), count=4, detail=detail)

    # ── WEATHERED YELLOW PRESSURIZED CABIN COWLINGS (detail 1+) ─────────
    # Forward cabin cupola + brow bumper gives unmistakable utility-pod read.
    z_cab = l * -0.105
    y_cab = sf.top_y(stations, z_cab, 0.0)
    sv.clad_panel(parts, 'light.cabin.canopy',
                  (0.0, y_cab + 0.14, z_cab),
                  (0.92, 0.42, 1.32), hull_mat, detail=detail,
                  col=sv.YELLOW_SRGB, role=kit.ROLE_ACCENT)
    # Recessed armored forward viewport slit on cabin brow
    if detail >= 2:
        kit.box(parts, 'light.cabin.visor', kit.ROLE_RECESS,
                (0.0, y_cab + 0.18, z_cab - 0.64),
                (0.66, 0.16, 0.10), hull_mat)
        # Beveled dark-steel roof skid frame over the canopy
        sv.bev_box(parts, 'light.cabin.roof', kit.ROLE_HULL,
                   (0.0, y_cab + 0.36, z_cab + 0.04),
                   (0.80, 0.09, 1.06), hull_mat, detail=detail,
                   bevel=0.016, col=sv.DARK_STEEL_SRGB)

    # Beveled yellow bow nose cheek bumpers
    z_brow = l * -0.295
    y_brow = sf.section(stations, z_brow)[2]
    fx_brow = sf.flank_x(stations, z_brow, y_brow)
    for side, tag in ((-1.0, 'port'), (1.0, 'stbd')):
        sv.clad_panel(parts, 'light.brow.cowl.' + tag,
                      (side * (fx_brow - 0.04), y_brow + 0.04, z_brow),
                      (0.18, 0.44, 1.02), hull_mat, detail=detail,
                      col=sv.YELLOW_SRGB, role=kit.ROLE_ACCENT)

    # Dorsal utility-yellow shoulder jackets along mid cabin
    z_sh = l * 0.055
    y_sh = 0.24
    fx_sh = sf.flank_x(stations, z_sh, y_sh)
    for side, tag in ((-1.0, 'port'), (1.0, 'stbd')):
        sv.clad_panel(parts, 'light.shoulder.' + tag,
                      (side * (fx_sh - 0.02), y_sh, z_sh),
                      (0.16, 0.28, 2.35), hull_mat, detail=detail,
                      col=sv.YELLOW_DARK_SRGB, role=kit.ROLE_ACCENT)

    if detail < 2:
        return

    # ── OPEN-FRAME WAIST & DORSAL ROLL-CAGE (detail 2+) ─────────────────
    yo_t = sf.section(stations, z_mid)[2]
    sv.truss_bay(parts, 'light.truss.stern', hull_mat,
                 (0.0, yo_t, z_mid), detail=detail)

    _truss_hh = sf.TRUSS_CHORD * 0.42
    z_tr_mid = l * 0.045
    y_tr_mid = sf.top_y(stations, z_tr_mid, 0.0) + _truss_hh - 0.22
    sv.truss_bay(parts, 'light.truss.mid', hull_mat,
                 (0.0, y_tr_mid, z_tr_mid), detail=detail)

    if detail >= 3:
        # Second proud waist bay aft of mid/stern step
        z_ta = z_mid + 0.90
        yo_a = sf.section(stations, z_ta)[2]
        sv.truss_bay(parts, 'light.truss.stern.aft', hull_mat,
                     (0.0, yo_a, z_ta), detail=detail)
        # Compact aft dorsal truss bay bridging mid cage toward stern
        z_tr_aft = l * 0.165
        y_tr_aft = sf.top_y(stations, z_tr_aft, 0.0) + _truss_hh - 0.22
        sv.truss_bay(parts, 'light.truss.mid.aft', hull_mat,
                     (0.0, y_tr_aft, z_tr_aft), detail=detail)

    # ── BEVELED SEAM COLLARS (detail 2+) ────────────────────────────────
    sv.seam_collar(parts, 'light.seam.bow', stations, z_bow, hull_mat,
                   over=0.06, thick=_SEAM_T, detail=detail)
    sv.seam_collar(parts, 'light.seam.stern', stations, z_mid, hull_mat,
                   over=0.06, thick=_SEAM_T, detail=detail)

    # ── YELLOW ACCESS MODULE + RECESSED COBALT BAY (detail 2+) ──────────
    um_half = sf.UTILITY_BOX[0] * 0.50
    y_um = 0.02
    z_um_s = l * 0.090
    fx_s = sf.flank_x(stations, z_um_s, y_um)
    sv.utility_module(parts, 'light.module.stbd', hull_mat,
                      (fx_s - (um_half - _MODULE_BURY), y_um, z_um_s),
                      detail=detail)
    # Recessed open cobalt engineering bay on the port flank (concept art!)
    z_bay = l * 0.015
    fx_p = sf.flank_x(stations, z_bay, y_um)
    sv.cobalt_bay(parts, glow, 'light.bay.port', hull_mat, glow_mat,
                  (-(fx_p - 0.06), y_um - 0.02, z_bay),
                  (0.32, 0.62, 1.48), facing='port', detail=detail)

    # ── ACCESS RAILS (detail 2+): brushed steel on mid service deck ─────
    for tag, x_rail, z_rail in (
            ('port', -0.26, l * 0.100),
            ('stbd', 0.26, l * -0.075),
    ):
        y_base = sf.top_y(stations, z_rail, x_rail) - 0.08
        sv.access_rail(parts, 'light.rail.%s' % tag, hull_mat,
                       (x_rail, y_base, z_rail),
                       length=1.45, axis='z', detail=detail)

    # ── RECESSED FLOODLIGHTS (detail 2+): bow brow + mid service band ───
    z_flood = z_nose + 0.24
    y_flood = sf.top_y(stations, z_flood, 0.0) + 0.02
    hw.work_lamp(parts, glow, 'light.flood.nose', hull_mat, glow_mat,
                 (0.0, y_flood, z_flood), facing='nose', detail=detail)
    z_mid_lp = z_flood + sf.LAMP_SPACING
    y_mid_lp = sf.straight_top(stations, z_mid_lp) - 0.04
    fx_lp = sf.flank_x(stations, z_mid_lp, y_mid_lp)
    hw.work_lamp(parts, glow, 'light.flood.mid', hull_mat, glow_mat,
                 (fx_lp + 0.02, y_mid_lp, z_mid_lp),
                 facing='starboard', detail=detail)

    # Ventral service winch drum under mid keel
    z_rl = l * 0.040
    by_rl = sf.bottom_y(stations, z_rl, 0.0)
    sv.cable_reel(parts, 'light.reel.keel', hull_mat,
                  (0.0, by_rl + 0.14, z_rl), detail=detail)

    if detail < 3:
        return

    # ── SERVICE LAMPS (detail 3): spaced at sf.LAMP_SPACING ─────────────
    for i in (1, 2):
        z_lp = z_flood + sf.LAMP_SPACING * (i + 1)
        y_lp = sf.straight_top(stations, z_lp) - 0.04
        fx = sf.flank_x(stations, z_lp, y_lp)
        hw.work_lamp(parts, glow, 'light.lamp.%d' % i, hull_mat, glow_mat,
                     (fx + 0.02, y_lp, z_lp), facing='starboard',
                     detail=detail)

    # ── WALKABLE GANTRY SNIPPETS (detail 3) ─────────────────────────────
    for tag, x_gan, z_gan in (
            ('stbd', 0.22, l * 0.155),
            ('port', -0.22, l * -0.070),
    ):
        y_gan = sf.top_y(stations, z_gan, x_gan) - 0.02
        sv.gantry(parts, 'light.gantry.%s' % tag, hull_mat,
                  (x_gan, y_gan, z_gan),
                  length=sf.GANTRY_PITCH, detail=detail)

    # Cross-deck steel handrail
    z_rx = l * 0.020
    y_rx = sf.top_y(stations, z_rx, 0.0) - 0.08
    sv.access_rail(parts, 'light.rail.cross', hull_mat,
                   (0.0, y_rx, z_rx),
                   length=1.24, axis='x', detail=detail)

    # ── EXTRA HOT-SWAP TOOL POD (detail 3): port aft mid flank ──────────
    z_pod = l * 0.165
    y_pod = 0.02
    fx_pod = sf.flank_x(stations, z_pod, y_pod)
    pod_hx = sf.TOOL_POD[0] * 0.50
    x_pod = -(fx_pod - 0.12 + pod_hx)
    hw.tool_pod(parts, 'light.pod.port', hull_mat,
                (x_pod, y_pod, z_pod), detail=detail)

    # ── COBALT DIAGNOSTIC PANELS (detail 3) ─────────────────────────────
    z_dp = l * -0.045
    y_dp = 0.14
    fx_dp = sf.flank_x(stations, z_dp, y_dp)
    hw.diag_panel(parts, 'light.diag.stbd', hull_mat,
                  (fx_dp + 0.01, y_dp, z_dp),
                  facing='starboard', detail=detail)
    z_dp3 = l * 0.185
    x_dp3 = -0.20
    y_dp3 = sf.top_y(stations, z_dp3, x_dp3) - 0.01
    hw.diag_panel(parts, 'light.diag.deck', hull_mat,
                  (x_dp3, y_dp3, z_dp3),
                  facing='up', detail=detail)

    # ── ARMORED CABLE RUNS (detail 3) ───────────────────────────────────
    z_cab = l * 0.050
    y_cab = -0.18
    fx_cab = sf.flank_x(stations, z_cab, y_cab)
    sv.cable_run(parts, 'light.cable.stbd', hull_mat,
                 (fx_cab + 0.01, y_cab, z_cab),
                 length=1.65, axis='z', detail=detail)
    sv.cable_run(parts, 'light.cable.port', hull_mat,
                 (-(fx_cab + 0.01), y_cab, z_cab),
                 length=1.65, axis='z', detail=detail)
