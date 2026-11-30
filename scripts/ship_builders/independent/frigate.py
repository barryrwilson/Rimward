"""Independent FRIGATE — consortium / settlement defense ship (Pass C).

Bible §5.1: "Rare consortium or settlement defense ship assembled from
compatible surplus sections, with a clear shared command spine."

Pass C overhaul:
- Fixes the flat-plank silhouette (baseline ``ht/len=0.12`` -> target ``~0.23``)
  by deepening the shared command spine loft, varying multi-height stepped
  surplus sections, bolting 3 ventral keel machinery/ballast pods underneath
  the spine, and adding a raised forward Consortium Command Bridge tower
  with recessed smoked-glass wraparound glazing and comms mast
- Trims noisy 18x12 flat ``plate_grid`` wallpaper (baseline 64k verts!) and
  replaces it with crisp multi-segment beveled commercial armor strakes,
  secondhand cheek slabs, and structural seam collars
- Preserves all Independent frigate milestones:
  * §G2 8.40u standardized ISO ``crate_rack`` (HUMAN 0.85 crates) framed by
    overhead commercial hoist gantry arches
  * §G3 tall flat framed ``radiator_panel`` pair + 8-nozzle (4x2) true hollow
    glowing ``drive_face`` bells
  * §G5 open starboard hangar cradle with beveled nested utility shuttle
    intersecting the pad & overhead gantry hoist frame
  * Single slate-blue ``owner_module`` (ROLE_ACCENT)
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
import ship_kit as kit
from . import surface as sf
from . import surplus as su
from . import hardware as hw


_RACK_LEN = 8.40
_SEC_BURY = 0.34
_ROOT_BURY = 0.16


def _glow_tag(obj):
    if obj:
        obj['skin_role'] = 'glow'
    return obj


def _frigate_stations(l, _b, _h):
    """Deeper structural command spine loft. Half-extents are absolute."""
    return [
        sf.fair(l * -0.525, 0.82, 0.76, 0.00),
        sf.fair(l * -0.455, 1.04, 0.94, 0.02),
        sf.fair(l * -0.360, 1.18, 1.08, 0.02),
        sf.fair(l * -0.280, 1.24, 1.14, 0.00),
        sf.fair(l * -0.140, 1.30, 1.20, 0.00),
        sf.fair(l *  0.000, 1.32, 1.24, 0.00),
        sf.fair(l *  0.120, 1.28, 1.20, 0.00),
        sf.fair(l *  0.220, 1.22, 1.16, 0.02),
        sf.fair(l *  0.340, 1.26, 1.20, 0.04),
        sf.fair(l *  0.470, 1.34, 1.26, 0.06),
    ]


def _n(detail, full, half=None, low=None, mass=None):
    if half is None:
        half = max(1, int(full) // 2)
    if low is None:
        low = max(1, int(full) // 3)
    if mass is None:
        mass = max(1, int(full) // 4)
    if detail >= 3:
        return int(full)
    if detail == 2:
        return int(half)
    if detail == 1:
        return int(low)
    return int(mass)


def _on_spine(stations, z, sy, bury=_SEC_BURY):
    deck = sf.top_y(stations, z, 0.0)
    return deck + sy * 0.5 - bury


# Multi-height stepped surplus sections: (tag, z, sx, sy, sz, role, chamfer, col)
_SECTIONS = (
    ('bow',   -12.30, 4.70, 2.50, 3.70, kit.ROLE_HULL,   0.26, su.HULL_GRAY_SRGB),
    ('a',      -6.65, 6.20, 2.85, 3.70, kit.ROLE_ARMOUR, 0.22, su.CHARCOAL_SRGB),
    ('b',      -2.60, 6.00, 3.25, 3.95, kit.ROLE_HULL,   0.28, su.HULL_LIGHT_SRGB),
    ('c',       1.45, 5.80, 2.75, 3.60, kit.ROLE_ARMOUR, 0.20, su.CHARCOAL_SRGB),
    ('d',       5.05, 6.00, 2.90, 3.60, kit.ROLE_HULL,   0.24, su.HULL_GRAY_SRGB),
    ('stern',  11.60, 4.40, 3.10, 5.40, kit.ROLE_HULL,   0.30, su.CHARCOAL_SRGB),
)

# Ventral keel surplus machinery/ballast pods balancing the dorsal silhouette
_VENTRAL_PODS = (
    ('v_fwd',  -6.65, 3.30, 1.55, 3.60, su.CHARCOAL_SRGB),
    ('v_mid',  -0.60, 3.70, 1.75, 5.40, su.HULL_GRAY_SRGB),
    ('v_aft',  11.20, 3.10, 1.55, 4.50, su.CHARCOAL_SRGB),
)


def build_frigate(parts, glow, l, b, h, hull_mat, glow_mat, detail):
    """Build the Independent consortium defense ship (frigate class)."""
    H = kit.ROLE_HULL
    stations = _frigate_stations(l, b, h)

    z_loft0 = l * -0.525
    z_bow_s = l * -0.280
    z_mid_s = l * 0.220
    z_trans = l * 0.470
    z_drive = l * 0.470

    z_collar = z_loft0 + 0.04
    z_rack = -0.80
    z_hangar = 5.05
    z_rad = 11.80
    z_lamp = l * -0.025
    z_owner = -2.60

    # ── COMMAND SPINE LOFT (always) ──────────────────────────────────────
    spine = kit.hull_loft(parts, 'frigate.spineloft', H, stations, hull_mat)
    su.paint_col(spine, su.HULL_GRAY_SRGB)

    # ── 8-NOZZLE HOLLOW GLOWING DRIVE FACE (always) ──────────────────────
    d_w, d_h, d_yo, _ = sf.section(stations, z_trans)
    hw.drive_face(parts, glow, 'frigate.drive', hull_mat, glow_mat,
                  (0.0, d_yo, z_drive),
                  max(d_w + 0.52, 1.85), max(d_h + 0.14, 1.38),
                  nozzles=8, depth=0.84, detail=detail)
    # Heavy root block tying the expanded drive house into spine & stern sec
    su.bev_box(parts, 'frigate.drive.root', H,
               (0.0, d_yo + 0.18, z_trans - 0.72),
               (3.60, 2.80, 1.65), hull_mat, detail=detail,
               bevel=0.055, col=su.DARK_IRON_SRGB)

    if detail < 1:
        return

    # ── STEPPED SURPLUS SECTIONS (detail 1+): bolted onto the spine ──────
    seated = {}
    bev_sec = 0.055 if detail >= 2 else 0.0
    for tag, cz, sx, sy, sz, role, chamfer, col in _SECTIONS:
        cy = _on_spine(stations, cz, sy)
        loc = (0.0, cy, cz)
        seated[tag] = (loc, (sx, sy, sz), role)
        sec_obj = kit.chamfer_block(
            parts, 'frigate.sec.%s' % tag, role,
            loc, (sx, sy, sz), hull_mat, chamfer=chamfer, bevel=bev_sec)
        su.paint_col(sec_obj, col)
        # Spine bite: through-spar locking each surplus block onto the keel
        s_hw, _s_hh, s_yo, _ = sf.section(stations, cz)
        su.bev_box(parts, 'frigate.sec.%s.spar' % tag, H,
                   (0.0, (s_yo + cy) * 0.5, cz),
                   (s_hw * 2.0 + 0.28, abs(cy - s_yo) + 0.45, 0.72),
                   hull_mat, detail=min(detail, 2), bevel=0.030,
                   col=su.DARK_IRON_SRGB)

    # ── VENTRAL KEEL SURPLUS PODS (detail 1+): true vertical underside ───
    for vtag, vz, vsx, vsy, vsz, vcol in _VENTRAL_PODS:
        keel_y = sf.bottom_y(stations, vz, 0.0)
        vy = keel_y - vsy * 0.5 + 0.36
        v_obj = kit.chamfer_block(
            parts, 'frigate.ventral.' + vtag, kit.ROLE_ARMOUR,
            (0.0, vy, vz), (vsx, vsy, vsz), hull_mat,
            chamfer=0.22, bevel=bev_sec)
        su.paint_col(v_obj, vcol)

    # ── SECTION JOINT COLLARS & ZONE STRAPS (detail 1+) ──────────────────
    joint_z = []
    tags = [t for t, _, _, _, _, _, _, _ in _SECTIONS if t in seated]
    for i in range(len(tags) - 1):
        a = seated[tags[i]]
        bsec = seated[tags[i + 1]]
        za = a[0][2] + a[1][2] * 0.5
        zb = bsec[0][2] - bsec[1][2] * 0.5
        if zb - za > 0.70:
            joint_z.append((za - 0.04, a[1][0] + 0.14, a[1][1] + 0.14,
                            a[0][1]))
            joint_z.append((zb + 0.04, bsec[1][0] + 0.14, bsec[1][1] + 0.14,
                            bsec[0][1]))
            continue
        joint_z.append((0.5 * (za + zb),
                        max(a[1][0], bsec[1][0]) + 0.14,
                        max(a[1][1], bsec[1][1]) + 0.14,
                        0.5 * (a[0][1] + bsec[0][1])))
    for zs in (z_bow_s, z_mid_s):
        su.seam_collar(parts, 'frigate.spine.collar.%.0f' % abs(zs),
                       stations, zs, hull_mat, over=0.08, thick=0.36,
                       detail=detail, col=su.DARK_IRON_SRGB)
        hw2, hh2, yo2, _ = sf.seam_ring(stations, zs, over=0.10)
        joint_z.append((zs, hw2 * 2.0 + 0.24, hh2 * 2.0 + 0.90, yo2 + 0.35))
    for i, (jz, jw, jh, jy) in enumerate(joint_z):
        su.bev_box(parts, 'frigate.joint.%d' % i, H,
                   (0.0, jy, jz), (jw * 0.92, jh * 0.72, 0.44), hull_mat,
                   detail=min(detail, 2), bevel=0.032, col=su.DARK_IRON_SRGB)
        su.zone_strap(parts, 'frigate.strap.%d' % i, hull_mat,
                      (0.0, jy, jz), width=jw, height=jh, detail=detail)

    # ── RAISED CONSORTIUM COMMAND BRIDGE TOWER + BOW COLLAR (detail 1+) ──
    _command_tower(parts, glow, hull_mat, glow_mat, stations, seated, detail)

    hw.docking_collar(parts, glow, 'frigate.collar', hull_mat, glow_mat,
                      (0.0, sf.section(stations, z_collar)[2], z_collar),
                      facing='nose', detail=detail)

    # ── STERN TUG CORES & EXHAUST STACKS (detail 1+) ─────────────────────
    n_tug = 2 if detail >= 2 else 1
    stern = seated.get('stern')
    if stern is not None:
        s_loc, s_size, _ = stern
        deck_s = s_loc[1] + s_size[1] * 0.5
        tug_y = deck_s + sf.TUG_CORE[1] * 0.5 - 0.14
        for i in range(n_tug):
            tx = (-0.76 + i * 1.52) if n_tug == 2 else 0.0
            tz = s_loc[2] + 0.35
            hw.tug_core(parts, 'frigate.tug.%d' % i, hull_mat,
                        (tx, tug_y, tz), detail=detail)
        if detail >= 2:
            # Stepped stern engineering exhaust hood
            su.bev_box(parts, 'frigate.stern.hood', kit.ROLE_ARMOUR,
                       (0.0, deck_s + 0.46, s_loc[2] - 1.35),
                       (2.70, 1.05, 1.90), hull_mat, detail=detail,
                       bevel=0.048, col=su.STEEL_SRGB)

    # ── §G3 TALL FLAT FRAMED RADIATORS (detail 1+) ───────────────────────
    if stern is not None:
        s_loc, s_size, _ = stern
        rad_size = (0.24, 3.05, 4.20)
        rad_x = s_size[0] * 0.5 + rad_size[0] * 0.5 + 0.34
        for side, tag in ((1.0, 'stbd'), (-1.0, 'port')):
            # Heavy root mounting truss locking radiator into stern flank
            su.bev_box(parts, 'frigate.rad.root.' + tag, H,
                       (side * (s_size[0] * 0.5 + 0.14), s_loc[1] + 0.10,
                        z_rad),
                       (0.68, 0.52, 3.20), hull_mat, detail=detail,
                       bevel=0.032, col=su.STEEL_SRGB)
            hw.radiator_panel(parts, 'frigate.rad.%s' % tag, hull_mat,
                              (side * rad_x, s_loc[1] + 0.10, z_rad),
                              rad_size, detail=detail)

    # ── §G2 CRATE RACK (8.40u) + OVERHEAD HOIST GANTRY (detail 1+) ───────
    _crate_run(parts, hull_mat, stations, seated, z_rack, detail)

    # ── §G5 OPEN STARBOARD HANGAR CRADLE + SHUTTLE (detail 1+) ───────────
    _hangar(parts, hull_mat, stations, seated, z_hangar, detail)

    if detail < 2:
        return

    # ── ONE SLATE-BLUE OWNER MODULE (detail 2+): ROLE_ACCENT ─────────────
    if 'b' in seated:
        b_loc, b_size, _ = seated['b']
        om_sy = sf.OWNER_MODULE[1]
        oy = b_loc[1] + b_size[1] * 0.5 + om_sy * 0.5 - 0.14
        su.owner_module(parts, 'frigate.owner', hull_mat,
                        (1.25, oy, z_owner),
                        size=(1.05, 0.84, 2.20), detail=detail)
        su.strap_clamp(parts, 'frigate.owner.strap', hull_mat,
                       (1.25, oy - om_sy * 0.35, z_owner),
                       span=1.45, axis='x', detail=detail)

    # ── SURPLUS FLANK MISSION PODS & COMMERCIAL CABIN MODULES (2+) ───────
    for i, (tag, side, dz) in enumerate((
        ('a', -1.0, 0.0), ('a', 1.0, 0.0),
        ('b', 1.0, 0.70), ('c', -1.0, -0.20),
    )):
        if detail < 3 and i >= 2:
            break
        rec = seated.get(tag)
        if rec is None:
            continue
        loc, size, _ = rec
        px = size[0] * 0.5 + sf.MISSION_POD[0] * 0.5 - 0.14
        hw.mission_pod(parts, 'frigate.pod.%s.%d' % (tag, i), hull_mat,
                       (side * px, loc[1] + 0.12, loc[2] + dz), detail=detail)

    # Extra surplus civilian cabin deckhouses on sections a & c
    n_cab = _n(detail, 2, 1, 0, 0)
    for i, (tag, cx) in enumerate((('a', 1.25), ('c', 1.15))):
        if i >= n_cab or tag not in seated:
            continue
        loc, size, _ = seated[tag]
        cy = loc[1] + size[1] * 0.5 + sf.CIVILIAN_CABIN[1] * 0.5 - 0.12
        su.civilian_cabin(parts, 'frigate.sec.cabin.%d' % i, hull_mat,
                          (cx, cy, loc[2]), detail=detail)

    # ── CLEAN BEVELED SECTION ARMOR STRAKES (replacing 64k plate_grid!) ──
    for tag, rec in seated.items():
        skip_stbd = (tag == 'd')
        _section_armor(parts, tag, rec[0], rec[1], hull_mat, detail,
                       skip_stbd=skip_stbd)

    # ── ONE MID SERVICE BAND: lamps at 1.20, ports, weld rail (2+) ───────
    _service_band(parts, glow, hull_mat, glow_mat, stations, seated,
                  z_lamp, detail)

    if detail < 3:
        return

    # ── DETAIL 3: SECONDHAND PATCHES, CLAMPS & SPINE RIBS ────────────────
    if 'a' in seated:
        a_loc, a_size, _ = seated['a']
        su.patch_plate(parts, 'frigate.patch.a', hull_mat,
                       (a_size[0] * 0.5, a_loc[1] + 0.28, a_loc[2] - 0.60),
                       size=(0.72, 0.12, 0.96), facing='starboard',
                       detail=detail)
        su.field_weld(parts, 'frigate.weld.a', hull_mat,
                      (0.0, a_loc[1] + a_size[1] * 0.5 - 0.01, a_loc[2]),
                      length=2.40, axis='z', detail=detail)
    if 'c' in seated:
        c_loc, c_size, _ = seated['c']
        su.patch_plate(parts, 'frigate.patch.c', hull_mat,
                       (-c_size[0] * 0.5, c_loc[1] - 0.18, c_loc[2] + 0.40),
                       size=(0.76, 0.12, 1.04), facing='port', detail=detail)
        su.strap_clamp(parts, 'frigate.clamp.c', hull_mat,
                       (0.0, c_loc[1] + c_size[1] * 0.5 - 0.01, c_loc[2]),
                       span=2.20, axis='x', detail=detail)
    if 'stern' in seated:
        st_loc, st_size, _ = seated['stern']
        su.patch_plate(parts, 'frigate.patch.stern', hull_mat,
                       (st_size[0] * 0.5, st_loc[1] + 0.10, st_loc[2] + 0.60),
                       size=(0.68, 0.12, 0.92), facing='starboard',
                       detail=detail)


def _command_tower(parts, glow, hull_mat, glow_mat, stations, seated, detail):
    """Raised forward Consortium Command Superstructure + cabins + mast."""
    H = kit.ROLE_HULL
    bow = seated.get('bow')
    if bow is not None:
        b_loc, b_size, _ = bow
        deck_y = b_loc[1] + b_size[1] * 0.5
        z_t = b_loc[2] + 0.15
    else:
        z_t = -12.15
        deck_y = sf.top_y(stations, z_t, 0.0)

    # Lower operations citadel block on bow section roof
    lo_h = 1.38
    lo_y = deck_y + lo_h * 0.5 - 0.20
    su.bev_box(parts, 'frigate.cmd.lower', kit.ROLE_ARMOUR,
               (0.0, lo_y, z_t), (3.20, lo_h, 3.10), hull_mat,
               detail=detail, bevel=0.055, col=su.CHARCOAL_SRGB)

    # Upper Consortium Command Bridge deckhouse with recessed smoked glass
    hi_h = 1.02
    hi_y = lo_y + lo_h * 0.5 + hi_h * 0.5 - 0.16
    hi_z = z_t - 0.18
    br = kit.chamfer_block(parts, 'frigate.cmd.bridge', H,
                           (0.0, hi_y, hi_z), (2.25, hi_h, 2.35), hull_mat,
                           chamfer=0.20, bevel=0.045 if detail >= 2 else 0.0)
    su.paint_col(br, su.HULL_LIGHT_SRGB)

    if detail >= 2:
        # Recessed forward bridge observation gallery + warm interior glow
        su.recessed_bridge_glass(
            parts, 'frigate.cmd.visor.fwd', hull_mat,
            (0.0, hi_y + 0.08, hi_z - 1.18),
            width=1.68, height=0.30, depth=0.16,
            facing='nose', mullions=2, detail=detail,
            frame_col=su.DARK_IRON_SRGB)
        wins = kit.window_row(glow, 'frigate.cmd.glow',
                              (0.0, hi_y + 0.08, hi_z - 1.20),
                              glow_mat, 3 if detail >= 3 else 2,
                              0.44, (0.22, 0.08, 0.07))
        for w in wins:
            _glow_tag(w)
        # Side bridge gallery windows
        for side, tag in ((-1.0, 'p'), (1.0, 's')):
            su.recessed_bridge_glass(
                parts, 'frigate.cmd.visor.' + tag, hull_mat,
                (side * 1.13, hi_y + 0.08, hi_z - 0.12),
                width=1.18, height=0.26, depth=0.14,
                facing='starboard' if side > 0 else 'port',
                mullions=0, detail=detail, frame_col=su.DARK_IRON_SRGB)

    # Forward bow civilian cabin perched ahead of the tower on the spine
    z0 = -14.85
    cab_sy = sf.CIVILIAN_CABIN[1]
    y0 = _on_spine(stations, z0, cab_sy, bury=0.18)
    su.civilian_cabin(parts, 'frigate.cmd.0', hull_mat,
                      (0.0, y0, z0), detail=detail)
    # Bridge roof comms/sensor pedestal + sturdy commercial mast
    roof_y = hi_y + hi_h * 0.5
    su.bev_box(parts, 'frigate.cmd.roofcowl', kit.ROLE_TRIM,
               (-0.35, roof_y + 0.14, hi_z + 0.35),
               (0.86, 0.36, 1.05), hull_mat, detail=detail,
               bevel=0.028, col=su.STEEL_SRGB)
    if detail >= 2:
        mast_h = 1.15
        m = kit.cyl(parts, 'frigate.cmd.mast', kit.ROLE_TRIM,
                    (-0.35, roof_y + 0.28 + mast_h * 0.5, hi_z + 0.45),
                    0.095, mast_h, hull_mat, rotation=sf.CYL_ALONG_Y,
                    vertices=10)
        su.paint_col(m, su.STEEL_SRGB)
        su.bev_box(parts, 'frigate.cmd.radar', kit.ROLE_HULL,
                   (-0.35, roof_y + 0.24 + mast_h, hi_z + 0.45),
                   (0.92, 0.18, 0.24), hull_mat, detail=detail,
                   bevel=0.022, col=su.DARK_IRON_SRGB)


def _crate_run(parts, hull_mat, stations, seated, z_rack, detail):
    """Long 8.40u mid ISO crate rack + continuous steel bed + gantry hoops."""
    H = kit.ROLE_HULL
    host = seated.get('b') or seated.get('c')
    if host is not None:
        loc, size, _ = host
        rack_y = loc[1] + size[1] * 0.5 - 0.08
        rack_x = -1.55
    else:
        rack_y = sf.top_y(stations, z_rack, 0.0) - 0.02
        rack_x = -0.80
    # Continuous heavy structural deck bed spanning sections b & c
    su.bev_box(parts, 'frigate.rack.bed', H,
               (rack_x * 0.72, rack_y - 0.26, z_rack),
               (abs(rack_x) + 1.25, 0.56, _RACK_LEN + 0.30), hull_mat,
               detail=min(detail, 2), bevel=0.036, col=su.DARK_IRON_SRGB)
    n_crate = max(6, int(round(_RACK_LEN / sf.CRATE_PITCH)))
    su.crate_rack(parts, 'frigate.rack', hull_mat,
                  (rack_x, rack_y, z_rack),
                  length=_RACK_LEN, count=n_crate, detail=detail,
                  crate_detail=2 if detail >= 3 else 1)
    # 3 overhead commercial hoist gantry arches along the 8.40u crate run
    if detail >= 2:
        for i, dz in enumerate((-3.10, 0.0, 3.10)):
            su.gantry_arch(parts, 'frigate.rack.gantry.%d' % i, hull_mat,
                           (rack_x, rack_y - 0.10, z_rack + dz),
                           width=1.68, height=1.32, depth=0.24,
                           leg_t=0.20, beam_h=0.22, detail=detail,
                           col=su.STEEL_SRGB)
        su.bev_box(parts, 'frigate.rack.trolley', kit.ROLE_TRIM,
                   (rack_x, rack_y + 1.16, z_rack),
                   (0.24, 0.18, 6.60), hull_mat, detail=min(detail, 2),
                   bevel=0.022, col=su.DARK_IRON_SRGB)
    if detail >= 3:
        crate = sf.CARGO_CRATE[0]
        su.cargo_net(parts, 'frigate.rack.net', hull_mat,
                     (rack_x, rack_y + crate * 0.5 + 0.06, z_rack - 1.20),
                     facing='up', detail=detail)


def _hangar(parts, hull_mat, stations, seated, z_hangar, detail):
    """Open starboard cradle. Pad pierces section D. Beveled shuttle on pad."""
    H = kit.ROLE_HULL
    host = seated.get('d')
    if host is not None:
        h_loc, h_size, _ = host
        half = h_size[0] * 0.5
        pad_y = h_loc[1] - 0.25
        pad_x = half + 1.15 - 0.22
        yo = h_loc[1]
        fx = half
    else:
        half_w, _hh, yo, _ = sf.section(stations, z_hangar)
        fx = sf.flank_x(stations, z_hangar, yo) or half_w
        pad_x = fx + 1.15
        pad_y = yo

    pad_sx, pad_sy, pad_sz = 2.65, 0.34, 2.90
    su.bev_box(parts, 'frigate.berth.pad', H,
               (pad_x, pad_y, z_hangar),
               (pad_sx, pad_sy, pad_sz), hull_mat, detail=detail,
               bevel=0.036, col=su.STEEL_SRGB)
    # Heavy keel strut tying pad through section D into the command spine
    su.bev_box(parts, 'frigate.berth.keel-strut', H,
               (pad_x * 0.5, (yo + pad_y) * 0.5 - 0.18, z_hangar),
               (pad_x + 0.70, abs(yo - pad_y) + 0.65, 0.95),
               hull_mat, detail=min(detail, 2), bevel=0.030,
               col=su.DARK_IRON_SRGB)
    # Recessed starboard bay bulkhead cheek
    su.bev_box(parts, 'frigate.berth.cheek', kit.ROLE_RECESS,
               (fx + 0.12, yo + 0.15, z_hangar),
               (0.42, 1.35, 2.25), hull_mat, detail=min(detail, 2),
               bevel=0.024, col=su.DARK_IRON_SRGB)

    # Overhead gantry crane arch framing the open hangar deck
    if detail >= 2:
        su.gantry_arch(parts, 'frigate.berth.gantry', hull_mat,
                       (pad_x + 0.05, pad_y + 0.08, z_hangar),
                       width=2.15, height=1.55, depth=0.26,
                       leg_t=0.20, beam_h=0.22, detail=detail,
                       col=su.STEEL_SRGB)

    # Beveled nested utility shuttle intersecting the cradle pad (zero float)
    y_c = pad_y + 0.24
    su.bev_box(parts, 'frigate.berth.craft.body', H,
               (pad_x, y_c, z_hangar),
               (0.68, 0.40, 1.48), hull_mat, detail=detail,
               bevel=0.032, col=su.HULL_LIGHT_SRGB)
    su.bev_box(parts, 'frigate.berth.craft.nose', kit.ROLE_ARMOUR,
               (pad_x, y_c - 0.02, z_hangar - 0.84),
               (0.48, 0.30, 0.52), hull_mat, detail=detail,
               bevel=0.026, col=su.CHARCOAL_SRGB)
    su.bev_box(parts, 'frigate.berth.craft.tail', kit.ROLE_ARMOUR,
               (pad_x, y_c + 0.02, z_hangar + 0.76),
               (0.44, 0.26, 0.46), hull_mat, detail=detail,
               bevel=0.024, col=su.DARK_IRON_SRGB)
    # Explicit cradle saddle & keel bite locking craft into the pad
    su.bev_box(parts, 'frigate.berth.cradle', H,
               (pad_x, pad_y + 0.16, z_hangar),
               (0.82, 0.22, 1.05), hull_mat, detail=min(detail, 2),
               bevel=0.020, col=su.DARK_IRON_SRGB)


def _section_armor(parts, tag, loc, size, hull_mat, detail, skip_stbd=False):
    """Clean beveled commercial hull strakes & secondhand cheek armor."""
    sx, sy, sz = size
    lx, ly, lz = loc
    # Upper & lower horizontal rub-strake ribs on port & starboard flanks
    sides = ((-1.0, 'p'),) if skip_stbd else ((-1.0, 'p'), (1.0, 's'))
    for side, stag in sides:
        for rtag, dy, col in (
            ('hi', sy * 0.30, su.STEEL_SRGB),
            ('lo', -sy * 0.30, su.DARK_IRON_SRGB),
        ):
            su.hull_armor(parts, 'frigate.sec.%s.rib.%s.%s' % (tag, stag, rtag),
                          (lx + side * (sx * 0.5 - 0.02), ly + dy, lz),
                          (0.20, 0.28, sz * 0.88), hull_mat,
                          detail=detail, col=col, role=kit.ROLE_TRIM)
        if detail >= 3:
            # Stepped central secondhand armor plate on each flank
            su.hull_armor(parts, 'frigate.sec.%s.cheek.%s' % (tag, stag),
                          (lx + side * (sx * 0.5 + 0.01), ly, lz),
                          (0.16, sy * 0.42, sz * 0.62), hull_mat,
                          detail=detail, col=su.HULL_GRAY_SRGB)
    # Dorsal deck structural stiffening ribs
    if detail >= 2:
        for i, dz in enumerate((-sz * 0.28, sz * 0.28)):
            su.bev_box(parts, 'frigate.sec.%s.dkrib.%d' % (tag, i),
                       kit.ROLE_TRIM,
                       (lx, ly + sy * 0.5 - 0.02, lz + dz),
                       (sx * 0.82, 0.14, 0.24), hull_mat,
                       detail=min(detail, 2), bevel=0.022, col=su.STEEL_SRGB)


def _service_band(parts, glow, hull_mat, glow_mat, stations, seated,
                  z_lamp, detail):
    """One mid service band: lamp run at HUMAN 1.20, framed ports, weld rail."""
    H = kit.ROLE_HULL
    host = seated.get('b') or seated.get('c')
    if host is not None:
        loc, size, _ = host
        deck = loc[1] + size[1] * 0.5
        band_x = 0.0
    else:
        deck = sf.top_y(stations, z_lamp, 0.0)
        loc = (0.0, deck, z_lamp)
        size = (1.20, 0.20, 5.00)
        band_x = 0.0
    su.bev_box(parts, 'frigate.band.rail', H,
               (band_x, deck - 0.01, z_lamp),
               (0.38, 0.14, 5.20), hull_mat, detail=detail,
               bevel=0.020, col=su.DARK_IRON_SRGB)
    hw.lamp_run(parts, glow, 'frigate.lamps', hull_mat, glow_mat,
                (0.0, deck + 0.06, z_lamp), count=5, axis='z',
                facing='up', detail=detail)
    su.field_weld(parts, 'frigate.band.weld', hull_mat,
                  (0.24, deck + 0.01, z_lamp),
                  length=4.40, axis='z', detail=detail)
    # Framed HUMAN ports along starboard belt of host section
    n_port = _n(detail, 4, 2, 0, 0)
    if host is not None and n_port > 0:
        pw, ph, pd = sf.FLANK_PORT
        face_x = loc[0] + size[0] * 0.5 + 0.005
        for i in range(n_port):
            pz = z_lamp + (i - (n_port - 1) * 0.5) * sf.PORT_SPACING
            if detail >= 3:
                su.bev_box(parts, 'frigate.band.port.fr.%d' % i, H,
                           (loc[0] + size[0] * 0.5 - 0.015, loc[1] + 0.08, pz),
                           (pw + 0.04, ph + 0.06, pd + 0.06), hull_mat,
                           detail=2, bevel=0.012, col=su.DARK_IRON_SRGB)
            p = kit.box(parts, 'frigate.band.port.%d' % i, kit.ROLE_RECESS,
                        (face_x, loc[1] + 0.08, pz), (pw, ph, pd), hull_mat)
            su.paint_col(p, su.GLASS_SRGB)
