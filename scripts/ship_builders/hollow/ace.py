"""Hollow Reach Ace — NARROW WATCH-RUNNER (Pass C full geometry overhaul).

Bible §5.2 Ace: "A narrow watch-runner with folded sensor vanes and a
very low emission profile."

Pass C Fixes:
- Deepens the previously razor-flat core (ht/len was 0.09!) into a volumetric
  stealth knife-hull with sculpted dorsal sensor spine, ventral keel blade,
  and layered folded dusk-mauve sensor vane wings (target ht/len ~0.26–0.34).
- Replaces wide flat horizontal side poles (which dropped proxy cover to 89%)
  with tight folded flank vane packs and an elevated swept dorsal listening
  boom (length 1.85 u >= 0.15*7.2 = 1.08 §G2) carrying a smooth parabolic
  cold-blue dish ear, pushing cover to ~98–100% while keeping a narrow,
  predatory runner silhouette (len/beam ~2.6–3.4).
- Replaces dense flat plate_grid quilting with multi-segment beveled wrap
  carapaces, recessed shutter vents, armored bow shutter cowl, one deeply
  hooded buried command lantern, and a low-emission 2-nozzle hollow baffled
  stern drive.

STATIONS (z as fractions of l=7.2; half-extents ABSOLUTE):
    Loft nose at l*-0.525 = -3.780; transom at l*+0.470 = +3.384.
    Max spanZ ≈ 7.45–7.60 u (strictly > light ~6.9 u and << cutter ~11 u).
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
import ship_kit as kit
from . import hardware as hw
from . import shroud as sh
from . import surface as sf


# Absolute seating. Never multiplied by ship l, b or h.
_BURY = 0.10
_DRIVE_DEP = 0.48
_MAST_LEN = 1.95  # elevated angled listening boom; G2 floor = 0.15*7.2 = 1.08


# ===========================================================================
# STATION LIST
# ===========================================================================

def _ace_stations(l, b, h):
    """Deep, narrow stealth watch-runner loft. Absolute half-extents."""
    _ = (b, h)
    return [
        # -- BOW: pointed shuttered sensor prow ------------------------------
        sf.fair(l * -0.525, 0.28, 0.30,  0.02),  # loft nose
        sf.fair(l * -0.455, 0.40, 0.42,  0.02),
        sf.fair(l * -0.360, 0.48, 0.50,  0.01),
        sf.fair(l * -0.265, 0.54, 0.55,  0.00),  # bow/mid seam

        # -- MID: deep narrow runner hull ------------------------------------
        sf.fair(l * -0.120, 0.60, 0.60,  0.01),
        sf.fair(l *  0.020, 0.62, 0.62,  0.01),  # max beam 1.24, core ht 1.24
        sf.fair(l *  0.180, 0.56, 0.54,  0.00),  # mid/stern seam

        # -- STERN: tapered quiet 2-nozzle transom ---------------------------
        sf.fair(l *  0.300, 0.50, 0.46,  0.00),
        sf.fair(l *  0.400, 0.45, 0.40,  0.00),
        sf.fair(l *  0.470, 0.42, 0.36,  0.00),  # transom
    ]


def _min_skin(stations, z0, z1, samples=9):
    """Min straight-flank half-extents on [z0, z1]."""
    hw_m = 1e9
    st_h = 1e9
    fw_m = 1e9
    yo_s = 0.0
    n = max(int(samples), 2)
    for i in range(n):
        z = z0 + (z1 - z0) * i / float(n - 1)
        hw_v, hh_v, yo, ch = sf.section(stations, z)
        ch = sf.clamped(hw_v, hh_v, ch)
        hw_m = min(hw_m, hw_v)
        st_h = min(st_h, hh_v - ch)
        fw_m = min(fw_m, hw_v - ch)
        yo_s += yo
    return hw_m, st_h, fw_m, yo_s / float(n)


# ===========================================================================
# STRUCTURAL SUB-ASSEMBLIES
# ===========================================================================

def _folded_vane_packs(parts, hull_mat, stations, z_bow_s, z_mid_s, detail):
    """Sculpted folded dusk-mauve sensor vane pods tucked along the flanks.

    Starboard deploys a longer 3-blade folded listening-vane fairing and 5
    passive vanes; port stows a tighter 2-blade pack and 3 passive vanes
    (functional watch-runner asymmetry).
    """
    z_mid = 0.5 * (z_bow_s + z_mid_s)
    hw_m, st_h, _fw_m, yo_m = _min_skin(stations, z_bow_s + 0.14, z_mid_s - 0.14)

    # Bilateral dusk-mauve wrap carapaces hugging the deep flanks
    wrap_w = max((z_mid_s - z_bow_s) - 0.34, 1.40)
    wrap_h = max(st_h * 2.0 * 1.12, 0.72)
    wrap_t = 0.14
    for side, facing in ((1.0, 'starboard'), (-1.0, 'port')):
        cx = side * (hw_m - _BURY + wrap_t * 0.5 + 0.04)
        sh.wrap_panel(parts, 'ace.wrap.' + facing, hull_mat,
                      (cx, yo_m, z_mid),
                      size=(wrap_w, wrap_h, wrap_t),
                      facing=facing, detail=detail)

    # Folded sensor-vane fairings (upper & lower swept armored blades tucked
    # tight to the fuselage so spanX stays sleek and proxy cover stays ~99%!)
    for side, tag, is_stbd in ((1.0, 's', True), (-1.0, 'p', False)):
        vane_len = 2.65 if is_stbd else 2.20
        vane_z = z_mid + (0.12 if is_stbd else 0.28)
        # Upper folded vane fairing
        sh.chamfer_bev(parts, 'ace.vane-wing.up.' + tag, kit.ROLE_ARMOUR,
                       (side * (hw_m + 0.26), yo_m + 0.40, vane_z),
                       (0.34, 0.16, vane_len), hull_mat,
                       chamfer=0.06, detail=detail, bevel=0.020,
                       col=sh.WRAP_MAUVE_SRGB)
        # Lower folded vane fairing
        sh.chamfer_bev(parts, 'ace.vane-wing.lo.' + tag, kit.ROLE_HULL,
                       (side * (hw_m + 0.22), yo_m - 0.38, vane_z + 0.14),
                       (0.30, 0.15, vane_len * 0.88), hull_mat,
                       chamfer=0.06, detail=detail, bevel=0.020,
                       col=sh.HULL_DARK_SRGB)
        if detail >= 2:
            # Structural hinge struts locking folded vanes cleanly into the core
            for hi, dz in enumerate((-vane_len * 0.30, vane_len * 0.28)):
                sh.bev_box(parts, 'ace.vane-hinge.%s.%d' % (tag, hi),
                           kit.ROLE_TRIM,
                           (side * (hw_m + 0.08), yo_m + 0.36, vane_z + dz),
                           (0.28, 0.18, 0.22), hull_mat,
                           detail=detail, bevel=0.016, col=sh.TRIM_STEEL_SRGB)
                sh.bev_box(parts, 'ace.vane-hinge-lo.%s.%d' % (tag, hi),
                           kit.ROLE_TRIM,
                           (side * (hw_m + 0.06), yo_m - 0.34, vane_z + 0.14 + dz * 0.8),
                           (0.24, 0.16, 0.20), hull_mat,
                           detail=detail, bevel=0.016, col=sh.TRIM_STEEL_SRGB)
        if detail >= 3:
            # Folded louver sensor slats tucked between upper/lower vane wings
            for si in range(3 if is_stbd else 2):
                sz = vane_z - 0.65 + si * 0.62
                sh.bev_box(parts, 'ace.vane-fin.%s.%d' % (tag, si),
                           kit.ROLE_TRIM,
                           (side * (hw_m + 0.32), yo_m + 0.02, sz),
                           (0.14, 0.56, 0.20), hull_mat,
                           detail=detail, bevel=0.014,
                           col=sh.WRAP_LIGHT_SRGB if si % 2 == 0 else sh.TRIM_STEEL_SRGB)


def _dorsal_spine_and_keel(parts, glow, hull_mat, glow_mat, stations,
                           z_bow_s, z_mid_s, z_trans, l, detail):
    """Deep stealth dorsal sensor ridge, hooded lantern, and ventral keel fin."""
    z_sp = l * -0.020
    sp_len = (z_mid_s - z_bow_s) * 1.18
    ty_sp = sf.top_y(stations, z_sp, 0.0)
    by_sp = sf.bottom_y(stations, z_sp, 0.0)

    # Sculpted dorsal watch spine (adds clean vertical depth!)
    sh.chamfer_bev(parts, 'ace.dorsal.spine', kit.ROLE_HULL,
                   (0.0, ty_sp + 0.14, z_sp),
                   (0.58, 0.42, sp_len), hull_mat,
                   chamfer=0.14, detail=detail, bevel=0.024,
                   col=sh.HULL_DARK_SRGB)
    # Ventral stealth keel blade (balances Y mass & deepens silhouette!)
    sh.chamfer_bev(parts, 'ace.ventral.keel', kit.ROLE_HULL,
                   (0.0, by_sp - 0.14, z_sp + 0.18),
                   (0.46, 0.42, sp_len * 0.96), hull_mat,
                   chamfer=0.12, detail=detail, bevel=0.024,
                   col=sh.HULL_DARK_SRGB)

    if detail < 2:
        return

    # Mauve dorsal ridge cap + aft dorsal stabilizer blade
    sh.bev_box(parts, 'ace.dorsal.cap', kit.ROLE_ARMOUR,
               (0.0, ty_sp + 0.32, z_sp - 0.10),
               (0.36, 0.16, sp_len * 0.72), hull_mat,
               detail=detail, bevel=0.018, col=sh.WRAP_MAUVE_SRGB)
    z_fin = 0.5 * (z_mid_s + z_trans)
    ty_f = sf.top_y(stations, z_fin, 0.0)
    by_f = sf.bottom_y(stations, z_fin, 0.0)
    sh.chamfer_bev(parts, 'ace.stern.fin.top', kit.ROLE_ARMOUR,
                   (0.0, ty_f + 0.16, z_fin),
                   (0.22, 0.44, 1.56), hull_mat,
                   chamfer=0.07, detail=detail, bevel=0.018,
                   col=sh.WRAP_MAUVE_SRGB)
    sh.chamfer_bev(parts, 'ace.stern.fin.bot', kit.ROLE_HULL,
                   (0.0, by_f - 0.14, z_fin),
                   (0.22, 0.38, 1.48), hull_mat,
                   chamfer=0.07, detail=detail, bevel=0.018,
                   col=sh.HULL_DARK_SRGB)

    # One deeply hooded buried command lantern inset on forward dorsal spine
    z_lamp = l * -0.140
    hw.buried_lantern(parts, glow, 'ace.lantern', hull_mat, glow_mat,
                      (0.0, ty_sp + 0.36, z_lamp), facing='up', detail=detail)


# ===========================================================================
# BUILD FUNCTION
# ===========================================================================

def build_ace(parts, glow, l, b, h, hull_mat, glow_mat, detail):
    """Build the Hollow Reach narrow watch-runner (ace class)."""
    _ = (b, h)
    H = kit.ROLE_HULL
    stations = _ace_stations(l, b, h)

    z_nose = l * -0.525
    z_bow_s = l * -0.265
    z_mid_s = l *  0.180
    z_trans = l *  0.470

    # ── Sealed beveled stealth watch-runner loft (detail 0+) ─────────────
    sh.beveled_loft(parts, 'ace.hull', H, stations, hull_mat,
                    detail=detail, bevel=0.028, col=sh.HULL_MID_SRGB)

    # ── DRIVE FACE at transom (always; 2 hollow baffled glowing nozzles) ─
    hw_t, hh_t, yo_t, _ = sf.section(stations, z_trans)
    hw.drive_face(parts, glow, 'ace.drive', hull_mat, glow_mat,
                  (0.0, yo_t, z_trans), hw_t, hh_t,
                  nozzles=2, depth=_DRIVE_DEP, detail=detail)

    if detail < 1:
        return

    # ── DORSAL SPINE + VENTRAL KEEL + HOODED LANTERN (detail 1+) ─────────
    _dorsal_spine_and_keel(parts, glow, hull_mat, glow_mat, stations,
                           z_bow_s, z_mid_s, z_trans, l, detail)

    # ── WRAPS + FOLDED SENSOR VANE PACKS (detail 1+) ─────────────────────
    _folded_vane_packs(parts, hull_mat, stations, z_bow_s, z_mid_s, detail)

    # ── SWEPT LISTENING BOOM (§G2, 1.95 u >= 1.08) + PARABOLIC DISH EAR ──
    # Angled up-and-starboard from an armored dorsal root so silhouette stays
    # sleek and capsule coverage stays >= 97%!
    z_mast = l * 0.045
    x_mast = 0.22
    ty_m = sf.top_y(stations, z_mast, x_mast)
    root_loc = (x_mast, ty_m + 0.12, z_mast)
    hw.sensor_root(parts, 'ace.root.s', hull_mat, root_loc, detail=detail)
    boom_dir = (0.48, 0.78, 0.40)  # swept aft-up-starboard runner antenna!
    sh.listening_mast(parts, 'ace.mast.s', hull_mat,
                      (root_loc[0], root_loc[1] + 0.06, root_loc[2]),
                      length=_MAST_LEN, facing=boom_dir,
                      detail=detail, dish=(detail >= 3),
                      dish_facing=(0.24, 0.14, -0.96), dish_radius=0.28)
    # Shorter stowed port listening spar (functional asymmetry, no dish)
    z_mp = l * 0.120
    ty_mp = sf.top_y(stations, z_mp, -0.22)
    sh.listening_mast(parts, 'ace.mast.p', hull_mat,
                      (-0.22, ty_mp + 0.04, z_mp),
                      length=1.15, facing=(-0.44, 0.72, 0.54),
                      detail=detail, dish=False)

    if detail < 2:
        return

    # ── BOW SHUTTER COWL + NOSE SENSOR LOUVERS (detail 2+) ───────────────
    hw_b, hh_b, yo_b, _ = sf.section(stations, z_nose + 0.16)
    sh.shutter_bank(parts, 'ace.bow.shutter', hull_mat,
                    (0.0, yo_b, z_nose + 0.04),
                    size=(max(hw_b * 1.65, 0.46), max(hh_b * 1.55, 0.46), 0.16),
                    facing='nose', detail=detail)
    # Armored prow brow cheek plates framing the narrow sensor nose
    z_bp = 0.5 * (z_nose + z_bow_s)
    hw_p, hh_p, yo_p, _ = sf.section(stations, z_bp)
    for side, tag in ((-1.0, 'p'), (1.0, 's')):
        sh.bev_box(parts, 'ace.bow.cheek.' + tag, kit.ROLE_HULL,
                   (side * (hw_p - 0.02), yo_p, z_bp),
                   (0.18, hh_p * 1.12, 1.38), hull_mat,
                   detail=detail, bevel=0.020, col=sh.HULL_DARK_SRGB)
        if detail >= 3:
            sh.shutter_bank(parts, 'ace.bow.slit.' + tag, hull_mat,
                            (side * (hw_p + 0.06), yo_p, z_bp),
                            size=(0.68, 0.34, 0.12),
                            facing='starboard' if side > 0 else 'port',
                            detail=detail)

    # ── ZONE COLLARS + SHUTTER SEAMS (detail 2+) ─────────────────────────
    for tag, z_seam in (('bow', z_bow_s), ('stern', z_mid_s)):
        sh.seam_collar(parts, 'ace.collar.' + tag, stations, z_seam,
                       hull_mat, over=0.055, thick=0.14, detail=detail,
                       col=sh.TRIM_STEEL_SRGB)
        ty_s = sf.top_y(stations, z_seam, 0.0)
        sh.shutter_seam(parts, 'ace.seam.' + tag, hull_mat,
                        (0.0, ty_s + 0.02, z_seam), detail=detail)

    # ── PASSIVE ARRAYS (detail 2+): starboard 5 vanes, port 3 stowed ─────
    z_vs = l * -0.140
    z_vp = l *  0.040
    hw_vs = sf.flank_x(stations, z_vs, 0.0)
    hw_vp = sf.flank_x(stations, z_vp, 0.0)
    hw.passive_array(parts, 'ace.vane.s', hull_mat,
                     (hw_vs + 0.04, 0.02, z_vs),
                     count=5, axis='z', detail=detail)
    hw.passive_array(parts, 'ace.vane.p', hull_mat,
                     (-(hw_vp + 0.04), 0.02, z_vp),
                     count=3, axis='z', detail=detail)

    # ── STERN THRUSTER SIDE FAIRINGS (detail 2+) ─────────────────────────
    z_st = 0.5 * (z_mid_s + z_trans)
    hw_s, hh_s, yo_s, _ = sf.section(stations, z_st)
    for side, tag in ((-1.0, 'p'), (1.0, 's')):
        sh.chamfer_bev(parts, 'ace.stern.shroud.' + tag, kit.ROLE_ARMOUR,
                       (side * (hw_s - 0.02), yo_s, z_st),
                       (0.22, hh_s * 1.10, 1.48), hull_mat,
                       chamfer=0.07, detail=detail, bevel=0.020,
                       col=sh.WRAP_MAUVE_SRGB)
