"""Independent Light — PERSONAL SHUTTLE (Pass C).

Bible §5.1 Light: "Personal shuttle or prospecting boat with one obvious
owner-driven modification."

Pass C overhaul:
- Crisp multi-segment beveled commercial hull armor, chine strakes, and zone
  collars replacing noisy flat micro-tile wallpaper
- Recessed smoked-glass forward cabin windshield with armored brow hood and
  subtle warm-amber interior instrument glow
- Prominent slate-blue starboard ``owner_module`` (the owner mark) bolted with
  beveled steel clamp straps & weld beads
- Practical port auxiliary propellant tank & recessed utility hatch
- Dorsal standardized ISO ``crate_rack`` (length 1.80, HUMAN 0.85 crates)
- Stern ``tug_core`` + 2-nozzle true hollow glowing ``drive_face`` bells
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
import ship_kit as kit
from . import surface as sf
from . import surplus as su
from . import hardware as hw


# Absolute seating. Never multiplied by ship l, b or h.
_BURY = 0.16
_PAD_SINK = 0.05


def _light_stations(l, b, h):
    """Blocky civilian shuttle loft. Half-extents are absolute."""
    _ = (b, h)
    return [
        sf.fair(l * -0.355, 0.40, 0.34, 0.03),
        sf.fair(l * -0.265, 0.48, 0.38, 0.02),
        sf.fair(l * -0.175, 0.54, 0.42, 0.01),
        sf.fair(l * -0.174, 0.58, 0.44, 0.00),
        sf.fair(l *  0.020, 0.60, 0.45, 0.00),
        sf.fair(l *  0.219, 0.56, 0.43, 0.00),
        sf.fair(l *  0.220, 0.52, 0.41, 0.01),
        sf.fair(l *  0.350, 0.56, 0.43, 0.01),
        sf.fair(l *  0.470, 0.52, 0.40, 0.01),
    ]


def _glow_tag(obj):
    if obj:
        obj['skin_role'] = 'glow'
    return obj


def _cabin_flank_ports(parts, name, mat, loc, sx, detail):
    """Framed recessed HUMAN flank ports on the cabin box."""
    if detail < 2:
        return
    n = 2 if detail >= 3 else 1
    pitch = sf.PORT_SPACING
    z0 = loc[2] - pitch * (n - 1) * 0.5 + 0.12
    port = sf.FLANK_PORT
    y = loc[1] + 0.05
    for side, tag in ((-1.0, 'p'), (1.0, 's')):
        x = loc[0] + side * (sx * 0.5 + 0.005)
        for i in range(n):
            pz = z0 + pitch * i
            if detail >= 3:
                su.bev_box(parts, '%s.port.fr.%s.%d' % (name, tag, i),
                           kit.ROLE_HULL,
                           (loc[0] + side * (sx * 0.5 - 0.01), y, pz),
                           (port[0] + 0.04, port[1] + 0.06, port[2] + 0.06),
                           mat, detail=2, bevel=0.012, col=su.DARK_IRON_SRGB)
            p = kit.box(parts, '%s.port.%s.%d' % (name, tag, i),
                        kit.ROLE_RECESS, (x, y, pz), port, mat)
            su.paint_col(p, su.GLASS_SRGB)


def build_light(parts, glow, l, b, h, hull_mat, glow_mat, detail):
    """Build the Independent personal shuttle (light class)."""
    H = kit.ROLE_HULL
    stations = _light_stations(l, b, h)

    z_loft0 = l * -0.355
    z_bow_s = l * -0.175
    z_mid_s = l * 0.220
    z_stern = l * 0.470

    cab_sx, cab_sy, cab_sz = sf.CIVILIAN_CABIN
    om_sx = sf.OWNER_MODULE[0]
    crate = sf.CARGO_CRATE[0]

    z_cab = z_loft0 + 0.62
    z_mid = l * 0.020
    z_tug = z_stern - sf.TUG_CORE[2] * 0.5 - 0.12

    # ── Primary shuttle loft (always) ────────────────────────────────────
    loft = kit.hull_loft(parts, 'light.hull', H, stations, hull_mat)
    su.paint_col(loft, su.HULL_GRAY_SRGB)

    # ── DRIVE FACE — transom, 2 true hollow glowing nozzles (always) ─────
    sec_t = sf.section(stations, z_stern)
    hw.drive_face(parts, glow, 'light.drive', hull_mat, glow_mat,
                  (0.0, sec_t[2], z_stern),
                  min(sec_t[0] + 0.06, 0.56), min(sec_t[1] + 0.04, 0.42),
                  nozzles=2, depth=0.50, detail=detail)

    if detail < 1:
        return

    # ── CIVILIAN CABIN — bow pod with recessed glazing (detail 1+) ───────
    sec_c = sf.section(stations, z_cab)
    y_cab = sec_c[2] + 0.06
    su.civilian_cabin(parts, 'light.cabin', hull_mat,
                      (0.0, y_cab, z_cab), detail=detail)

    # ── OWNER-MODULE — starboard mid, the one owner mark (detail 1+) ─────
    y_om = sf.section(stations, z_mid)[2]
    fx_om = sf.flank_x(stations, z_mid, y_om)
    x_om = fx_om + om_sx * 0.5 - _BURY
    su.owner_module(parts, 'light.owner', hull_mat,
                    (x_om, y_om, z_mid), detail=detail)

    # ── CRATE RACK — dorsal mid, length 1.80 / crate 0.85 (detail 1+) ────
    ty_rk = sf.top_y(stations, z_mid, 0.0)
    y_pad = ty_rk - _PAD_SINK
    su.crate_rack(parts, 'light.rack', hull_mat,
                  (0.0, y_pad, z_mid),
                  length=sf.CRATE_RACK_LEN, detail=detail)

    # ── TUG CORE — stern engineering block (detail 1+) ───────────────────
    sec_g = sf.section(stations, z_tug)
    hw.tug_core(parts, 'light.tug', hull_mat,
                (0.0, sec_g[2] + 0.06, z_tug), detail=detail)

    # ── PORT AUXILIARY FUEL TANK — practical shuttle balance (detail 1+) ─
    z_tk = l * 0.060
    y_tk = sf.section(stations, z_tk)[2] - 0.04
    fx_tk = sf.flank_x(stations, z_tk, y_tk)
    if fx_tk > 0.20:
        tk_r = 0.22
        tk_len = 1.45
        tk_x = -(fx_tk + tk_r * 0.55 - 0.08)
        tk = kit.cyl(parts, 'light.port.tank', kit.ROLE_ARMOUR,
                     (tk_x, y_tk, z_tk), tk_r, tk_len, hull_mat,
                     rotation=sf.CYL_ALONG_Z,
                     vertices=14 if detail >= 3 else 10)
        su.paint_col(tk, su.CHARCOAL_SRGB)
        # Mounting saddle tying tank cleanly into port flank
        su.bev_box(parts, 'light.port.tank.saddle', H,
                   (-(fx_tk - 0.02), y_tk, z_tk),
                   (0.28, 0.24, tk_len * 0.72), hull_mat,
                   detail=detail, bevel=0.020, col=su.DARK_IRON_SRGB)

    if detail < 2:
        return

    # ── ZONE STRAPS & SEAM COLLARS (detail 2+) ───────────────────────────
    for tag, zz in (('bow', z_bow_s), ('stern', z_mid_s)):
        su.seam_collar(parts, 'light.collar.' + tag, stations, zz, hull_mat,
                       over=0.06, thick=0.18, detail=detail,
                       col=su.DARK_IRON_SRGB)
        hw2, hh2, yo, _ch = sf.seam_ring(stations, zz, over=0.02)
        su.zone_strap(parts, 'light.seam.' + tag, hull_mat,
                      (0.0, yo, zz), width=hw2 * 1.88, height=hh2 * 1.86,
                      detail=detail)

    # ── CABIN CONSOLE GLOW + NAV LAMP (detail 2+) ────────────────────────
    # Subtle warm interior cockpit light slits inside the recessed brow
    n_port = 2 if detail >= 3 else 1
    port_z = z_cab - cab_sz * 0.5 - 0.015
    wins = kit.window_row(glow, 'light.cabin.glow',
                          (0.0, y_cab + 0.07, port_z),
                          glow_mat, n_port, sf.PORT_SPACING,
                          (0.16, 0.075, 0.07))
    for w in wins:
        _glow_tag(w)

    lamp_z = z_cab + 0.16
    if lamp_z < z_bow_s:
        y_lp = y_cab + cab_sy * 0.5 + 0.02
        hw.nav_lamp(parts, glow, 'light.cabin', hull_mat, glow_mat,
                    (0.0, y_lp, lamp_z), facing='up', detail=detail)

    # ── BEVELED HULL ARMOR PLATES & CHINE RUB-RAILS (detail 2+) ──────────
    z_p0 = z_bow_s + 0.14
    z_p1 = z_mid_s - 0.14
    z_pmid = 0.5 * (z_p0 + z_p1)
    mid_run = z_p1 - z_p0
    sec_m = sf.section(stations, z_pmid)
    fx_m = sf.flank_x(stations, z_pmid, sec_m[2])
    by_m = sf.bottom_y(stations, z_pmid, 0.0)
    # Ventral keel skid rails (landing/docking protection)
    for side, tag in ((-1.0, 'p'), (1.0, 's')):
        su.bev_box(parts, 'light.skid.' + tag, kit.ROLE_TRIM,
                   (side * 0.28, by_m - 0.02, z_pmid),
                   (0.14, 0.14, mid_run * 0.88), hull_mat,
                   detail=detail, bevel=0.022, col=su.DARK_IRON_SRGB)
        # Beveled chine rub-strake along lower mid flank
        su.hull_armor(parts, 'light.chine.' + tag,
                      (side * (fx_m - 0.04), sec_m[2] - 0.18, z_pmid),
                      (0.16, 0.20, mid_run * 0.86), hull_mat,
                      detail=detail, col=su.STEEL_SRGB, role=kit.ROLE_TRIM)
    # Beveled upper mid secondhand flank plates
    for i, zz in enumerate((z_pmid - 0.65, z_pmid + 0.55)):
        fx_i = sf.flank_x(stations, zz, sec_m[2] + 0.08)
        su.hull_armor(parts, 'light.mid.plate.p.%d' % i,
                      (-(fx_i - 0.03), sec_m[2] + 0.08, zz),
                      (0.14, 0.34, 1.05), hull_mat, detail=detail,
                      col=su.CHARCOAL_SRGB if i == 0 else su.HULL_LIGHT_SRGB)

    # Stern shoulder cowlings framing the tug core & drive face
    z_st = (z_mid_s + z_stern) * 0.5
    sec_s = sf.section(stations, z_st)
    for side, tag in ((-1.0, 'p'), (1.0, 's')):
        su.hull_armor(parts, 'light.stern.shroud.' + tag,
                      (side * (sec_s[0] - 0.02), sec_s[2] + 0.02, z_st),
                      (0.18, 0.48, 1.38), hull_mat, detail=detail,
                      col=su.CHARCOAL_SRGB)

    # ── OWNER JOINT — strap + weld into the starboard flank ──────────────
    su.field_weld(parts, 'light.owner', hull_mat,
                  (fx_om - 0.03, y_om, z_mid),
                  length=1.10, axis='z', detail=detail)
    su.strap_clamp(parts, 'light.owner', hull_mat,
                   ((fx_om + x_om) * 0.5, y_om + 0.22, z_mid),
                   span=max(x_om - fx_om + 0.20, 0.44),
                   axis='x', detail=detail)

    # ── PORT PATCH & CABIN WELD ──────────────────────────────────────────
    z_pt = l * -0.060
    if z_bow_s < z_pt < z_mid_s:
        fx_pt = sf.flank_x(stations, z_pt, 0.08)
        if fx_pt > 0.14:
            su.patch_plate(parts, 'light.port', hull_mat,
                           (-fx_pt + 0.02, 0.08, z_pt),
                           facing='port', detail=detail)

    z_cw = z_cab + 0.42
    if z_cw < z_bow_s:
        ty_cw = sf.top_y(stations, z_cw, 0.0)
        su.field_weld(parts, 'light.cabin', hull_mat,
                      (0.0, ty_cw - 0.02, z_cw),
                      length=0.52, axis='x', detail=detail)

    _cabin_flank_ports(parts, 'light.cabin', hull_mat,
                       (0.0, y_cab, z_cab), cab_sx, detail)

    if detail < 3:
        return

    # ── CARGO NET & RACK ROLL-BAR (detail 3) ─────────────────────────────
    crate_top = y_pad + sf.RACK_PAD_T * 0.5 + crate - 0.06
    su.cargo_net(parts, 'light.rack', hull_mat,
                 (0.0, crate_top - 0.02, z_mid),
                 face=(crate, sf.CRATE_RACK_LEN - 0.24),
                 facing='up', detail=detail)

    # Port auxiliary tank retaining straps
    if fx_tk > 0.20:
        for i, dz in enumerate((-0.42, 0.42)):
            band = kit.cyl(parts, 'light.port.tank.band.%d' % i,
                           kit.ROLE_TRIM,
                           (-(fx_tk + 0.22 * 0.55 - 0.08), y_tk, z_tk + dz),
                           0.245, 0.10, hull_mat, rotation=sf.CYL_ALONG_Z,
                           vertices=14)
            su.paint_col(band, su.STEEL_SRGB)

    # Cabin chin bumper & sensor stub mast
    su.bev_box(parts, 'light.cabin.chin', kit.ROLE_TRIM,
               (0.0, y_cab - cab_sy * 0.5 - 0.02, z_cab - cab_sz * 0.30),
               (cab_sx * 0.72, 0.12, 0.44), hull_mat,
               detail=detail, bevel=0.020, col=su.DARK_IRON_SRGB)

    # Secondhand lash-up patches & welds
    su.patch_plate(parts, 'light.cabin.dk', hull_mat,
                   (0.18, y_cab + cab_sy * 0.5 - 0.02, z_cab + 0.10),
                   size=(0.36, 0.10, 0.44), facing='up', detail=detail)
    su.patch_plate(parts, 'light.tug.s', hull_mat,
                   (sf.TUG_CORE[0] * 0.5 - 0.01, sec_g[2] + 0.12, z_tug),
                   size=(0.40, 0.10, 0.52), facing='starboard',
                   detail=detail)
    su.field_weld(parts, 'light.rack.p', hull_mat,
                  (-0.36, y_pad + 0.02, z_mid),
                  length=sf.CRATE_RACK_LEN * 0.58, axis='z', detail=detail)
    su.field_weld(parts, 'light.rack.s', hull_mat,
                  (0.36, y_pad + 0.02, z_mid),
                  length=sf.CRATE_RACK_LEN * 0.58, axis='z', detail=detail)
    su.strap_clamp(parts, 'light.tug.deck', hull_mat,
                   (0.0, sf.top_y(stations, z_tug, 0.0) + 0.02, z_tug),
                   span=0.86, axis='x', detail=detail)
