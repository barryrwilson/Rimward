"""Independent Cutter — SALVAGE TUG / SMUGGLER ESCORT (Pass C).

Bible §5.1: "Escort, smuggler, or salvage tug with clamps and modular
mission pods."

Pass C overhaul:
- Enriched salvage-tug bow: stepped commercial bridge plinth + beveled
  ``civilian_cabin`` with recessed smoked-glass visor, fleet ``docking_collar``
  with radial clamp dogs, hydraulic ``clamp_pair`` salvage jaws, and twin
  beveled bow push-bumper knees
- Mid outline-breaker: standardized 3.10u ISO ``crate_rack`` (HUMAN 0.85
  crates) framed by twin beveled overhead salvage hoist gantry hoops,
  starboard slate-blue ``owner_module``, and asymmetric ``mission_pod`` pods
- Stern: elevated beveled ``tug_core`` deckhouse with twin exhaust stacks,
  stern drive shoulder shrouds, and 4 true hollow glowing thruster bells
- Clean beveled commercial hull armor courses and chine rub-rails replacing
  flat un-beveled plate grids
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
import ship_kit as kit
from . import surface as sf
from . import surplus as su
from . import hardware as hw


# Absolute repeated-module sizes. Never multiplied by ship l, b or h.
_RACK_LEN = 3.10
_BURY = 0.10


def _cutter_stations(l, b, h):
    """Blocky civilian salvage-tug chassis. Half-extents are absolute."""
    _ = (b, h)
    return [
        sf.fair(l * -0.495, 0.92, 0.56, 0.0),
        sf.fair(l * -0.390, 1.06, 0.62, 0.0),
        sf.fair(l * -0.245, 1.16, 0.66, 0.0),
        sf.fair(l * -0.060, 1.18, 0.68, 0.0),
        sf.fair(l *  0.080, 1.16, 0.66, 0.0),
        sf.fair(l *  0.210, 1.10, 0.62, 0.0),
        sf.fair(l *  0.360, 0.98, 0.56, 0.0),
        sf.fair(l *  0.470, 0.86, 0.50, 0.0),
    ]


def _glow_tag(obj):
    if obj:
        obj['skin_role'] = 'glow'
    return obj


def _rack_count(length):
    return max(1, int(round(float(length) / sf.CRATE_PITCH)))


def _rack_crate_zs(length, count, lz):
    crate = sf.CARGO_CRATE[0]
    end_t = 0.14
    usable = max(float(length) - end_t * 1.2, crate)
    n = max(1, int(count))
    if n == 1:
        return [lz]
    span = min(usable - crate, (n - 1) * sf.CRATE_PITCH)
    span = max(span, 0.0)
    z0 = lz - span * 0.5
    return [z0 + span * i / float(n - 1) for i in range(n)]


def build_cutter(parts, glow, l, b, h, hull_mat, glow_mat, detail):
    """Build the Independent salvage tug (cutter class)."""
    H = kit.ROLE_HULL
    stations = _cutter_stations(l, b, h)

    z_loft0 = l * -0.495
    z_bow_s = l * -0.245
    z_mid_s = l * 0.210
    z_stern = l * 0.470

    # ── Primary civilian loft (always) ───────────────────────────────────
    loft = kit.hull_loft(parts, 'cutter.hull', H, stations, hull_mat)
    su.paint_col(loft, su.HULL_GRAY_SRGB)

    # ── DRIVE FACE — transom, 4 true hollow glowing nozzles (always) ─────
    sec_t = sf.section(stations, z_stern)
    hw.drive_face(parts, glow, 'cutter.drive', hull_mat, glow_mat,
                  (0.0, sec_t[2], z_stern),
                  min(sec_t[0] + 0.02, 0.86), min(sec_t[1] + 0.04, 0.52),
                  nozzles=4, depth=0.56, detail=detail)

    if detail < 1:
        return

    # ── BOW BRIDGE PLINTH + CIVILIAN CABIN (detail 1+) ───────────────────
    z_cab = z_loft0 + sf.CIVILIAN_CABIN[2] * 0.5 + 0.36
    if z_cab < z_bow_s:
        ty_cab = sf.top_y(stations, z_cab)
        # Stepped commercial wheelhouse plinth raising the tug bridge profile
        pl_h = 0.36
        su.bev_box(parts, 'cutter.cabin.plinth', kit.ROLE_ARMOUR,
                   (0.0, ty_cab + pl_h * 0.5 - 0.12, z_cab + 0.12),
                   (1.52, pl_h, 1.92), hull_mat,
                   detail=detail, bevel=0.036, col=su.CHARCOAL_SRGB)
        y_cab = ty_cab + pl_h - 0.18 + sf.CIVILIAN_CABIN[1] * 0.5
        su.civilian_cabin(parts, 'cutter.cabin', hull_mat,
                          (0.0, y_cab, z_cab), detail=detail)
        if detail >= 2:
            # Subtle warm interior bridge lights inside the recessed windshield
            wins = kit.window_row(glow, 'cutter.cabin.glow',
                                  (0.0, y_cab + 0.08,
                                   z_cab - sf.CIVILIAN_CABIN[2] * 0.5 - 0.015),
                                  glow_mat, 2 if detail >= 3 else 1,
                                  sf.PORT_SPACING, (0.16, 0.075, 0.07))
            for w in wins:
                _glow_tag(w)

    # ── FLEET COLLAR + BOW PUSH-BUMPERS (detail 1+) ──────────────────────
    sec_b = sf.section(stations, z_loft0)
    hw.docking_collar(parts, glow, 'cutter.collar', hull_mat, glow_mat,
                      (0.0, sec_b[2] + 0.04, z_loft0),
                      facing='nose', detail=detail)
    # Heavy tug bow push-bumper knees flanking the docking collar
    for side, tag in ((-1.0, 'p'), (1.0, 's')):
        su.bev_box(parts, 'cutter.bumper.' + tag, kit.ROLE_ARMOUR,
                   (side * 0.84, sec_b[2] - 0.02, z_loft0 + 0.22),
                   (0.32, 0.72, 0.78), hull_mat,
                   detail=detail, bevel=0.036, col=su.DARK_IRON_SRGB)

    # ── TUG CLAMP PAIR — hydraulic bow salvage jaws (detail 1+) ──────────
    z_cl = z_loft0 + 0.06
    y_cl = sf.bottom_y(stations, z_cl) + 0.16
    hw.clamp_pair(parts, 'cutter.clamp', hull_mat,
                  (0.0, y_cl, z_cl),
                  span=sf.CARGO_CRATE[0] + 0.10, detail=detail)

    # ── CRATE RACK — §G2 outline-breaker + SALVAGE HOIST ARCH (1+) ───────
    z_rk = (z_bow_s + z_mid_s) * 0.5
    pad_t = max(sf.RACK_PAD_T, 0.10)
    ty_rk = sf.top_y(stations, z_rk)
    y_rk = ty_rk - _BURY + pad_t * 0.5
    rack_n = _rack_count(_RACK_LEN)
    su.crate_rack(parts, 'cutter.rack', hull_mat,
                  (0.0, y_rk, z_rk),
                  length=_RACK_LEN, count=rack_n, detail=detail)

    # Twin overhead commercial hoist gantry arches spanning the crate rack
    for i, dz in enumerate((-0.95, 0.95)):
        su.gantry_arch(parts, 'cutter.hoist.%d' % i, hull_mat,
                       (0.0, ty_rk - 0.12, z_rk + dz),
                       width=1.72, height=1.36, depth=0.22,
                       leg_t=0.18, beam_h=0.20, detail=detail,
                       col=su.STEEL_SRGB)
    # Longitudinal hoist trolley beam tying the two arches together
    su.bev_box(parts, 'cutter.hoist.rail', kit.ROLE_TRIM,
               (0.0, ty_rk + 1.18, z_rk),
               (0.24, 0.18, 2.20), hull_mat,
               detail=detail, bevel=0.022, col=su.DARK_IRON_SRGB)

    # ── ELEVATED STERN TUG CORE DECKHOUSE (detail 1+) ────────────────────
    z_tg = z_mid_s + _BURY + sf.TUG_CORE[2] * 0.5 + 0.25
    ty_tg = sf.top_y(stations, z_tg)
    # Raised machinery plinth + tug_core
    su.bev_box(parts, 'cutter.tug.plinth', kit.ROLE_ARMOUR,
               (0.0, ty_tg - 0.08, z_tg),
               (1.56, 0.34, 1.88), hull_mat,
               detail=detail, bevel=0.032, col=su.CHARCOAL_SRGB)
    hw.tug_core(parts, 'cutter.tug', hull_mat,
                (0.0, ty_tg + sf.TUG_CORE[1] * 0.5 - 0.06, z_tg),
                detail=detail)

    # ── PORT MISSION POD — mid band (detail 1+) ──────────────────────────
    z_pod0 = l * -0.105
    px = sf.MISSION_POD[0]
    if z_bow_s < z_pod0 < z_mid_s:
        y_p0 = sf.section(stations, z_pod0)[2] + 0.02
        fx_p0 = sf.flank_x(stations, z_pod0, y_p0)
        if fx_p0 > 0.16:
            hw.mission_pod(parts, 'cutter.pod.port', hull_mat,
                           (-(fx_p0 + px * 0.5 - 0.16), y_p0, z_pod0),
                           detail=detail)

    if detail < 2:
        return

    # ── ZONE COLLARS & STRAPS (detail 2+) ────────────────────────────────
    for tag, zz in (('bow', z_bow_s), ('mid', z_mid_s)):
        su.seam_collar(parts, 'cutter.collar.' + tag, stations, zz, hull_mat,
                       over=0.06, thick=0.24, detail=detail,
                       col=su.DARK_IRON_SRGB)
        hw2, hh2, yo, _ch = sf.seam_ring(stations, zz, over=0.02)
        su.zone_strap(parts, 'cutter.seam.' + tag, hull_mat,
                      (0.0, yo, zz), width=hw2 * 1.88, height=hh2 * 1.86,
                      detail=detail)

    # ── OWNER MODULE — one slate-blue accent, starboard mid (detail 2+) ──
    z_ow = l * 0.020
    if z_bow_s < z_ow < z_mid_s:
        ox, oy, _oz = sf.OWNER_MODULE
        y_ow = sf.section(stations, z_ow)[2] + 0.06
        fx_ow = sf.flank_x(stations, z_ow, y_ow)
        if fx_ow > 0.20:
            x_ow = fx_ow + ox * 0.5 - 0.22
            su.owner_module(parts, 'cutter.owner', hull_mat,
                            (x_ow, y_ow, z_ow), detail=detail)
            su.strap_clamp(parts, 'cutter.owner.strap', hull_mat,
                           (x_ow - ox * 0.35, y_ow + oy * 0.28, z_ow),
                           span=ox * 0.62, axis='x', detail=detail)

    # ── EXTRA STARBOARD POD — functional asymmetry (detail 2+) ───────────
    z_pod1 = l * 0.125
    if z_bow_s < z_pod1 < z_mid_s:
        y_p1 = sf.section(stations, z_pod1)[2] + 0.02
        fx_p1 = sf.flank_x(stations, z_pod1, y_p1)
        if fx_p1 > 0.16:
            hw.mission_pod(parts, 'cutter.pod.stbd', hull_mat,
                           (fx_p1 + px * 0.5 - 0.16, y_p1, z_pod1),
                           detail=detail)

    # ── CARGO NET — seated on forward crate top ──────────────────────────
    crate = sf.CARGO_CRATE[0]
    n_cr = rack_n if detail >= 3 else max(1, rack_n // 2)
    crate_zs = _rack_crate_zs(_RACK_LEN, n_cr, z_rk)
    crate_y = y_rk + pad_t * 0.5 + crate * 0.5 - 0.06
    su.cargo_net(parts, 'cutter.net', hull_mat,
                 (0.0, crate_y + crate * 0.5, crate_zs[0]),
                 face=(crate, crate), facing='up', detail=detail)

    # ── SERVICE BAND — nav lamps along starboard rack rail (LAMP_SPACING) ─
    lamp_n = 3 if detail >= 3 else 2
    lamp_span = sf.LAMP_SPACING * (lamp_n - 1)
    rail_t = max(sf.RAIL_SECTION, 0.085)
    rail_h = max(sf.RACK_RAIL_H, 0.18)
    rail_x = crate * 0.50 - rail_t * 0.32
    rail_y = y_rk + pad_t * 0.5 + rail_h * 0.35
    y_lp = rail_y + rail_h * 0.5 + 0.01
    for i in range(lamp_n):
        lz = z_rk - lamp_span * 0.5 + i * sf.LAMP_SPACING
        if lz <= z_bow_s or lz >= z_mid_s:
            continue
        hw.nav_lamp(parts, glow, 'cutter.lamp.%d' % i,
                    hull_mat, glow_mat, (rail_x + 0.06, y_lp, lz),
                    facing='up', detail=detail)

    # ── BEVELED HULL ARMOR BELTS, RUB-RAILS & STERN SHROUDS (detail 2+) ──
    z_p0 = z_bow_s + 0.18
    z_p1 = z_mid_s - 0.18
    z_pmid = 0.5 * (z_p0 + z_p1)
    mid_len = z_p1 - z_p0
    sec_m = sf.section(stations, z_pmid)
    for side, tag in ((-1.0, 'p'), (1.0, 's')):
        # Lower & upper beveled rub-strake chine bumpers
        su.hull_armor(parts, 'cutter.chine.lo.' + tag,
                      (side * (sec_m[0] - 0.04), sec_m[2] - 0.32, z_pmid),
                      (0.20, 0.24, mid_len * 0.92), hull_mat,
                      detail=detail, col=su.DARK_IRON_SRGB, role=kit.ROLE_TRIM)
        su.hull_armor(parts, 'cutter.chine.hi.' + tag,
                      (side * (sec_m[0] - 0.04), sec_m[2] + 0.30, z_pmid),
                      (0.18, 0.20, mid_len * 0.90), hull_mat,
                      detail=detail, col=su.STEEL_SRGB, role=kit.ROLE_TRIM)
    # Ventral keel twin cargo-tug skids
    by_m = sf.bottom_y(stations, z_pmid, 0.0)
    for side, tag in ((-1.0, 'p'), (1.0, 's')):
        su.bev_box(parts, 'cutter.keel.skid.' + tag, kit.ROLE_HULL,
                   (side * 0.48, by_m - 0.04, z_pmid),
                   (0.24, 0.22, mid_len * 0.88), hull_mat,
                   detail=detail, bevel=0.030, col=su.DARK_IRON_SRGB)

    # Stern armored shoulder cowlings flanking the drive house
    z_st = (z_mid_s + z_stern) * 0.5 + 0.15
    sec_s = sf.section(stations, z_st)
    for side, tag in ((-1.0, 'p'), (1.0, 's')):
        su.hull_armor(parts, 'cutter.stern.cowl.' + tag,
                      (side * (sec_s[0] - 0.02), sec_s[2], z_st),
                      (0.26, 0.72, 2.05), hull_mat,
                      detail=detail, col=su.CHARCOAL_SRGB)

    # Mismatched commercial repair patch plates & field welds
    patches = (
        ('fwd', 1.0, l * -0.150, (0.48, 0.10, 0.64)),
        ('aft', -1.0, l * 0.060, (0.54, 0.10, 0.72)),
        ('low', -1.0, l * -0.040, (0.42, 0.10, 0.52)),
    )
    if detail < 3:
        patches = patches[:2]
    for tag, side, zz, psz in patches:
        if zz <= z_bow_s or zz >= z_mid_s:
            continue
        y_pt = 0.08 if tag != 'low' else -0.16
        fx = sf.flank_x(stations, zz, y_pt)
        if fx <= 0.16:
            continue
        facing = 'starboard' if side > 0.0 else 'port'
        x_pt = side * (fx - psz[1] * 0.5 + 0.03)
        su.patch_plate(parts, 'cutter.patch.' + tag, hull_mat,
                       (x_pt, y_pt, zz), size=psz, facing=facing,
                       detail=detail)

    if detail < 3:
        return

    # ── DETAIL 3: TUG EXHAUST STACKS, PANEL SEAMS & WELDS ────────────────
    for side, tag in ((-1.0, 'p'), (1.0, 's')):
        ex = kit.cyl(parts, 'cutter.tug.stack.' + tag, kit.ROLE_TRIM,
                     (side * 0.44, ty_tg + sf.TUG_CORE[1] + 0.02, z_tg + 0.42),
                     0.11, 0.34, hull_mat, rotation=sf.CYL_ALONG_Y,
                     vertices=12)
        su.paint_col(ex, su.DARK_IRON_SRGB)

    # Segmented secondhand flank armor panels between the chine rails
    for i, zz in enumerate((z_p0 + 0.75, z_pmid, z_p1 - 0.75)):
        fx_i = sf.flank_x(stations, zz, 0.0)
        su.hull_armor(parts, 'cutter.panel.p.%d' % i,
                      (-(fx_i - 0.02), 0.0, zz),
                      (0.14, 0.42, 1.15), hull_mat, detail=detail,
                      col=su.CHARCOAL_SRGB if i % 2 == 0 else su.HULL_LIGHT_SRGB)

    for tag, wx in (('rack.p', -0.40), ('rack.s', 0.40)):
        su.field_weld(parts, 'cutter.weld.' + tag, hull_mat,
                      (wx, y_rk + 0.02, z_rk),
                      length=_RACK_LEN * 0.60, axis='z', detail=detail)
