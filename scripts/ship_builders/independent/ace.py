"""Independent Ace — CIVILIAN HOT ROD (Pass C).

Bible §5.1 Ace: "A unique hot rod whose silhouette grows from a
recognizable civilian chassis."

Pass C overhaul:
- Sharpened owner-modified hot-rod silhouette on a recognizable civilian
  chassis, keeping hull verts cleanly inside SHIP_SCALE.ace.hull [4000, 21000]
- Beveled commercial bow cabin with recessed smoked-glass cockpit visor,
  aerodynamic brow fairing, and warm amber instrument glow
- Prominent starboard slate-blue racing blister (``owner_module``) + tuned
  starboard ram-intake pod with a deep hollow revolved scoop mouth and
  external high-pressure transfer conduit into the stern drive pack
- Tuned stern thruster pack: wide beveled nacelle cowlings, twin ventral
  stabilizer skegs, and 4 true hollow glowing thruster bells (2x2 grid)
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
import ship_kit as kit
from . import surface as sf
from . import surplus as su
from . import hardware as hw


# Absolute module sizes. Never multiply by l, b or h.
_BURY = 0.10
_BLISTER = (0.58, 0.40, 1.32)   # racing owner mark; Z >= 1.08
_DRIVE_DEP = 0.54
_SEAM_OVER = 0.05


def _glow_tag(obj):
    if obj:
        obj['skin_role'] = 'glow'
    return obj


def _ace_stations(l, b, h):
    """Lean civilian hot-rod chassis. Half-extents are absolute."""
    _ = (b, h)
    return [
        # -- BOW: blunt civilian cabin attach --------------------------------
        sf.fair(l * -0.525, 0.26, 0.22, 0.04),  # loft nose
        sf.fair(l * -0.460, 0.40, 0.30, 0.05),
        sf.fair(l * -0.400, 0.52, 0.34, 0.05),  # cabin station
        sf.fair(l * -0.280, 0.48, 0.32, 0.03),  # bow/mid seam

        # -- MID: long lean hot-rod stretch ----------------------------------
        sf.fair(l * -0.140, 0.42, 0.28, 0.01),
        sf.fair(l *  0.000, 0.40, 0.27, 0.00),
        sf.fair(l *  0.180, 0.44, 0.30, 0.00),  # mid/stern seam

        # -- STERN: flared tuned nacelle pack for 4-nozzle transom -----------
        sf.fair(l *  0.320, 0.52, 0.36, 0.00),
        sf.fair(l *  0.400, 0.54, 0.37, 0.00),
        sf.fair(l *  0.470, 0.52, 0.36, 0.00),  # transom
    ]


def _flank_pod_x(stations, z, y, half_w, side, bury):
    fx = sf.flank_x(stations, z, y)
    return side * (fx - bury + half_w)


def _human_ports(parts, mat, loc, count, detail):
    """Framed recessed HUMAN flank ports on the cabin."""
    if detail < 2:
        return
    n = count if detail >= 3 else max(1, count // 2)
    sx, _sy, sz = sf.CIVILIAN_CABIN
    pitch = sf.PORT_SPACING
    span = pitch * (n - 1)
    if span > sz - 0.28:
        n = max(1, int((sz - 0.28) / pitch) + 1)
        span = pitch * (n - 1)
    z0 = loc[2] - span * 0.5 + 0.06
    port = sf.FLANK_PORT
    hx = sx * 0.5 + 0.005
    for i in range(n):
        zz = z0 + pitch * i
        for side, tag in ((-1.0, 'p'), (1.0, 's')):
            if detail >= 3:
                su.bev_box(parts, 'ace.port.fr.%s.%d' % (tag, i),
                           kit.ROLE_HULL,
                           (side * (sx * 0.5 - 0.01), loc[1] + 0.04, zz),
                           (port[0] + 0.04, port[1] + 0.06, port[2] + 0.06),
                           mat, detail=2, bevel=0.012, col=su.DARK_IRON_SRGB)
            p = kit.box(parts, 'ace.port.%s.%d' % (tag, i), kit.ROLE_RECESS,
                        (side * hx, loc[1] + 0.04, zz), port, mat)
            su.paint_col(p, su.GLASS_SRGB)


def build_ace(parts, glow, l, b, h, hull_mat, glow_mat, detail):
    """Build the Independent civilian hot rod (ace class)."""
    _ = (b, h)
    H = kit.ROLE_HULL
    stations = _ace_stations(l, b, h)

    z_bow_s = l * -0.280
    z_mid_s = l * 0.180
    z_trans = l * 0.470
    z_cabin = l * -0.400
    z_blister = l * -0.050
    z_pod = l * 0.095
    z_band = l * -0.145

    # ── Lean civilian loft (always, detail 0+) ──────────────────────────
    loft = kit.hull_loft(parts, 'ace.chassis', H, stations, hull_mat)
    su.paint_col(loft, su.HULL_GRAY_SRGB)

    # ── TUNED 4-NOZZLE HOLLOW DRIVE FACE (always) ───────────────────────
    hw_t, hh_t, yo_t, _ch = sf.section(stations, z_trans)
    hw.drive_face(parts, glow, 'ace.drive', hull_mat, glow_mat,
                  (0.0, yo_t, z_trans), hw_t + 0.04, hh_t + 0.04,
                  nozzles=4, depth=_DRIVE_DEP, detail=detail)

    if detail < 1:
        return

    # ── CIVILIAN CABIN (detail 1+): recognizable shuttle bow mass ───────
    _sx_c, sy_c, sz_c = sf.CIVILIAN_CABIN
    y_cabin_deck = sf.top_y(stations, z_cabin, 0.0)
    cy_cabin = y_cabin_deck - _BURY + sy_c * 0.5
    cabin_loc = (0.0, cy_cabin, z_cabin)
    su.civilian_cabin(parts, 'ace.cabin', hull_mat, cabin_loc, detail=detail)

    # ── RACING BLISTER (detail 1+): G2 owner mark, starboard only ───────
    bx, by, bz = _BLISTER
    bz = max(bz, 0.15 * l)
    yo_b = sf.section(stations, z_blister)[2]
    cx_b = _flank_pod_x(stations, z_blister, yo_b, bx * 0.5, 1.0, _BURY)
    y_b_deck = sf.top_y(stations, z_blister, abs(cx_b) * 0.40)
    cy_b = y_b_deck - _BURY + by * 0.5
    blister_loc = (cx_b, cy_b, z_blister)
    su.owner_module(parts, 'ace.blister', hull_mat, blister_loc,
                    size=(bx, by, bz), detail=detail)

    # ── TUNED STERN NACELLE COWLINGS & VENTRAL SKEGS (detail 1+) ────────
    z_nac = l * 0.345
    sec_n = sf.section(stations, z_nac)
    for side, tag in ((-1.0, 'p'), (1.0, 's')):
        # Outboard flared nacelle cheek fairing
        su.bev_box(parts, 'ace.nacelle.' + tag, kit.ROLE_ARMOUR,
                   (side * (sec_n[0] + 0.08), sec_n[2] + 0.02, z_nac),
                   (0.28, 0.62, 1.65), hull_mat,
                   detail=detail, bevel=0.040, col=su.CHARCOAL_SRGB)
        # Tuned commercial ventral stabilizer skeg (adds crisp profile depth)
        su.bev_box(parts, 'ace.skeg.' + tag, kit.ROLE_TRIM,
                   (side * (sec_n[0] - 0.06), sec_n[2] - sec_n[1] - 0.10,
                    z_nac + 0.12),
                   (0.11, 0.34, 1.28), hull_mat,
                   detail=detail, bevel=0.020, col=su.DARK_IRON_SRGB)
    # Dorsal tuned exhaust shroud spine over the drive bay
    su.bev_box(parts, 'ace.stern.spine', kit.ROLE_ARMOUR,
               (0.0, sec_n[2] + sec_n[1] + 0.08, z_nac - 0.06),
               (0.68, 0.28, 1.72), hull_mat,
               detail=detail, bevel=0.036, col=su.CHARCOAL_SRGB)

    if detail < 2:
        return

    # ── ZONE COLLARS & STRAPS (detail 2+) ───────────────────────────────
    for tag, z_seam in (('bow', z_bow_s), ('stern', z_mid_s)):
        su.seam_collar(parts, 'ace.collar.' + tag, stations, z_seam, hull_mat,
                       over=0.06, thick=0.16, detail=detail,
                       col=su.DARK_IRON_SRGB)
        hw_s, hh_s, yo_s, _ch_s = sf.seam_ring(stations, z_seam, over=0.02)
        su.zone_strap(parts, 'ace.seam.' + tag, hull_mat,
                      (0.0, yo_s, z_seam),
                      width=hw_s * 1.88, height=hh_s * 1.86, detail=detail)

    # ── TUNED STARBOARD RAM-INTAKE POD + HOLLOW SCOOP (detail 2+) ───────
    px, _py, pz = sf.MISSION_POD
    yo_p = sf.section(stations, z_pod)[2]
    cx_p = _flank_pod_x(stations, z_pod, yo_p, px * 0.5, 1.0, _BURY)
    cy_p = yo_p - 0.02
    pod_loc = (cx_p, cy_p, z_pod)
    hw.mission_pod(parts, 'ace.intake', hull_mat, pod_loc, detail=detail)
    # Deep hollow intake mouth facing nose (-Z)
    in_profile = [
        (0.17, -0.06), (0.20, 0.18), (0.15, 0.18), (0.12, 0.02), (0.005, 0.0)
    ]
    hw._revolved_axis(parts, 'ace.intake.bell', kit.ROLE_HULL, hull_mat,
                      (cx_p, cy_p, z_pod - pz * 0.5 + 0.04),
                      in_profile, 14 if detail >= 3 else 10,
                      facing='nose', cap_start=True, cap_end=False,
                      col=su.DARK_IRON_SRGB)
    # High-pressure turbo/propellant conduit linking intake pod to stern drive
    kit.cyl(parts, 'ace.intake.pipe', kit.ROLE_TRIM,
            (cx_p - 0.06, cy_p + 0.04, (z_pod + z_nac) * 0.5),
            0.09, abs(z_nac - z_pod), hull_mat,
            rotation=sf.CYL_ALONG_Z, vertices=10)
    su.paint_col(parts[-1], su.STEEL_SRGB)

    # ── PORT HOT-ROD COUNTERBALANCE FAIRING (detail 2+) ─────────────────
    z_pf = l * 0.040
    yo_pf = sf.section(stations, z_pf)[2]
    fx_pf = sf.flank_x(stations, z_pf, yo_pf)
    su.bev_box(parts, 'ace.port.fairing', kit.ROLE_ARMOUR,
               (-(fx_pf + 0.06), yo_pf - 0.02, z_pf),
               (0.28, 0.34, 1.56), hull_mat,
               detail=detail, bevel=0.036, col=su.CHARCOAL_SRGB)

    # ── CLEAN BEVELED HULL STRAKES & ARMOR BANDS (detail 2+) ────────────
    z_m0 = z_bow_s + 0.16
    z_m1 = z_mid_s - 0.16
    z_mc = 0.5 * (z_m0 + z_m1)
    m_len = z_m1 - z_m0
    sec_m = sf.section(stations, z_mc)
    for side, tag in ((-1.0, 'p'), (1.0, 's')):
        # Sleek beveled side chine rail running along the pinched mid waist
        su.hull_armor(parts, 'ace.waist.rail.' + tag,
                      (side * (sec_m[0] - 0.02), sec_m[2] - 0.10, z_mc),
                      (0.14, 0.16, m_len * 0.90), hull_mat,
                      detail=detail, col=su.STEEL_SRGB, role=kit.ROLE_TRIM)
    # Dorsal mid racing cowling spine fairing (tapered feel behind cabin)
    su.bev_box(parts, 'ace.dorsal.ridge', kit.ROLE_ARMOUR,
               (0.0, sf.top_y(stations, z_mc, 0.0) + 0.04, z_mc - 0.10),
               (0.46, 0.18, m_len * 0.82), hull_mat,
               detail=detail, bevel=0.028, col=su.HULL_LIGHT_SRGB)
    # Ventral keel reinforcement beam
    su.bev_box(parts, 'ace.keel.beam', kit.ROLE_HULL,
               (0.0, sf.bottom_y(stations, z_mc, 0.0) - 0.02, z_mc),
               (0.42, 0.14, m_len * 0.88), hull_mat,
               detail=detail, bevel=0.022, col=su.DARK_IRON_SRGB)

    # ── SERVICE BAND + NAV LAMPS (detail 2+) ────────────────────────────
    yo_band = sf.section(stations, z_band)[2]
    y_band = sf.top_y(stations, z_band, 0.0)
    fx_band = sf.flank_x(stations, z_band, yo_band)
    su.strap_clamp(parts, 'ace.band.strap', hull_mat,
                   (0.0, y_band + 0.04, z_band),
                   span=max(fx_band * 2.0 - 0.04, 0.44), axis='x',
                   detail=detail)
    su.field_weld(parts, 'ace.band.weld', hull_mat,
                  (fx_band - 0.03, yo_band + 0.04, z_band),
                  length=0.52, axis='z', detail=detail)
    su.patch_plate(parts, 'ace.band.patch.0', hull_mat,
                   (-fx_band + 0.02, yo_band - 0.02, z_band - 0.14),
                   facing='port', detail=detail)

    z_lamp0 = z_band - sf.LAMP_SPACING * 0.5
    z_lamp1 = z_band + sf.LAMP_SPACING * 0.5
    lamp_zs = (z_lamp0, z_lamp1) if detail >= 3 else (z_lamp0,)
    for i, z_lp in enumerate(lamp_zs):
        y_lp = sf.top_y(stations, z_lp, 0.14) + 0.01
        hw.nav_lamp(parts, glow, 'ace.lamp.%d' % i, hull_mat, glow_mat,
                    (-0.14, y_lp, z_lp), facing='up', detail=detail)

    # ── WARM CABIN INTERIOR GLOW + FLANK PORTS (detail 2+) ──────────────
    n_brow = 2 if detail >= 3 else 1
    brows = kit.window_row(glow, 'ace.port.brow',
                           (0.0, cy_cabin + 0.07,
                            z_cabin - sz_c * 0.5 - 0.015),
                           glow_mat, n_brow, sf.PORT_SPACING,
                           (0.16, 0.075, 0.07))
    for obj in brows:
        _glow_tag(obj)

    _human_ports(parts, hull_mat, cabin_loc, 2, detail)

    if detail < 3:
        return

    # ── DETAIL 3: HOT-ROD TUNING HARDWARE & FIELD JOINTS ────────────────
    # Warm amber telemetry indicator on the starboard racing blister
    blister_port = kit.box(glow, 'ace.port.blister', kit.ROLE_RECESS,
                           (cx_b + bx * 0.5 + 0.005, cy_b + 0.04,
                            z_blister - bz * 0.20),
                           sf.FLANK_PORT, glow_mat)
    _glow_tag(blister_port)

    # Cabin chin splitter / sensor housing
    su.bev_box(parts, 'ace.nose.chin', kit.ROLE_TRIM,
               (0.0, sf.bottom_y(stations, z_cabin, 0.0) - 0.01,
                z_cabin - 0.18),
               (0.62, 0.14, 0.86), hull_mat,
               detail=detail, bevel=0.022, col=su.DARK_IRON_SRGB)

    # Upper stern heat-exchanger louvers over the tuned drive spine
    for i, dz in enumerate((-0.44, 0.0, 0.44)):
        su.bev_box(parts, 'ace.stern.louver.%d' % i, kit.ROLE_TRIM,
                   (0.0, sec_n[2] + sec_n[1] + 0.21, z_nac - 0.06 + dz),
                   (0.50, 0.09, 0.20), hull_mat,
                   detail=2, bevel=0.016, col=su.STEEL_SRGB)

    # Blister, cabin, and intake lash-up welds & straps
    su.field_weld(parts, 'ace.blister.weld', hull_mat,
                  (cx_b - bx * 0.25, y_b_deck - 0.01, z_blister),
                  length=0.52, axis='z', detail=detail)
    su.strap_clamp(parts, 'ace.blister.strap', hull_mat,
                   (cx_b * 0.48, y_b_deck + 0.02, z_blister),
                   span=max(cx_b * 0.78, 0.40), axis='x', detail=detail)
    su.strap_clamp(parts, 'ace.cabin.strap', hull_mat,
                   (0.0, y_cabin_deck + 0.02, z_cabin + sz_c * 0.30),
                   span=max(sf.flat_half(stations, z_cabin) * 1.60, 0.46),
                   axis='x', detail=detail)
    su.strap_clamp(parts, 'ace.intake.strap', hull_mat,
                   (cx_p * 0.48, cy_p + 0.08, z_pod),
                   span=max(cx_p * 0.78, 0.40), axis='x', detail=detail)

    # Secondhand primer repair patches on port flank and stern shoulder
    for tag, side, zz, y_off, facing in (
        ('mid.p', -1.0, l * -0.080, 0.05, 'port'),
        ('stern.p', -1.0, l * 0.280, 0.04, 'port'),
    ):
        y_pt = sf.section(stations, zz)[2] + y_off
        fx_pt = sf.flank_x(stations, zz, y_pt)
        if fx_pt > 0.14:
            su.patch_plate(parts, 'ace.patch.' + tag, hull_mat,
                           (side * (fx_pt - 0.03), y_pt, zz),
                           facing=facing, detail=detail)
