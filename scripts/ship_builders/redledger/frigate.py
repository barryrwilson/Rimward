"""Red Ledger Frigate — CLAN COMMAND SHIP (Pass C overhaul).

Bible §4.4: "A long raiding command vessel whose forward third is dedicated to
pursuit and boarding, middle to weapons and command, and stern to captured
drives. Use disciplined red tally bands to unify mismatched parts."

Direct hero adaptation of docs/FactionExamples/04-red-ledger-ship.png:
  - Sleek sloped beveled dark-iron hull sweeping continuously from an armored
    prow snout through an arched broadside citadel into a massive chunky
    octagonal stern drive cowling (eliminating old stacked wedding-cake boxes
    and pixel-confetti plate quilts).
  - Forward third (Pursuit & Boarding): massive double-deck forked boarding
    mandible jaws with circular hinge drums, cross-bracing, serrated claws,
    central glowing-throat breaching tube, ventral skeletal salvage boom,
    forward reverse-thrust braking blocks, and caged flank transfer locks.
  - Middle third (Weapons & Command): low-slung stepped beveled armored command
    superstructure with recessed warm-amber viewport slits & twin comms masts,
    captured Veridian Combine donor sensor head on forward brow, armored flank
    prize-vault pods, recessed circular midship docking drums, starboard open
    prize-craft dock cradle, port mobile counting house, twin dorsal turrets,
    and recessed warm-amber under-deck mechanical galleries.
  - Disciplined wrapped dried-red + tarnished-copper vertical tally bands
    unifying the sloped prow, flank vault pods, and aft waist.
  - Stern third (Captured Drives): chunky chamfered octagonal stern drive
    cowling (6 hollow glowing amber nozzles) plus asymmetric offset port/stbd
    auxiliary captured drive pods (2+2 nozzles), lashed Freehold Compact
    habitation drum under port keel, and beveled radiator armor wings.
"""
import math
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
import ship_kit as kit
from . import surface as sf
from . import hardware as hw
from . import salvage as sv
from . import donors as dn


def _frigate_stations(l, b, h):
    """Sleek sloped predatory clan command hull stations (z ≈ -12.48 .. +11.68)."""
    return [
        # Bow third: sloped beveled armored snout rising smoothly to shoulders
        sf.hard_section(-l * 0.390, b * 0.105, h * 0.145, -h * 0.08, k=0.28),
        sf.hard_section(-l * 0.330, b * 0.165, h * 0.220, -h * 0.04, k=0.28),
        sf.hard_section(-l * 0.255, b * 0.225, h * 0.295,  0.00,     k=0.26),
        sf.hard_section(-l * 0.175, b * 0.268, h * 0.355,  h * 0.03, k=0.24),
        # Mid third: broad armored command hull & weapon gallery
        sf.hard_section(-l * 0.165, b * 0.292, h * 0.388,  h * 0.04, k=0.24),
        sf.hard_section(-l * 0.050, b * 0.312, h * 0.415,  h * 0.05, k=0.24),
        sf.hard_section( l * 0.085, b * 0.312, h * 0.412,  h * 0.04, k=0.24),
        sf.hard_section( l * 0.215, b * 0.295, h * 0.385,  h * 0.02, k=0.22),
        # Stern waist: slightly narrowed captured engineering neck into giant cowling
        sf.hard_section( l * 0.225, b * 0.265, h * 0.355,  h * 0.00, k=0.24),
        sf.hard_section( l * 0.320, b * 0.255, h * 0.340, -h * 0.01, k=0.26),
        sf.hard_section( l * 0.365, b * 0.248, h * 0.330, -h * 0.01, k=0.28),
    ]


def build_frigate(parts, glow, l, b, h, hull_mat, glow_mat, detail):
    """Build the Pass C Red Ledger Clan Command Ship (frigate class)."""
    H = kit.ROLE_HULL
    A = kit.ROLE_ARMOUR
    T = kit.ROLE_TRIM
    R = kit.ROLE_RECESS

    st = _frigate_stations(l, b, h)
    segs = 2 if detail >= 3 else 1
    c_verts = 18 if detail >= 3 else (14 if detail == 2 else 10)

    z_nose = -l * 0.390       # -12.48
    z_bow_s = -l * 0.170      # -5.44   bow/mid seam
    z_mid_s = l * 0.220       # +7.04   mid/stern seam
    z_waist = l * 0.365       # +11.68  octagonal cowling mount

    # ── 1. Primary lofted hull + beveled dorsal armor spine & deep keel ────
    kit.hull_loft(parts, 'frigate.hull', H, st, hull_mat)

    # Continuous sloped dorsal armor spine cap & deep armored keel rib
    kit.taper_block(parts, 'frigate.dorsal-cap', H,
                    (0.0, sf.top_y(st, 0.0, 0.0) + 0.08, -l * 0.01),
                    (b * 0.34, 0.72, l * 0.44), hull_mat,
                    front=(0.68, 0.58), back=(0.88, 0.85), bevel=0.10)
    kit.box(parts, 'frigate.keel.spine', A,
            (0.0, sf.bottom_y(st, 0.0, 0.0) - 0.12, l * 0.02),
            (b * 0.24, 0.68, l * 0.58), hull_mat, bevel=0.08, segments=segs)

    if detail < 1:
        return

    # ── 2. FORWARD THIRD: SIGNATURE DOUBLE-DECK FORKED BOARDING JAWS ───────
    # Directly inspired by docs/FactionExamples/04-red-ledger-ship.png
    hw.boarding_jaws(
        parts, glow, 'frigate.jaws',
        root_z=z_nose + 2.20,       # -10.28 deeply rooted in bow cheeks
        tip_z=-l * 0.515,           # -16.48 stbd tip; port extends to -17.08
        half_span=b * 0.145,
        y_mid=-h * 0.10,
        jaw_height=h * 0.26,
        beam_thick=0.42,
        hull_mat=hull_mat, glow_mat=glow_mat, detail=detail,
        asym=0.60, lower_chord=True, red_stripes=True)

    # Armored bow glacis brow overhanging the jaw hinge throat
    kit.taper_block(parts, 'frigate.bow-brow', A,
                    (0.0, sf.top_y(st, -l * 0.35, 0.0) + 0.10, -l * 0.34),
                    (b * 0.26, 0.56, 3.60), hull_mat,
                    front=(0.62, 0.55), back=(1.0, 1.0), bevel=0.07)

    # Central armored breaching tube tucked between the forked boarding jaws
    hw.breach_tube(
        parts, glow, 'frigate.breach',
        z0=z_nose - 2.10,           # -14.58 glowing mouth inside the fork
        z1=z_nose + 1.80,
        mat=hull_mat, glow_mat=glow_mat,
        radius=0.78, detail=detail, y_offset=-h * 0.10)

    # Ventral skeletal salvage boom below the bow keel (length ≈ 6.8 u >= 15%)
    boom_root_z = -l * 0.245
    boom_tip_z = -l * 0.455
    sv.salvage_boom(
        parts, glow, 'frigate.boom',
        root=(0.0, sf.bottom_y(st, boom_root_z, 0.0) + 0.32, boom_root_z),
        tip=(0.0, sf.bottom_y(st, z_nose, 0.0) - 1.35, boom_tip_z),
        mat=hull_mat, glow_mat=glow_mat,
        radius=0.115, jaw=1.05, detail=detail, bays=5)

    # Forward-facing reverse-thrust braking blocks on bow cheeks
    z_rev = -l * 0.235
    fx_rev = sf.flank_x(st, z_rev, h * 0.04)
    for sign, stag in ((-1.0, 'port'), (1.0, 'stbd')):
        hw.reverse_block(
            parts, glow, 'frigate.reverse.' + stag,
            (sign * (fx_rev + 0.26), h * 0.04, z_rev),
            hull_mat, glow_mat, (1.15, 1.05, 2.55), detail=detail)

    # Forward flank caged transfer locks + swept grapple arms
    if detail >= 2:
        for sign, stag, z_lk in ((-1.0, 'port', -l * 0.29), (1.0, 'stbd', -l * 0.27)):
            fx_lk = sf.flank_x(st, z_lk, -h * 0.06)
            hw.transfer_lock(parts, glow, 'frigate.lock.' + stag,
                             (sign * (fx_lk + 0.22), -h * 0.06, z_lk),
                             hull_mat, glow_mat, (0.95, 0.95, 2.05),
                             detail=detail)
        for sign, stag, rz, tz in (
            (-1.0, 'port', -l * 0.19, -l * 0.34),
            ( 1.0, 'stbd', -l * 0.18, -l * 0.31),
        ):
            fx_g = sf.flank_x(st, rz, -h * 0.14)
            hw.grapple_arm(parts, glow, 'frigate.grapple.' + stag,
                           (sign * (fx_g - 0.35), -h * 0.14, rz),
                           (sign * (fx_g + 0.95), -h * 0.28, tz),
                           hull_mat, glow_mat, radius=0.14, jaw=0.88,
                           detail=detail)

    # ── 3. Butt-welded zone capture collars ────────────────────────────────
    for z_s, stag, ribs in ((z_bow_s, 'bow-seam', 8), (z_mid_s, 'stern-seam', 8)):
        hw_s, hh_s, yo_s, ch_s = sf.section(st, z_s)
        hw.capture_collar(parts, 'frigate.' + stag, hw_s, hh_s, yo_s, ch_s,
                          z_s, hull_mat, depth=0.58, ribs=ribs, detail=detail)

    # ── 4. MIDDLE THIRD: STREAMLINED ARMORED COMMAND CITADEL & WEAPONS ─────
    # Low-slung, sculpted two-tier command citadel (aft-of-midship, concept art!)
    z_cit = l * 0.095
    ty_cit = sf.top_y(st, z_cit, 0.0)
    hw.armored_bridge(
        parts, glow, 'frigate.citadel',
        (0.0, ty_cit - 0.08, z_cit),
        width=b * 0.36, height=h * 0.30, length=l * 0.24,
        hull_mat=hull_mat, glow_mat=glow_mat, detail=detail,
        tiers=2, antennas=True)

    # Captured Veridian Combine donor sensor head strapped to citadel brow
    if detail >= 2:
        z_vh = z_cit - l * 0.125
        vh_x = b * 0.06
        ty_vh = sf.top_y(st, z_vh, vh_x) + 0.55
        vh_sz = (0.96, 0.72, 1.38)
        dn.donor_veridian_head(parts, glow, 'frigate.donor-veridian',
                               (vh_x, ty_vh, z_vh), hull_mat, glow_mat,
                               vh_sz, detail)
        for wz, wtag in ((z_vh - 0.36, 'fwd'), (z_vh + 0.36, 'aft')):
            dn.weld_strap(parts, 'frigate.veridian-strap.' + wtag,
                          (vh_x, ty_vh + vh_sz[1] * 0.48, wz),
                          hull_mat, (1.12, 0.09, 0.20), bolts=4, detail=detail)

    # Twin heavy dorsal armored gun barbettes (forward & aft of citadel)
    for tx, tz, ttag in ((0.0, -l * 0.075, 'fwd'), (0.0, l * 0.255, 'aft')):
        ty_t = sf.top_y(st, tz, tx)
        hw.armored_turret(parts, glow, 'frigate.turret.' + ttag,
                          (tx, ty_t - 0.05, tz),
                          radius=0.82, height=1.02,
                          hull_mat=hull_mat, glow_mat=glow_mat,
                          detail=detail, barrels=2)

    # Concealed shoulder weapon shutter wells (4 total)
    if detail >= 2:
        for sx, sz, wtag in (
            (-b * 0.16, -l * 0.11, 'fwd-p'),
            ( b * 0.16, -l * 0.11, 'fwd-s'),
            (-b * 0.17,  l * 0.02, 'mid-p'),
            ( b * 0.17,  l * 0.02, 'mid-s'),
        ):
            ty_w = sf.top_y(st, sz, sx)
            hw.shutter_well(parts, 'frigate.shutter.' + wtag,
                            (sx, ty_w - 0.05, sz), hull_mat,
                            (1.05, 0.28, 1.95), plates=4, open_frac=0.0,
                            detail=detail)

    # Circular recessed midship mechanical port drums on both flanks (concept art!)
    if detail >= 2:
        z_port = l * 0.055
        y_port = h * 0.04
        fx_p = sf.flank_x(st, z_port, y_port)
        for sign, stag in ((-1.0, 'port'), (1.0, 'stbd')):
            kit.cyl(parts, 'frigate.midport.rim.' + stag, A,
                    (sign * (fx_p + 0.04), y_port, z_port),
                    1.15, 0.44, hull_mat, rotation=sf.CYL_ALONG_X,
                    vertices=c_verts)
            kit.cyl(parts, 'frigate.midport.bore.' + stag, R,
                    (sign * (fx_p + 0.14), y_port, z_port),
                    0.82, 0.34, hull_mat, rotation=sf.CYL_ALONG_X,
                    vertices=c_verts)
            kit.torus(parts, 'frigate.midport.ring.' + stag, T,
                      (sign * (fx_p + 0.24), y_port, z_port),
                      0.96, 0.14, hull_mat, rotation=sf.CYL_ALONG_X)

    # Heavy armored flank prize-vault sponsons (directly from concept art!)
    z_pod = l * 0.165
    fx_pod = sf.flank_x(st, z_pod, 0.15)
    for sign, stag, p_len in ((-1.0, 'port', 4.6), (1.0, 'stbd', 4.1)):
        hw.vault_block(parts, glow, 'frigate.flank-vault.' + stag,
                       (sign * (fx_pod + 0.56), 0.15, z_pod),
                       hull_mat, glow_mat, (1.72, 2.35, p_len),
                       detail=detail, pads=4)
        # Wrapped dried-red & copper tally stripes right on the flank vault pod!
        if detail >= 2:
            for ti, (trole, tz_off, tw) in enumerate((
                (kit.ROLE_ACCENT, -0.55, 0.52),
                (kit.ROLE_TRIM,    0.05, 0.26),
                (kit.ROLE_ACCENT,  0.55, 0.42),
            )):
                kit.box(parts, 'frigate.pod-tally.%s.%d' % (stag, ti), trole,
                        (sign * (fx_pod + 1.38), 0.15, z_pod + tz_off),
                        (0.18, 1.98, tw), hull_mat, bevel=0.02, segments=1)

    # Port mobile counting house & starboard open prize-craft dock bay
    z_ch = -l * 0.015
    ty_ch = sf.top_y(st, z_ch, -b * 0.14)
    hw.counting_house(parts, glow, 'frigate.counting-house',
                      (-b * 0.14, ty_ch + 0.62, z_ch), hull_mat, glow_mat,
                      (1.65, 1.35, 2.65), detail=detail)

    # Starboard open prize-craft dock bay holding a clamped escort craft
    z_bay = -l * 0.015
    bx_bay = b * 0.16
    ty_bay = sf.top_y(st, z_bay, bx_bay)
    for cz_off, ctag in ((-0.85, 'fwd'), (0.85, 'aft')):
        hw.clamp_pad(parts, 'frigate.prize-clamp.' + ctag,
                     (bx_bay, ty_bay + 0.08, z_bay + cz_off), hull_mat,
                     (1.05, 0.24, 0.55), teeth=3, detail=detail)
    # Captured prize craft hull clamped into the open bay
    kit.taper_block(parts, 'frigate.prize-craft', A,
                    (bx_bay, ty_bay + 0.54, z_bay),
                    (1.15, 0.72, 3.25), hull_mat,
                    front=(0.32, 0.42), back=(0.86, 0.88), bevel=0.06)

    # ── 5. Beveled armor strakes, wrapped tally bands & amber work galleries
    sv.armor_strakes(parts, 'frigate.strake.bow', st, sf,
                     z_nose + 0.90, z_bow_s - 0.50, hull_mat, detail,
                     n_panels=4, side='both', proud=0.12)
    sv.armor_strakes(parts, 'frigate.strake.mid', st, sf,
                     z_bow_s + 0.65, z_mid_s - 0.65, hull_mat, detail,
                     n_panels=6, side='both', proud=0.14)
    sv.dorsal_armor_strakes(parts, 'frigate.keel.plates', st, sf,
                            z_bow_s + 0.80, z_mid_s - 0.80, hull_mat, detail,
                            n_panels=5, proud=0.12, width_frac=0.70,
                            underside=True)

    # DISCIPLINED WRAPPED DRIED-RED + TARNISHED-COPPER TALLY BANDS (concept art!)
    # Primary bold wrap across the forward sloped shoulder (the concept art focal mark!)
    sv.wrapped_tally_band(parts, 'frigate.tally.prow', st, sf,
                          z_center=-l * 0.215, band_len=2.65,
                          mat=hull_mat, detail=detail, side='both',
                          red_strokes=3, copper_strokes=3,
                          proud=0.15, wrap_deck=True)
    # Secondary asymmetric wrap across forward-mid flanks
    sv.wrapped_tally_band(parts, 'frigate.tally.mid', st, sf,
                          z_center=-l * 0.055, band_len=1.95,
                          mat=hull_mat, detail=detail, side='both',
                          red_strokes=2, copper_strokes=2,
                          proud=0.15, wrap_deck=False)
    # Aft zone unification wrap before stern drive block
    if detail >= 2:
        sv.wrapped_tally_band(parts, 'frigate.tally.stern', st, sf,
                              z_center=l * 0.265, band_len=1.65,
                              mat=hull_mat, detail=detail, side='stbd',
                              red_strokes=2, copper_strokes=2,
                              proud=0.14, wrap_deck=True)

    # Recessed warm-amber under-deck & lower-flank mechanical galleries (concept art!)
    for face, ftag in (('x', 'stbd'), ('-x', 'port')):
        hw.recessed_amber_gallery(
            parts, glow, 'frigate.gallery.low.' + ftag,
            0.0, -h * 0.18, z_bow_s + 0.80, z_mid_s - 0.80,
            height=0.68, face=face, hull_mat=hull_mat, glow_mat=glow_mat,
            detail=detail, bays=8,
            surf=(lambda z, yy, s=(1.0 if face == 'x' else -1.0):
                  s * sf.flank_x(st, z, yy)))
        if detail >= 3:
            hw.recessed_amber_gallery(
                parts, glow, 'frigate.gallery.bow.' + ftag,
                0.0, -h * 0.10, -l * 0.33, z_bow_s - 0.65,
                height=0.46, face=face, hull_mat=hull_mat, glow_mat=glow_mat,
                detail=detail, bays=4,
                surf=(lambda z, yy, s=(1.0 if face == 'x' else -1.0):
                      s * sf.flank_x(st, z, yy)))

    # ── 6. STERN THIRD: CHUNKY OCTAGONAL DRIVE COWLING + CAPTURED PODS ─────
    # Massive chunky octagonal stern drive cowling directly from concept art!
    # Transom at z ≈ +15.85, nozzle mouths at z ≈ +16.45 (aligned to RIMWARD_ENGINE_GLOW = +15.04)
    hw.octagonal_drive_cowling(
        parts, glow, 'frigate.drive.main',
        loc=(0.0, -h * 0.01, z_waist + 1.85),
        half_w=b * 0.305, half_h=h * 0.385, length=4.65,
        nozzles=6, hull_mat=hull_mat, glow_mat=glow_mat, detail=detail,
        collar_role=A, use_torus=True)

    # Deliberately asymmetric captured auxiliary drive pods flanking stern waist
    hw.captured_drive(parts, glow, 'frigate.drive.port-aux',
                      (-b * 0.295, -h * 0.12, z_mid_s + 3.25),
                      hull_mat, glow_mat, radius=1.08, depth=3.45,
                      nozzles=2, detail=detail, use_torus=True)
    hw.captured_drive(parts, glow, 'frigate.drive.stbd-aux',
                      (b * 0.285, h * 0.12, z_mid_s + 2.55),
                      hull_mat, glow_mat, radius=0.92, depth=3.05,
                      nozzles=2, detail=detail, use_torus=True)

    # Captured Freehold Compact habitation drum lashed beneath port stern keel
    if detail >= 2:
        z_dr = l * 0.275
        dr_x = -b * 0.12
        by_dr = sf.bottom_y(st, z_dr, dr_x)
        dr_sz = (1.85, 1.55, 3.25)
        dn.donor_freehold_drum(parts, glow, 'frigate.donor-freehold',
                               (dr_x, by_dr - 0.36, z_dr),
                               hull_mat, glow_mat, dr_sz, detail)
        for wz, wtag in ((z_dr - 1.05, 'fwd'), (z_dr + 1.05, 'aft')):
            dn.weld_strap(parts, 'frigate.drum-strap.' + wtag,
                          (dr_x, by_dr - 0.12, wz),
                          hull_mat, (2.05, 0.12, 0.26), bolts=4, detail=detail)

    # Twin beveled armored stern radiator wings
    if detail >= 2:
        hw.radiator_panel(parts, 'frigate.rad.port',
                          (-b * 0.35, h * 0.18, z_waist + 2.05),
                          hull_mat, (0.42, 2.65, 3.80), detail=detail)
        hw.radiator_panel(parts, 'frigate.rad.stbd',
                          (b * 0.34, -h * 0.16, z_waist + 1.55),
                          hull_mat, (0.38, 2.35, 3.45), detail=detail)
