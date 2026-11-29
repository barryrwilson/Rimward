"""Freehold Compact — FREIGHTER, the mobile homestead (Pass C overhaul).

Bible §4.3: "a huge slow carrier with habitation drums, greenhouse galleries,
water tanks, workshops, family craft docks, and cargo pods on a structural
spine. It is a traveling neighborhood and must berth outside. Warm window
repetition is the primary scale cue."

Pass C overhaul focus:
  - Completely eliminates all bow/stern/workshop white-grey deck speckles
    (zero kit.greeble_field, zero flat kit.plate_grid) and replaces them with
    sculpted architectural roof structures: panoramic raked bow greenhouse
    bridge, comms dish mast, workshop gantry skylights, and smooth drive
    coolant headers.
  - Smooth high-segment habitation drums (24 sides at LOD0) banded by beveled
    structural ring flanges (barn red + faded blue + weathered cream), hub
    docking collars, radial spokes, and orderly recessed warm residential
    window galleries at constant human PORT_SPACING pitch.
  - Smooth dorsal arch-ribbed barrel greenhouse gallery spanning across the
    homestead spine between the drums with warm skylight rows.
  - Replaces lumpy low-poly water spheres with smooth pressurized cylindrical
    water cisterns with domed ends & barn-red strapping bands slung in twin
    ventral ranks under the keel.
  - Sculpted bow command tug with panoramic greenhouse bridge, bow docking
    collar, port family-craft dock bay (with mini runabout inside), starboard
    rescue airlock, ranked three-tone cargo pods, open midship cargo bay, and
    clamp-on supply lockers.
  - Exposed open sound frame + smooth annular drive radiation shield + broad
    swept flat radiators + 8 hollow torus-bezeled glowing amber drives (4x2).
  - Strict LOD budget discipline: clears validate-ship-assets caps across
    lod0 (<=60k), lod1 (<=24k), lod2 (<=8k), and lod3 (<=4k).
"""
import math
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
import ship_kit as kit

from . import hardware as hw
from . import surface as sf


def _freighter_stations():
    """Sixteen-station structural homestead spine keel (-37.4 to +22.1)."""
    return [
        sf.fair(-37.4, 0.85, 0.72, 0.0, k=0.34),   # bow spine nose
        sf.fair(-34.0, 1.60, 1.16, 0.0, k=0.34),   # inside bow tug
        sf.fair(-29.8, 2.25, 1.58, 0.0, k=0.34),   # bow command footing
        sf.fair(-23.8, 2.68, 1.92, 0.0, k=0.34),   # bow / homestead seam
        sf.fair(-18.7, 3.40, 2.38, 0.0, k=0.34),   # workshop zone
        sf.fair(-12.8, 3.74, 2.68, 0.0, k=0.34),   # fwd drum hub station
        sf.fair( -6.8, 3.92, 2.80, 0.0, k=0.34),   # inter-drum homestead
        sf.fair( -0.8, 3.98, 2.84, 0.0, k=0.34),   # midship maximum
        sf.fair(  5.1, 3.90, 2.78, 0.0, k=0.34),   # aft drum hub station
        sf.fair( 10.2, 3.68, 2.62, 0.0, k=0.34),   # aft cargo bay
        sf.fair( 14.5, 2.82, 2.02, 0.0, k=0.34),   # homestead aft taper
        sf.fair( 17.5, 2.48, 1.80, 0.0, k=0.34),   # aft spine
        sf.fair( 19.8, 2.15, 1.56, 0.0, k=0.34),   # truss approach
        sf.fair( 22.1, 1.82, 1.32, 0.0, k=0.34),   # spine transom bulkhead
    ]


def build_freighter(parts, glow, l, b, h, hull_mat, glow_mat, detail):
    """Build the Pass C Freehold Compact Mobile Homestead Freighter."""
    _ = (l, b, h)
    H = kit.ROLE_HULL     # barn red structural spine & ring bands
    D = kit.ROLE_ARMOUR   # weathered cream drums, greenhouse, bow cladding
    A = kit.ROLE_ACCENT   # faded slate blue community ring & cargo pods
    T = kit.ROLE_TRIM     # bare structural alloy / hubs / spokes / truss
    segs = 2 if detail >= 3 else 1
    bev = 0.14 if detail >= 2 else 0.06
    drum_v = 24 if detail >= 3 else (18 if detail == 2 else (14 if detail == 1 else 12))

    st = _freighter_stations()

    # ── Shared dimensional anchors ───────────────────────────────────────────
    truss_z0 = 22.1
    truss_z1 = 27.6
    drive_z = 32.5
    drive_len = 9.8
    drive_hw = 3.85
    drive_hh = 3.65

    drum_r = 7.20
    drum_depth = 7.60
    drum_hub_r = 1.15
    drum_zs = (-11.6, 4.2)

    bow_hw = 3.05
    bow_hh = 2.65
    bow_z = -30.5
    bow_len = 14.4
    bow_cy = 0.22
    bow_front = bow_z - bow_len * 0.5   # -37.7

    # ── 1. Primary spine keel & habitation drums (all detail levels) ─────────
    kit.hull_loft(parts, 'freighter.spine', H, st, hull_mat)

    # Two grand spin-habitation drums enclosing the spine
    for di, dz in enumerate(drum_zs):
        kit.cyl(parts, 'freighter.hab-drum.%02d' % di, D,
                (0.0, 0.0, dz), drum_r, drum_depth, hull_mat,
                rotation=sf.CYL_ALONG_Z, vertices=drum_v)
        # Hub cylinder protruding cleanly at both drum faces
        kit.cyl(parts, 'freighter.drum-hub.%02d' % di, T,
                (0.0, 0.0, dz), drum_hub_r, drum_depth + 1.10, hull_mat,
                rotation=sf.CYL_ALONG_Z, vertices=14 if detail >= 2 else 10)

        # Circumferential structural ring bands wrapping each drum (red + blue
        # community bands break up the giant cream cylinders cleanly!)
        if detail >= 1:
            for r_off, r_w, r_role, r_tag in (
                (-drum_depth * 0.42, 0.65, H, 'fwd'),
                ( 0.0,               0.82, A if di == 0 else H, 'mid'),
                ( drum_depth * 0.42, 0.65, H if di == 0 else A, 'aft'),
            ):
                kit.cyl(parts, 'freighter.drum-ring.%02d.%s' % (di, r_tag),
                        r_role, (0.0, 0.0, dz + r_off),
                        drum_r * 1.032, r_w, hull_mat,
                        rotation=sf.CYL_ALONG_Z, vertices=drum_v)

        # Radial face spokes + toroidal hub docking collars
        if detail >= 1:
            n_spokes = 8 if detail >= 2 else 4
            sp_v = 8 if detail >= 3 else 6
            for f_sgn, ftag in ((-1.0, 'fwd'), (1.0, 'aft')):
                fz = dz + f_sgn * (drum_depth * 0.5)
                if detail >= 2:
                    kit.torus(parts, 'freighter.drum-collar.%02d.%s' % (di, ftag),
                              T, (0.0, 0.0, fz),
                              drum_hub_r * 1.24, 0.28, hull_mat,
                              rotation=sf.CYL_ALONG_Z)
                for si in range(n_spokes):
                    ang = 2.0 * math.pi * si / float(n_spokes)
                    ca, sa = math.cos(ang), math.sin(ang)
                    kit.strut(parts, 'freighter.drum-spoke.%02d.%s.%02d' % (di, ftag, si),
                              T,
                              (drum_hub_r * 0.85 * ca, drum_hub_r * 0.85 * sa, fz),
                              (drum_r * 0.98 * ca, drum_r * 0.98 * sa, fz),
                              hull_mat, radius=0.28, vertices=sp_v)

    # ── 2. Sculpted Bow Command Tug, Greenhouse Bridge & Collar (detail 0+) ──
    kit.chamfer_block(parts, 'freighter.bow-tug', H,
                      (0.0, bow_cy, bow_z),
                      (bow_hw * 2.0, bow_hh * 2.0, bow_len),
                      hull_mat, chamfer=bow_hh * 0.28, bevel=bev)

    # Fleet-standard heavy exterior docking collar at bow front
    if detail >= 1:
        kit.torus(parts, 'freighter.bow-collar', D,
                  (0.0, bow_cy, bow_front - 0.10),
                  1.82, 0.42, hull_mat, rotation=sf.CYL_ALONG_Z)
    else:
        kit.cyl(parts, 'freighter.bow-collar', D,
                (0.0, bow_cy, bow_front - 0.10),
                2.05, 0.68, hull_mat, rotation=sf.CYL_ALONG_Z, vertices=12)
    if detail >= 1:
        for si, (sx, sy) in enumerate(((-0.70, -0.60), (0.70, -0.60),
                                       (-0.70,  0.60), (0.70,  0.60))):
            kit.strut(parts, 'freighter.bow-collar-stay.%d' % si, T,
                      (1.82 * sx, bow_cy + 1.82 * sy, bow_front + 0.45),
                      (1.82 * sx, bow_cy + 1.82 * sy, bow_front - 0.10),
                      hull_mat, radius=0.16, vertices=8)

        # Heavy lower bow push-bumper & twin corner headlights
        hw.bow_bumper(parts, glow, 'freighter.bow-bumper',
                      bow_z=bow_front, bow_y=bow_cy,
                      half_w=bow_hw * 0.88, half_h=bow_hh * 0.92,
                      hull_mat=hull_mat, glow_mat=glow_mat, detail=detail,
                      tube_r=0.18, lamps=True)

        # Three-tone beveled cheek cladding on the bow command tug
        for sign, side in ((-1.0, 'port'), (1.0, 'stbd')):
            kit.box(parts, 'freighter.bow-clad-fwd.%s' % side, D,
                    (sign * (bow_hw + 0.06), bow_cy + 0.10, bow_z - 2.60),
                    (0.46, bow_hh * 1.18, 6.20), hull_mat,
                    bevel=bev * 0.8, segments=segs)
            kit.box(parts, 'freighter.bow-clad-aft.%s' % side,
                    A if side == 'stbd' else D,
                    (sign * (bow_hw + 0.06), bow_cy + 0.10, bow_z + 3.40),
                    (0.46, bow_hh * 1.12, 4.80), hull_mat,
                    bevel=bev * 0.8, segments=segs)

        # Beveled bow landing skid
        kit.taper_block(parts, 'freighter.keel-skid', D,
                        (0.0, -2.42, -28.0), (3.20, 0.72, 13.5),
                        hull_mat, front=(0.48, 0.44), back=(0.72, 0.56),
                        bevel=0.08)

    # Panoramic raked Freehold bridge greenhouse atop bow tug (NO deck speckles!)
    bow_top = bow_cy + bow_hh
    hw.greenhouse_canopy(parts, glow, 'freighter.bow-bridge',
                         (0.0, bow_top - 0.14, bow_z - 2.20),
                         width=4.10, height=1.85, length=4.80,
                         hull_mat=hull_mat, glow_mat=glow_mat, detail=detail,
                         rake=0.45, mullions=6,
                         roof_role=D, sill_role=H, side_glass=True)

    # Tall parabolic comms dish mast aft of bow bridge
    hw.comms_dish_mast(parts, glow, 'freighter.bow-comms',
                       (0.0, bow_top - 0.06, bow_z + 3.20),
                       height=3.40, radius=0.22,
                       hull_mat=hull_mat, glow_mat=glow_mat, detail=detail)

    # ── 3. Dorsal arch-ribbed greenhouse gallery & midship workshop ──────────
    gh_z = -3.70
    gh_r = 2.75
    gh_len = 19.6
    gh_y = sf.top_y(st, gh_z, 0.0) + gh_r * 0.66
    if detail >= 1:
        hw.barrel_greenhouse(parts, glow, 'freighter.greenhouse',
                             (0.0, gh_y, gh_z),
                             radius=gh_r, length=gh_len,
                             hull_mat=hull_mat, glow_mat=glow_mat,
                             detail=detail, ribs=7,
                             role=D, rib_role=H, skylight_rows=3)

        # Midship community workshop deckhouse forward of fwd drum
        ws_z = -18.8
        ws_hw = 3.15
        ws_h = 2.45
        ws_len = 5.60
        ws_y = sf.top_y(st, ws_z, 0.0) - 0.30
        kit.chamfer_block(parts, 'freighter.workshop', D,
                          (0.0, ws_y + ws_h * 0.5, ws_z),
                          (ws_hw * 2.0, ws_h, ws_len),
                          hull_mat, chamfer=0.52, bevel=bev)
        if detail >= 2:
            # Architectural roof gantry ribs & clerestory skylight (NO speckles!)
            for ri, rz_o in enumerate((-2.0, 0.0, 2.0)):
                kit.chamfer_block(parts, 'freighter.ws-rib.%d' % ri, T,
                                  (0.0, ws_y + ws_h * 0.5 + 0.12, ws_z + rz_o),
                                  (ws_hw * 2.08, ws_h * 1.06, 0.34),
                                  hull_mat, chamfer=0.54, bevel=0.05)
            kit.box(parts, 'freighter.ws-clerestory', H,
                    (0.0, ws_y + ws_h + 0.34, ws_z),
                    (ws_hw * 0.92, 0.68, ws_len * 0.72),
                    hull_mat, bevel=0.06, segments=segs)
            for sign, side in ((-1.0, 'port'), (1.0, 'stbd')):
                hw.recessed_window_bank(
                    parts, glow, 'freighter.ws-win.%s' % side,
                    (sign * (ws_hw + 0.02), ws_y + ws_h * 0.52, ws_z),
                    count=8, spacing=sf.PORT_SPACING * 1.4,
                    face='x' if sign > 0 else '-x',
                    hull_mat=hull_mat, glow_mat=glow_mat,
                    detail=detail, pane_w=0.26, pane_h=0.18)

    # ── 4. Smooth pressurized ventral water tanks & ranked cargo pods ────────
    # Water cisterns: smooth cylinders with domed ends & barn-red straps
    # (replaces lumpy 12-segment spheres!)
    tank_zs_all = (-15.2, -5.8, -1.6, 11.2)
    tank_zs = tank_zs_all if detail >= 2 else ((-5.8, 11.2) if detail == 1 else (-3.6,))
    for ti, tz in enumerate(tank_zs):
        s_bot = sf.bottom_y(st, tz, 0.0)
        for sign, side in ((-1.0, 'port'), (1.0, 'stbd')):
            hw.underslung_tank(parts, 'freighter.water-tank.%s.%02d' % (side, ti),
                               (sign * 1.65, s_bot - 1.38, tz),
                               radius=1.55, length=4.60,
                               hull_mat=hull_mat, detail=detail,
                               tank_role=D, strap_role=H, straps=2)

    # Ranked cargo pods along both flanks of the homestead spine (three-tone!)
    pod_r = 1.26
    pod_len = 6.20
    pod_zs = (-19.2, -4.4, 11.6, 17.6)
    pod_v = 16 if detail >= 3 else (12 if detail == 2 else 10)
    for pi, pz in enumerate(pod_zs):
        if detail == 0 and pi in (0, 3):
            continue
        sx = sf.flank_x(st, pz, 0.0)
        for sign, side in ((-1.0, 'port'), (1.0, 'stbd')):
            pcx = sign * (sx + pod_r * 0.85)
            prole = A if (pi + (0 if sign < 0 else 1)) % 3 == 1 else D
            kit.cyl(parts, 'freighter.cargo-pod.%s.%02d' % (side, pi), prole,
                    (pcx, 0.0, pz), pod_r, pod_len, hull_mat,
                    rotation=sf.CYL_ALONG_Z, vertices=pod_v)
            if detail >= 1:
                # Structural strapping rings & twin mounting cross-beams
                for si, sz_o in enumerate((-pod_len * 0.30, pod_len * 0.30)):
                    kit.cyl(parts, 'freighter.pod-band.%s.%02d.%d' % (side, pi, si),
                            H, (pcx, 0.0, pz + sz_o),
                            pod_r * 1.07, 0.36, hull_mat,
                            rotation=sf.CYL_ALONG_Z, vertices=pod_v)
                    kit.strut(parts, 'freighter.pod-strut.%s.%02d.%d' % (side, pi, si),
                              T,
                              (sign * (sx - 0.30), 0.0, pz + sz_o),
                              (pcx, 0.0, pz + sz_o),
                              hull_mat, radius=0.32, vertices=8)

    # ── 5. Family-craft dock bay, open cargo bay & spine fittings (detail 1+)
    if detail >= 1:
        # Family-craft dock bay recessed into port flank of bow tug (§21 G5)
        dock_z = -31.8
        dock_hw = 1.65
        dock_hh = 1.45
        dock_len = 4.90
        bay_cx = -(bow_hw - 0.35)
        kit.box(parts, 'freighter.craft-dock.well', kit.ROLE_RECESS,
                (bay_cx, bow_cy, dock_z),
                (dock_hw * 1.6, dock_hh * 1.8, dock_len), hull_mat)
        # Beveled gantry rim around dock bay
        kit.box(parts, 'freighter.craft-dock.lip-top', T,
                (-(bow_hw + 0.08), bow_cy + dock_hh * 0.92, dock_z),
                (0.55, 0.34, dock_len + 0.50), hull_mat, bevel=0.05, segments=segs)
        kit.box(parts, 'freighter.craft-dock.lip-bot', T,
                (-(bow_hw + 0.08), bow_cy - dock_hh * 0.92, dock_z),
                (0.55, 0.34, dock_len + 0.50), hull_mat, bevel=0.05, segments=segs)
        # Sculpted family runabout nested inside the dock bay
        kit.chamfer_block(parts, 'freighter.craft-dock.runabout', D,
                          (bay_cx - 0.30, bow_cy - 0.20, dock_z),
                          (1.20, 0.82, 3.10), hull_mat,
                          chamfer=0.22, bevel=0.04)
        if detail >= 2:
            rw = kit.box(glow, 'freighter.craft-dock.runabout-win', kit.ROLE_RECESS,
                         (bay_cx - 0.82, bow_cy + 0.02, dock_z - 0.65),
                         (0.18, 0.24, 0.68), glow_mat)
            hw.glow_tag(rw)

        # Open midship cargo bay on spine roof aft of aft drum (§21 G5)
        cb_z = 11.4
        cb_hw = 2.45
        cb_h = 1.65
        cb_len = 5.40
        sp_top = sf.top_y(st, cb_z, 0.0)
        kit.box(parts, 'freighter.cargo-bay.well', kit.ROLE_RECESS,
                (0.0, sp_top + 0.15, cb_z),
                (cb_hw * 2.0, cb_h, cb_len), hull_mat)
        for ci, (cx_o, crole) in enumerate(((-0.92, D), (0.92, A))):
            kit.box(parts, 'freighter.cargo-bay.box.%d' % ci, crole,
                    (cx_o, sp_top + 0.42, cb_z),
                    (1.55, 1.32, 4.10), hull_mat, bevel=0.08, segments=segs)

        # Structural zone bulkhead collars along the spine
        for cname, cz, crole in (
            ('bow-mid', -23.4, T),
            ('mid-aft',  14.8, T),
        ):
            hw.bulkhead_collar(parts, 'freighter.collar.%s' % cname, st, cz,
                               depth=0.68, proud=0.26, hull_mat=hull_mat,
                               detail=detail, role=crole)

    # ── 6. Human-scale lockers, rescue hatch, rails & warm windows (detail 2+)
    if detail >= 2:
        # Starboard rescue airlock on bow tug
        kit.rescue_hatch(parts, glow, 'freighter.bow-rescue-hatch',
                         (bow_hw - sf.AIRLOCK[0] * 0.45, bow_cy, bow_z - 2.40),
                         hull_mat, glow_mat, sf.AIRLOCK, face='x')

        # Clamp-on beveled supply lockers along spine flanks
        for li, lz in enumerate((-20.4, -1.6, 15.6)):
            for sign, side in ((-1.0, 'port'), (1.0, 'stbd')):
                fx = sf.flank_x(st, lz, -0.35)
                lx = sign * (fx + 0.35 + sf.SUPPLY_LOCKER[0] * 0.5)
                hw.supply_locker(parts, 'freighter.locker.%s.%02d' % (side, li),
                                 (lx, -0.35, lz), sign, fx,
                                 hull_mat, detail, role=A if li % 2 == 0 else D)

        # Spine catwalk handrails
        for rz, rlen, np in ((-25.8, 4.2, 4), (16.4, 5.2, 5)):
            for sign, side in ((-1.0, 'port'), (1.0, 'stbd')):
                rx = sf.flat_half(st, rz) * 0.80
                kit.handrail(parts, 'freighter.rail.%s.%d' % (side, abs(int(rz))),
                             (sign * rx, sf.top_y(st, rz, rx) - 0.08, rz),
                             hull_mat, length=rlen, axis='z', posts=np)

        # ── Orderly Repeated Warm Residential Drum Window Galleries ──────────
        # Primary Freighter scale cue: human-scale windows at constant pitch
        # organized in clean longitudinal deck galleries around each drum!
        n_angles = 8 if detail >= 3 else 6
        n_z_bay = 6 if detail >= 3 else 3
        for di, dz in enumerate(drum_zs):
            # Two axial bays per drum (fore & aft of center structural ring)
            for bi, bz_ctr in enumerate((dz - drum_depth * 0.21,
                                         dz + drum_depth * 0.21)):
                bay_span = drum_depth * 0.28
                for ai in range(n_angles):
                    ang = 2.0 * math.pi * ai / float(n_angles)
                    ca, sa = math.cos(ang), math.sin(ang)
                    # Skip top angle where dorsal greenhouse barrel cuts drum
                    if sa > 0.82:
                        continue
                    wx = (drum_r - 0.04) * ca
                    wy = (drum_r - 0.04) * sa
                    # Dark recessed gallery track running along the bay
                    t_sx = 0.26 if abs(ca) >= abs(sa) else 0.42
                    t_sy = 0.42 if abs(ca) >= abs(sa) else 0.26
                    kit.box(parts, 'freighter.drum-gal.%d.%d.%d' % (di, bi, ai),
                            kit.ROLE_RECESS, (wx, wy, bz_ctr),
                            (t_sx, t_sy, bay_span + 0.18), hull_mat)
                    # Individual human-scale glowing residential panes
                    px_s = 0.14 if abs(ca) >= abs(sa) else 0.24
                    py_s = 0.24 if abs(ca) >= abs(sa) else 0.14
                    for zi in range(n_z_bay):
                        frac = -0.5 + zi / float(max(n_z_bay - 1, 1)) if n_z_bay > 1 else 0.0
                        wz = bz_ctr + frac * bay_span
                        p = kit.box(glow,
                                    'freighter.drum-win.%d.%d.%d.%d' % (di, bi, ai, zi),
                                    kit.ROLE_RECESS,
                                    ((drum_r + 0.04) * ca, (drum_r + 0.04) * sa, wz),
                                    (px_s, py_s, 0.20), glow_mat)
                        hw.glow_tag(p)

        # Spine flank residential window banks (between drums & forward/aft)
        for sign, side in ((-1.0, 'port'), (1.0, 'stbd')):
            for wi, wz in enumerate((-26.2, -3.6, 15.2)):
                fx = sf.flank_x(st, wz, 0.45)
                if fx > 1.0:
                    hw.recessed_window_bank(
                        parts, glow, 'freighter.spine-win.%s.%d' % (side, wi),
                        (sign * (fx + 0.02), 0.45, wz),
                        count=8 if detail >= 3 else 4,
                        spacing=sf.PORT_SPACING * 1.45,
                        face='x' if sign > 0 else '-x',
                        hull_mat=hull_mat, glow_mat=glow_mat,
                        detail=detail, pane_w=0.22, pane_h=0.16)

        # Navigation marker beacons along the spine
        for sign, side in ((-1.0, 'port'), (1.0, 'stbd')):
            for mz, mtag in ((-34.8, 'bow'), (-19.2, 'fwd'), (16.8, 'aft')):
                my = 0.25 if mz > -28 else bow_cy
                mx = (bow_hw if mz < -24 else sf.flank_x(st, mz, my)) + 0.14
                kit.box(parts, 'freighter.nav-well.%s.%s' % (mtag, side),
                        kit.ROLE_RECESS,
                        (sign * (mx - 0.08), my, mz),
                        (0.24, 0.24, 0.26), hull_mat)
                nl = kit.box(glow, 'freighter.navigation-light.%s.%s' % (mtag, side),
                             kit.ROLE_RECESS,
                             (sign * mx, my, mz), (0.14, 0.14, 0.12), glow_mat)
                hw.glow_tag(nl)

    # ── 7. Open sound frame, radiation shield & 8 hollow glowing stern drives ─
    hw.sound_frame(parts, 'freighter.frame',
                   z0=truss_z0, z1=truss_z1,
                   frame_x=1.28, frame_y=1.02, center_y=0.0,
                   spar_r=0.34, hull_mat=hull_mat, detail=detail,
                   hoops=2, asym_brace=True, tank_r=0.0)

    # Stern drive block with annular radiation shield, broad swept flat
    # radiators & 8 hollow torus-bezeled glowing amber nozzles (4x2)
    hw.drive_block(parts, glow, 'freighter.drive',
                   loc=(0.0, 0.0, drive_z),
                   half_w=drive_hw, half_h=drive_hh, length=drive_len,
                   nozzles=8, hull_mat=hull_mat, glow_mat=glow_mat,
                   detail=detail,
                   rad_span=2.85, rad_len=10.8, rad_t=0.40,
                   shield_r=4.15, accent_patch=True)
