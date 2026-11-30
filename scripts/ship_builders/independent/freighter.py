"""Independent Freighter — BASELINE BULK HAULER (Pass C).

Bible §5.1 Freighter: "The baseline bulk hauler—huge standardized
containers around an old tug core, visibly serviced by small craft and
always externally berthed."

Pass C overhaul:
- Fixes the critical flat-slab silhouette (baseline ``ht/len=0.07``,
  ``cover=97.6%`` -> target ``ht/len ~ 0.20``, ``cover >= 99%``) by:
  1. Thickening the lofted old commercial tug keel spine so the ship has
     real volumetric core depth
  2. Stacking multi-tier standardized bulk container holds BOTH dorsally
     (2-3 stepped tiers high) and ventrally (underslung keel holds) around
     the spine, with realistic varied stack heights and muted weathered
     commercial container tones
  3. Framing the entire cargo mountain under 4 towering beveled overhead
     commercial cargo gantry crane arches linked by top trolley rails
  4. Raising a stepped Bow Commercial Tug Bridge superstructure (recessed
     smoked-glass wraparound bridge, 3 human-scale ``civilian_cabin`` pods,
     radar mast, and exposed ventral external ``docking_collar`` berth)
  5. Replacing the paper-flat horizontal radiator wings with dramatic tall
     vertical-cantilevered commercial thermal radiator banks braced into
     the stern engine house
- Preserves all Independent freighter milestones:
  * §G2 long 16.20u standardized ISO ``crate_rack`` runs (HUMAN 0.85 crates)
    visible on the spine deck for instant human-scale contrast
  * §G3 8-nozzle (4x2) true hollow glowing ``drive_face`` bells + flat
    framed ``radiator_panel`` pair
  * §G5 open starboard service bay with beveled deck pad running into the
    spine, overhead hoist beam, ISO crates, and nested beveled shuttle
  * Offset port tug core engineering citadel + single slate-blue
    ``owner_module`` (ROLE_ACCENT)
- Stays well inside triangle caps (60k / 24k / 8k / 4k across lod0..lod3)
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
import ship_kit as kit
from . import surface as sf
from . import surplus as su
from . import hardware as hw


# Absolute modules. Never multiply by l, b or h.
_RACK_LEN = 16.20
_CRATE = sf.CARGO_CRATE[0]
_SHUTTLE_BODY = (1.12, 0.52, 2.15)
_SHUTTLE_NOSE = (0.76, 0.38, 0.72)
_SHUTTLE_TAIL = (0.64, 0.34, 0.50)
_BAY_KEEP = 4.20


def _glow_tag(obj):
    if obj:
        obj['skin_role'] = 'glow'
    return obj


def _freighter_stations(l):
    """Fuller old commercial tug chassis spine. Half-extents are absolute."""
    return [
        sf.fair(l * -0.448, 2.25, 1.85, 0.10),  # nose
        sf.fair(l * -0.380, 3.10, 2.45, 0.08),
        sf.fair(l * -0.300, 3.45, 2.75, 0.06),
        sf.fair(l * -0.220, 3.65, 2.95, 0.04),  # bow / mid seam
        sf.fair(l * -0.050, 3.80, 3.10, 0.02),
        sf.fair(l *  0.080, 3.80, 3.10, 0.00),
        sf.fair(l *  0.220, 3.65, 2.95, 0.00),  # mid / stern seam
        sf.fair(l *  0.340, 3.55, 2.90, 0.00),
        sf.fair(l *  0.420, 3.65, 2.95, 0.00),
        sf.fair(l *  0.470, 3.85, 3.05, 0.00),  # transom
    ]


def _keepout(z, centre, radius):
    return abs(z - centre) < radius


def build_freighter(parts, glow, l, b, h, hull_mat, glow_mat, detail):
    """Build the Independent bulk hauler (freighter class)."""
    H = kit.ROLE_HULL
    _ = (b, h)

    st = _freighter_stations(l)

    z_nose = l * -0.448
    z_bow_s = l * -0.220
    z_mid_s = l * 0.220
    z_trans = l * 0.470
    z_bay = l * 0.065
    z_tug = l * 0.168
    z_dock = z_nose + 3.20
    z_om = l * -0.275

    # ── OLD COMMERCIAL TUG CHASSIS SPINE (always) ───────────────────────
    loft = kit.hull_loft(parts, 'freighter.chassis', H, st, hull_mat)
    su.paint_col(loft, su.HULL_GRAY_SRGB)

    # Dorsal & ventral heavy spine girders tying mid cargo decks to keel
    z_sp = (z_bow_s + z_mid_s) * 0.5
    mid_len = (z_mid_s - z_bow_s) * 0.94
    ty_sp = sf.top_y(st, z_sp, 0.0)
    by_sp = sf.bottom_y(st, z_sp, 0.0)
    su.bev_box(parts, 'freighter.spine.top', H,
               (0.0, ty_sp + 0.18, z_sp),
               (3.40, 0.58, mid_len), hull_mat,
               detail=min(detail, 2), bevel=0.055, col=su.DARK_IRON_SRGB)
    su.bev_box(parts, 'freighter.spine.bot', H,
               (0.0, by_sp - 0.18, z_sp),
               (3.40, 0.58, mid_len), hull_mat,
               detail=min(detail, 2), bevel=0.055, col=su.DARK_IRON_SRGB)

    # ── 8-NOZZLE HOLLOW GLOWING DRIVE FACE (always) ─────────────────────
    d_hw, d_hh, d_yo, _ch = sf.section(st, z_trans)
    hw.drive_face(parts, glow, 'freighter.drive', hull_mat, glow_mat,
                  (0.0, d_yo, z_trans), d_hw, d_hh,
                  nozzles=8, depth=1.45, detail=detail)

    # ── §G3 TALL VERTICAL FRAMED RADIATOR BANKS (always) ────────────────
    _place_radiators(parts, st, hull_mat, l, detail)

    # ── MULTI-TIER CONTAINER MOUNTAIN + GANTRIES + §G2 RACKS (always) ───
    _place_container_mountain(parts, st, hull_mat, z_bow_s, z_mid_s, z_bay,
                              detail)
    _place_gantries(parts, st, hull_mat, z_bow_s, z_mid_s, detail)
    if detail >= 1:
        _place_iso_racks(parts, st, hull_mat, z_bow_s, z_mid_s, detail)

    # ── BOW TUG BRIDGE SUPERSTRUCTURE + VENTRAL EXTERNAL BERTH (always) ─
    _bow_cluster(parts, glow, st, hull_mat, glow_mat,
                 z_nose, z_dock, detail)

    # ── OFFSET PORT TUG ENGINEERING CITADEL (always) ────────────────────
    _tug_citadel(parts, st, hull_mat, z_tug, detail)

    if detail < 1:
        return

    # ── ZONE COLLARS & STRAPS AT BOTH SEAMS (detail 1+) ─────────────────
    for tag, zs in (('bow', z_bow_s), ('stern', z_mid_s)):
        su.seam_collar(parts, 'freighter.collar.' + tag, st, zs, hull_mat,
                       over=0.14, thick=0.65, detail=detail,
                       col=su.DARK_IRON_SRGB)
        hw_s, hh_s, yo_s, _c = sf.seam_ring(st, zs, over=0.18)
        su.zone_strap(parts, 'freighter.seam.' + tag, hull_mat,
                      (0.0, yo_s, zs),
                      width=hw_s * 2.0, height=hh_s * 2.0, detail=detail)

    # ── §G5 OPEN STARBOARD SERVICE BAY + SHUTTLE (detail 1+) ────────────
    _open_bay(parts, st, hull_mat, z_bay, detail)

    # ── ONE SLATE-BLUE OWNER MODULE (detail 1+): ROLE_ACCENT ────────────
    ty_om = sf.top_y(st, z_om, 0.80)
    su.owner_module(parts, 'freighter.owner', hull_mat,
                    (1.15, ty_om + 0.56, z_om),
                    size=(1.35, 1.08, 2.80), detail=detail)

    if detail < 2:
        return

    # ── JOINT PLATES, SERVICE BAND & STERN DETAILS (detail 2+) ──────────
    _joint_plates(parts, st, hull_mat, z_bow_s, z_mid_s, detail)
    _service_band(parts, glow, st, hull_mat, glow_mat,
                  z_bow_s, z_mid_s, z_bay, detail)
    _stern_armor(parts, st, hull_mat, l, detail)

    if detail < 3:
        return

    _place_detail_gear(parts, st, hull_mat, l, z_tug, detail)


# ===========================================================================
# MULTI-TIER CONTAINER MOUNTAIN & OVERHEAD GANTRY CRANES
# ===========================================================================

def _place_container_mountain(parts, st, mat, z_bow_s, z_mid_s, z_bay, detail):
    """Multi-tier stepped commercial bulk container stacks (dorsal + ventral)."""
    H = kit.ROLE_HULL
    z0 = z_bow_s + 3.40
    z1 = z_mid_s - 3.40
    z_mid = (z0 + z1) * 0.5
    deck_len = (z1 - z0) + 5.60

    ty_deck = sf.top_y(st, 0.0, 0.0) - 0.10
    by_deck = sf.bottom_y(st, 0.0, 0.0) + 0.10

    # Continuous transverse steel cargo decks piercing right through the spine
    su.bev_box(parts, 'freighter.cargo.deck.top', H,
               (0.0, ty_deck, z_mid),
               (22.00, 0.68, deck_len), mat,
               detail=min(detail, 2), bevel=0.06, col=su.DARK_IRON_SRGB)
    su.bev_box(parts, 'freighter.cargo.deck.bot', H,
               (0.0, by_deck, z_mid),
               (13.90, 0.58, deck_len * 0.88), mat,
               detail=min(detail, 2), bevel=0.06, col=su.DARK_IRON_SRGB)

    # Heavy underside cantilever support ribs tying outer cargo deck to spine
    if detail >= 2:
        rib_zs = tuple(z0 + (z1 - z0) * i / 3.0 for i in range(4))
        for ri, rz in enumerate(rib_zs):
            for side, rtag in ((-1.0, 'p'), (1.0, 's')):
                su.bev_box(parts, 'freighter.deck.rib.%s.%d' % (rtag, ri), H,
                           (side * 6.95, ty_deck - 0.88, rz),
                           (6.90, 1.35, 0.85), mat,
                           detail=2, bevel=0.045, col=su.STEEL_SRGB)

    # Box dimensions for standardized bulk container bays (5 longitudinal bays)
    bay_zs = tuple(z0 + (z1 - z0) * i / 4.0 for i in range(5))
    bx, by, bz = 3.25, 2.25, 5.80
    box_d = 2 if detail >= 2 else 1

    # Dorsal container lanes: 2 port + 2 starboard (port stacks slightly taller
    # on aft-mid bays for realistic asymmetrical cargo loading)
    dorsal_lanes = (
        (-5.25, 'p0', (3, 3, 2, 3, 2)),
        (-8.95, 'p1', (2, 3, 3, 2, 2)),
        ( 5.25, 's0', (3, 2, 3, 2, 2)),
        ( 8.95, 's1', (2, 2, 2, 0, 2)),  # bay 3 kept open for stbd service bay
    )

    if detail <= 0:
        # LOD3 mass-only: one merged container block per lane to stay < 4k tris
        for lx, ltag, heights in dorsal_lanes:
            max_h = max(heights) * by
            kit.box(parts, 'freighter.mtn.mass.' + ltag, kit.ROLE_ARMOUR,
                    (lx, ty_deck + 0.25 + max_h * 0.44, z_mid),
                    (bx, max_h * 0.88, deck_len * 0.90), mat)
            su.paint_col(parts[-1], su.CHARCOAL_SRGB)
        # Ventral mass blocks
        for side, stag in ((-1.0, 'p'), (1.0, 's')):
            kit.box(parts, 'freighter.mtn.vmass.' + stag, kit.ROLE_ARMOUR,
                    (side * 5.25, by_deck - 2.15, z_mid),
                    (bx, 3.80, deck_len * 0.82), mat)
            su.paint_col(parts[-1], su.CHARCOAL_SRGB)
        return

    # Full multi-tier stepped bulk container stacks (detail 1..3)
    for lx, ltag, heights in dorsal_lanes:
        for bi, cz in enumerate(bay_zs):
            tiers = heights[bi]
            if tiers <= 0:
                continue
            if lx > 0.0 and _keepout(cz, z_bay, _BAY_KEEP):
                if abs(lx) > 7.0:
                    continue
                tiers = min(tiers, 1)
            if detail == 1:
                # LOD2: merge stack height into 1 container block per bay
                sh = tiers * by
                c_col = su.CRATE_PALETTE_SRGB[(bi + len(ltag)) %
                                              len(su.CRATE_PALETTE_SRGB)]
                su.bulk_container(parts, 'freighter.blk.%s.%d' % (ltag, bi),
                                  mat, (lx, ty_deck + 0.20 + sh * 0.5, cz),
                                  (bx, sh, bz), detail=1, col=c_col)
            else:
                for ti in range(tiers):
                    cy = ty_deck + 0.22 + (ti + 0.5) * (by - 0.08)
                    c_col = su.CRATE_PALETTE_SRGB[
                        (bi * 2 + ti + (1 if lx < 0 else 0)) %
                        len(su.CRATE_PALETTE_SRGB)]
                    su.bulk_container(
                        parts, 'freighter.blk.%s.%d.%d' % (ltag, bi, ti),
                        mat, (lx, cy, cz), (bx, by, bz),
                        detail=box_d, col=c_col)

    # Ventral underslung container holds (1-2 tiers below the spine!)
    ventral_lanes = (
        (-5.25, 'vp', (2, 2, 2, 1, 2)),
        ( 5.25, 'vs', (1, 2, 2, 2, 1)),
    )
    for lx, ltag, heights in ventral_lanes:
        for bi, cz in enumerate(bay_zs):
            tiers = heights[bi]
            if detail == 1:
                sh = tiers * by
                c_col = su.CRATE_PALETTE_SRGB[(bi + 2) %
                                              len(su.CRATE_PALETTE_SRGB)]
                su.bulk_container(parts, 'freighter.vblk.%s.%d' % (ltag, bi),
                                  mat, (lx, by_deck - 0.20 - sh * 0.5, cz),
                                  (bx, sh, bz), detail=1, col=c_col)
            else:
                for ti in range(tiers):
                    cy = by_deck - 0.22 - (ti + 0.5) * (by - 0.08)
                    c_col = su.CRATE_PALETTE_SRGB[
                        (bi + ti + 3) % len(su.CRATE_PALETTE_SRGB)]
                    su.bulk_container(
                        parts, 'freighter.vblk.%s.%d.%d' % (ltag, bi, ti),
                        mat, (lx, cy, cz), (bx, by, bz),
                        detail=box_d, col=c_col)


def _place_gantries(parts, st, mat, z_bow_s, z_mid_s, detail):
    """4 towering commercial overhead gantry crane portal frames spanning stacks."""
    ty_deck = sf.top_y(st, 0.0, 0.0) - 0.16
    z0 = z_bow_s + 2.80
    z1 = z_mid_s - 2.80
    n_arch = 4 if detail >= 2 else 2
    zs = tuple(z0 + (z1 - z0) * i / float(n_arch - 1) for i in range(n_arch))
    g_h = 7.45
    g_w = 22.00
    g_d = 2 if detail >= 2 else 1
    for i, gz in enumerate(zs):
        su.gantry_arch(parts, 'freighter.gantry.%d' % i, mat,
                       (0.0, ty_deck, gz), width=g_w, height=g_h,
                       depth=0.78, leg_t=0.68, beam_h=0.68,
                       detail=g_d, col=su.STEEL_SRGB)
    # Twin longitudinal overhead crane trolley girder rails tying all arches
    rail_y = ty_deck + g_h - 0.24
    rail_len = (z1 - z0) + 1.20
    z_mid = (z0 + z1) * 0.5
    for side, tag in ((-1.0, 'p'), (1.0, 's')):
        su.bev_box(parts, 'freighter.gantry.rail.' + tag, kit.ROLE_TRIM,
                   (side * 6.80, rail_y, z_mid),
                   (0.46, 0.44, rail_len), mat,
                   detail=g_d, bevel=0.04, col=su.DARK_IRON_SRGB)


def _place_iso_racks(parts, st, mat, z_bow_s, z_mid_s, detail):
    """Two §G2 16.20u standardized 0.85 ISO crate racks on the central spine."""
    ty_sp = sf.top_y(st, 0.0, 0.0) + 0.42
    z0 = z_bow_s + _RACK_LEN * 0.5 + 0.85
    z1 = z_mid_s - _RACK_LEN * 0.5 - 0.85
    # Keep crate_detail=1 on the massive freighter so 18-36 human crates stay lean
    for zi, cz in enumerate((z0, z1)):
        for side, tag in ((-1.0, 'p'), (1.0, 's')):
            if detail == 1 and side > 0.0:
                continue
            su.crate_rack(parts, 'freighter.isorack.%s.%d' % (tag, zi), mat,
                          (side * 1.15, ty_sp, cz),
                          length=_RACK_LEN,
                          count=14 if detail >= 3 else 7,
                          detail=detail, crate_detail=1)


# ===========================================================================
# RADIATORS, BOW BRIDGE, TUG CITADEL & OPEN SERVICE BAY
# ===========================================================================

def _place_radiators(parts, st, mat, l, detail):
    """Tall flat vertical-cantilevered commercial radiator banks on the stern."""
    z_h = l * 0.345
    yo = sf.section(st, z_h)[2]
    fx = sf.flank_x(st, z_h, yo)
    if fx <= 0.40:
        fx = 3.55
    # Tall vertical flat thermal slabs braced via heavy horizontal truss booms
    rad_w, rad_h, rad_l = (0.48, 8.60, 12.20)
    boom_reach = 4.60
    for side, tag in ((1.0, 'stbd'), (-1.0, 'port')):
        # Upper & lower horizontal structural mounting booms into stern hull
        for btag, by_off in (('hi', 1.45), ('lo', -1.45)):
            su.bev_box(parts, 'freighter.rad.boom.%s.%s' % (tag, btag),
                       kit.ROLE_HULL,
                       (side * (fx + boom_reach * 0.5 - 0.45), yo + by_off,
                        z_h),
                       (boom_reach + 0.60, 0.62, 1.40), mat,
                       detail=min(detail, 2), bevel=0.045, col=su.STEEL_SRGB)
        loc_x = side * (fx + boom_reach - 0.25)
        hw.radiator_panel(parts, 'freighter.rad.%s' % tag, mat,
                          (loc_x, yo + 0.10, z_h), (rad_w, rad_h, rad_l),
                          detail=detail)


def _bow_cluster(parts, glow, st, hull_mat, glow_mat, z_nose, z_dock, detail):
    """Stepped Bow Commercial Tug Bridge superstructure + ventral collar."""
    H = kit.ROLE_HULL
    z_br = z_nose + 4.80
    ty = sf.top_y(st, z_br, 0.0)

    # Lower armored bow crew deckhouse
    lo_h = 2.65
    lo_y = ty + lo_h * 0.5 - 0.35
    su.bev_box(parts, 'freighter.bow.deckhouse', kit.ROLE_ARMOUR,
               (0.0, lo_y, z_br), (5.80, lo_h, 7.20), hull_mat,
               detail=min(detail, 2), bevel=0.07, col=su.CHARCOAL_SRGB)

    # Upper stepped commercial command bridge block
    hi_h = 2.15
    hi_y = lo_y + lo_h * 0.5 + hi_h * 0.5 - 0.25
    hi_z = z_br - 0.65
    br = kit.chamfer_block(parts, 'freighter.bow.bridge', H,
                           (0.0, hi_y, hi_z), (4.20, hi_h, 4.60), hull_mat,
                           chamfer=0.32, bevel=0.055 if detail >= 2 else 0.0)
    su.paint_col(br, su.HULL_LIGHT_SRGB)

    if detail >= 2:
        # Wide recessed smoked-glass commercial bridge gallery + amber glow
        su.recessed_bridge_glass(
            parts, 'freighter.bow.visor.fwd', hull_mat,
            (0.0, hi_y + 0.16, hi_z - 2.31),
            width=3.20, height=0.52, depth=0.20,
            facing='nose', mullions=3, detail=detail,
            frame_col=su.DARK_IRON_SRGB)
        wins = kit.window_row(glow, 'freighter.bow.glow',
                              (0.0, hi_y + 0.16, hi_z - 2.34),
                              glow_mat, 4 if detail >= 3 else 2,
                              0.68, (0.30, 0.10, 0.08))
        for w in wins:
            _glow_tag(w)
        # Bridge roof commercial radar/comms mast tower
        roof_y = hi_y + hi_h * 0.5
        su.bev_box(parts, 'freighter.bow.mastbase', kit.ROLE_TRIM,
                   (-0.85, roof_y + 0.35, hi_z + 0.65),
                   (1.40, 0.85, 1.65), hull_mat, detail=min(detail, 2),
                   bevel=0.04, col=su.STEEL_SRGB)
        mast = kit.cyl(parts, 'freighter.bow.mast', kit.ROLE_TRIM,
                       (-0.85, roof_y + 1.55, hi_z + 0.75),
                       0.16, 1.90, hull_mat, rotation=sf.CYL_ALONG_Y,
                       vertices=12)
        su.paint_col(mast, su.STEEL_SRGB)
        su.bev_box(parts, 'freighter.bow.radar', H,
                   (-0.85, roof_y + 2.45, hi_z + 0.75),
                   (1.85, 0.28, 0.42), hull_mat, detail=min(detail, 2),
                   bevel=0.03, col=su.DARK_IRON_SRGB)

    # Human-scale civilian cabins on the bow apron (provides megascale cue!)
    ty_n = sf.top_y(st, z_nose + 0.55, 0.0)
    su.civilian_cabin(parts, 'freighter.cabin.main', hull_mat,
                      (0.0, ty_n + 0.18, z_nose + 0.55), detail=detail)
    if detail >= 1:
        su.civilian_cabin(parts, 'freighter.cabin.port', hull_mat,
                          (-1.85, lo_y + lo_h * 0.5 + 0.22, z_br + 1.80),
                          detail=detail)
        su.civilian_cabin(parts, 'freighter.cabin.stbd', hull_mat,
                          (1.85, lo_y + lo_h * 0.5 + 0.22, z_br + 1.80),
                          detail=detail)

    # Ventral external berth apron + docking collar facing DOWN
    by = sf.bottom_y(st, z_dock, 0.0)
    su.bev_box(parts, 'freighter.berth.pad', H,
               (0.0, by - 0.14, z_dock),
               (3.10, 0.58, 3.20), hull_mat, detail=min(detail, 2),
               bevel=0.04, col=su.DARK_IRON_SRGB)
    hw.docking_collar(parts, glow, 'freighter.collar', hull_mat, glow_mat,
                      (0.0, by - 0.42, z_dock), facing='down', detail=detail)


def _tug_citadel(parts, st, mat, z_tug, detail):
    """Offset port old tug core engineering citadel (visibly smaller than cargo)."""
    ty = sf.top_y(st, z_tug, -1.60)
    # Stepped port engineering house rising cleanly from spine
    su.bev_box(parts, 'freighter.tug.house', kit.ROLE_ARMOUR,
               (-1.85, ty + 0.95, z_tug),
               (3.40, 2.35, 5.40), mat, detail=min(detail, 2),
               bevel=0.06, col=su.CHARCOAL_SRGB)
    roof_y = ty + 2.10
    hw.tug_core(parts, 'freighter.tug.a', mat,
                (-1.85, roof_y + sf.TUG_CORE[1] * 0.5 - 0.14, z_tug - 0.95),
                detail=detail)
    if detail >= 2:
        hw.tug_core(parts, 'freighter.tug.b', mat,
                    (-1.85, roof_y + sf.TUG_CORE[1] * 0.5 - 0.14, z_tug + 0.95),
                    detail=detail)
        # Tall twin commercial tug exhaust stacks
        for i, dz in enumerate((-0.45, 0.45)):
            ex = kit.cyl(parts, 'freighter.tug.stack.%d' % i, kit.ROLE_TRIM,
                         (-2.85, roof_y + 1.15, z_tug + dz),
                         0.28, 2.10, mat, rotation=sf.CYL_ALONG_Y, vertices=12)
            su.paint_col(ex, su.DARK_IRON_SRGB)


def _open_bay(parts, st, mat, z_bay, detail):
    """Open starboard service bay. Pad runs through inboard wall into spine."""
    H = kit.ROLE_HULL
    wall_x = 7.20
    ty = sf.top_y(st, z_bay, 0.0)
    yo = ty + 1.35
    b_d = min(detail, 2)
    su.bev_box(parts, 'freighter.bay.wall.in', H,
               (wall_x, yo, z_bay), (0.42, 2.80, 6.20), mat,
               detail=b_d, bevel=0.035, col=su.DARK_IRON_SRGB)
    su.bev_box(parts, 'freighter.bay.wall.fwd', H,
               (wall_x + 2.15, yo, z_bay - 3.00), (4.40, 2.65, 0.36), mat,
               detail=b_d, bevel=0.035, col=su.STEEL_SRGB)
    su.bev_box(parts, 'freighter.bay.wall.aft', H,
               (wall_x + 2.15, yo, z_bay + 3.00), (4.40, 2.65, 0.36), mat,
               detail=b_d, bevel=0.035, col=su.STEEL_SRGB)
    # Pad starts INBOARD of the wall and connects cleanly into the cargo deck
    pad_x = wall_x + 1.85
    pad_y = ty + 0.08
    su.bev_box(parts, 'freighter.bay.pad', H,
               (pad_x, pad_y, z_bay), (5.40, 0.48, 5.80), mat,
               detail=b_d, bevel=0.04, col=su.STEEL_SRGB)
    su.bev_box(parts, 'freighter.bay.keel-strut', H,
               (wall_x * 0.50, ty - 0.10, z_bay),
               (wall_x + 0.80, 0.65, 1.80), mat,
               detail=b_d, bevel=0.04, col=su.DARK_IRON_SRGB)

    # Beveled utility shuttle intersecting the service bay pad
    tbx, tby, tbz = _SHUTTLE_BODY
    craft_x = wall_x + 2.35
    craft_y = pad_y + 0.24 + tby * 0.5 - 0.14
    su.bev_box(parts, 'freighter.bay.shuttle.body', H,
               (craft_x, craft_y, z_bay), _SHUTTLE_BODY, mat,
               detail=detail, bevel=0.036, col=su.HULL_LIGHT_SRGB)
    su.bev_box(parts, 'freighter.bay.shuttle.nose', kit.ROLE_ARMOUR,
               (craft_x, craft_y + 0.08, z_bay - 0.92), _SHUTTLE_NOSE, mat,
               detail=detail, bevel=0.030, col=su.CHARCOAL_SRGB)
    su.bev_box(parts, 'freighter.bay.shuttle.tail', kit.ROLE_ARMOUR,
               (craft_x, craft_y, z_bay + 0.96), _SHUTTLE_TAIL, mat,
               detail=detail, bevel=0.026, col=su.DARK_IRON_SRGB)
    if detail >= 2:
        cr = _CRATE
        crate_y = pad_y + 0.24 + cr * 0.5 - 0.12
        cx0 = wall_x + 0.22 + cr * 0.5 - 0.08
        n_cr = 3 if detail >= 3 else 2
        for i, cz in enumerate((z_bay - 1.50, z_bay - 0.55, z_bay + 1.60)):
            if i >= n_cr:
                break
            su.iso_crate(parts, 'freighter.bay.crate.%d' % i, mat,
                         (cx0, crate_y, cz), detail=1)


def _joint_plates(parts, st, mat, z_bow_s, z_mid_s, detail):
    """Beveled repair patches & field welds at the zone joints."""
    for tag, zs in (('bow', z_bow_s), ('stern', z_mid_s)):
        yo = sf.section(st, zs)[2]
        fx = sf.flank_x(st, zs, yo)
        if fx <= 0.40:
            continue
        su.patch_plate(parts, 'freighter.joint.%s.s' % tag, mat,
                       (fx - 0.02, yo + 0.45, zs),
                       size=(1.10, 0.18, 1.45), facing='starboard',
                       detail=min(detail, 2))
        su.patch_plate(parts, 'freighter.joint.%s.p' % tag, mat,
                       (-(fx - 0.02), yo + 0.45, zs),
                       size=(1.10, 0.18, 1.45), facing='port',
                       detail=min(detail, 2))
        ty = sf.top_y(st, zs, 0.0)
        su.field_weld(parts, 'freighter.joint.%s.weld' % tag, mat,
                      (0.0, ty + 0.06, zs), length=1.60, axis='x',
                      detail=min(detail, 2))


def _service_band(parts, glow, st, hull_mat, glow_mat,
                  z_bow_s, z_mid_s, z_bay, detail):
    """One starboard overhead gantry service rail + sparse warm amber lamps."""
    H = kit.ROLE_HULL
    z0 = z_bow_s + 3.20
    z1 = z_mid_s - 3.20
    run = min(z1 - z0, 9.60)
    cz = (z0 + z1) * 0.5
    if _keepout(cz, z_bay, 2.20):
        cz = z_bay - 6.00
    rail_x = 6.80
    rail_y = sf.top_y(st, 0.0, 0.0) - 0.16 + 7.45 + 0.06
    su.bev_box(parts, 'freighter.band.rail', H,
               (rail_x, rail_y, cz), (0.34, 0.18, run), hull_mat,
               detail=min(detail, 2), bevel=0.025, col=su.DARK_IRON_SRGB)
    hw.lamp_run(parts, glow, 'freighter.lamps', hull_mat, glow_mat,
                (rail_x, rail_y + 0.14, cz),
                count=7, axis='z', facing='up', detail=detail)


def _stern_armor(parts, st, mat, l, detail):
    """Beveled stern drive-section cowling slabs & rub-rails."""
    z_st = l * 0.345
    sec = sf.section(st, z_st)
    for side, tag in ((-1.0, 'p'), (1.0, 's')):
        su.hull_armor(parts, 'freighter.stern.cowl.' + tag,
                      (side * (sec[0] - 0.06), sec[2] + 0.10, z_st),
                      (0.46, 3.60, 12.60), mat, detail=min(detail, 2),
                      col=su.CHARCOAL_SRGB)
    # Dorsal stern machinery deck box framing the drive bay
    su.bev_box(parts, 'freighter.stern.deckbox', kit.ROLE_ARMOUR,
               (0.0, sec[2] + sec[1] + 0.85, z_st + 1.80),
               (5.20, 2.20, 9.20), mat, detail=min(detail, 2),
               bevel=0.065, col=su.CHARCOAL_SRGB)


def _place_detail_gear(parts, st, mat, l, z_tug, detail):
    """Extra commercial hardware & secondhand repair gear (detail 3)."""
    z_p = l * 0.285
    yo = sf.section(st, z_p)[2]
    fx = sf.flank_x(st, z_p, yo)
    if fx > 0.40:
        su.patch_plate(parts, 'freighter.drive.patch.s', mat,
                       (fx + 0.16, yo + 0.65, z_p),
                       size=(1.15, 0.18, 1.55), facing='starboard',
                       detail=2)
        su.patch_plate(parts, 'freighter.drive.patch.p', mat,
                       (-(fx + 0.16), yo - 0.45, z_p),
                       size=(1.15, 0.18, 1.55), facing='port',
                       detail=2)
    # Commercial bow mission pod + port cargo crane clamp
    hw.mission_pod(parts, 'freighter.bow.pod', mat,
                   (2.40, sf.top_y(st, l * -0.340, 2.0) + 0.16,
                    l * -0.340), detail=detail)
    hw.clamp_pair(parts, 'freighter.clamp', mat,
                  (-3.20, sf.top_y(st, 0.0, 0.0) + 0.42, l * -0.050),
                  detail=detail)
