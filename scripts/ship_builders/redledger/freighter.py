"""Red Ledger Freighter — TRIBUTE BARGE (Pass C overhaul).

Bible §4.4: "A massive armored haulage spine bearing seized containers, ransom
vaults, docked prize craft, and mobile counting-house modules. It should look
profitable enough to defend and too broad and irregular for an internal dock."

Pass C design & vertex-budget optimization:
  - Eliminates the old 41,784-triangle micro-box plate_quilt confetti (which
    bloated freighter to 110,560 verts) and giant flat cardboard side slabs,
    delivering crisp beveled multi-segment industrial architecture under half
    the vertex budget with dramatically sharper silhouette and detail.
  - Zone 1 (Bow Tug, z ≈ -37 .. -21): raised armored predatory command tug
    with tapered wedge ram, double-deck forked boarding mandible jaws, ventral
    skeletal salvage boom, stepped armored bridge tower, captured Veridian
    sensor head, wrapped dried-red/copper tally band, and heavy capture collar.
  - Zone 2 (Haulage Spine, z ≈ -21 .. +20): deep beveled multi-zone haulage
    spine carrying modular ribbed seized container racks (flank & dorsal),
    three sculptural beveled ransom vaults, two offset mobile counting-house
    modules (port-forward vs stbd-aft), two open prize-craft dock cradles with
    captured escort hulls, lashed Freehold habitation drum + Gilded Chain scale
    panel donors, defensive dorsal turrets, recessed warm-amber service
    galleries, and disciplined wrapped dried-red + copper tally bands.
  - Zone 3 (Drive Block, z ≈ +20 .. +40): heavy stern engineering block feeding
    two massive deliberately asymmetric octagonal captured drive cowlings
    (4+4 = 8 huge hollow glowing amber nozzles aligned to RIMWARD_ENGINE_GLOW),
    flanked by four beveled armored radiator wings.
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
import ship_kit as kit
from . import surface as sf
from . import hardware as hw
from . import salvage as sv
from . import donors as dn


def _freighter_stations(l, b, h):
    """Three-zone armored tribute-barge hull stations (z = -36.5 .. +31.5)."""
    _ = (l, b, h)
    return [
        # ── Zone 1: Raised armored command tug (z -36.5 .. -22.0) ──────────
        sf.hard_section(-36.5,  3.2, 3.0,  1.0, k=0.26),
        sf.hard_section(-33.5,  6.2, 5.2,  1.0, k=0.24),
        sf.hard_section(-29.0,  7.6, 6.2,  1.0, k=0.22),
        sf.hard_section(-22.5,  7.8, 6.2,  1.0, k=0.22),
        # ── Zone 2: Massive armored haulage spine (z -21.0 .. +20.0) ───────
        sf.hard_section(-21.0, 10.6, 5.4,  0.0, k=0.24),
        sf.hard_section(-12.0, 10.8, 5.5,  0.0, k=0.24),
        sf.hard_section( -6.5, 10.4, 5.4,  0.0, k=0.18),   # welded capture B
        sf.hard_section(  6.5, 10.4, 5.4,  0.0, k=0.18),
        sf.hard_section( 12.0, 10.8, 5.5,  0.0, k=0.24),   # welded capture C
        sf.hard_section( 20.0, 10.6, 5.4,  0.0, k=0.22),
        # ── Zone 3: Stern engineering neck (z +21.0 .. +31.5) ──────────────
        sf.hard_section( 21.0,  9.6, 5.6, -0.2, k=0.22),
        sf.hard_section( 27.0,  9.2, 5.6, -0.2, k=0.24),
        sf.hard_section( 31.5,  8.6, 5.4, -0.2, k=0.26),
    ]


def build_freighter(parts, glow, l, b, h, hull_mat, glow_mat, detail):
    """Build the Pass C Red Ledger Tribute Barge (freighter class)."""
    H = kit.ROLE_HULL
    A = kit.ROLE_ARMOUR
    ACC = kit.ROLE_ACCENT

    st = _freighter_stations(l, b, h)
    segs = 2 if detail >= 3 else 1
    use_torus = detail >= 2

    z_tug_nose = -36.5
    z_tug_seam = -21.8
    z_mid_a = -6.5
    z_mid_b = 6.5
    z_aft_seam = 20.5
    z_eng_end = 31.5

    # ── 1. Primary lofted hull + continuous keel backbone (detail 0+) ──────
    kit.hull_loft(parts, 'freighter.hull', H, st, hull_mat)

    # Deep armored haulage keel spine (always present at lod3 for 2+ roles)
    kit.box(parts, 'freighter.keel.spine', A,
            (0.0, -5.6, 0.0), (11.2, 2.2, 54.0), hull_mat,
            bevel=0.22 if detail >= 2 else 0.08, segments=segs)

    # Compact forward tug wedge ram (detail 0+)
    hw.ram_prow(parts, 'freighter.tug-ram', -40.2, -35.0,
                3.4, 3.1, hull_mat, courses=2, detail=max(1, detail),
                y_offset=1.0)

    # Primary stern drive cowlings (always present at detail 0+ so lod3 reads right)
    # Starboard: heavier & further aft (transom z ≈ +39.4, nozzles ≈ +40.5)
    hw.octagonal_drive_cowling(
        parts, glow, 'freighter.drive.stbd',
        loc=(5.4, 0.2, z_eng_end + 3.4),
        half_w=4.4, half_h=4.2, length=8.8,
        nozzles=4 if detail >= 1 else 2,
        hull_mat=hull_mat, glow_mat=glow_mat, detail=max(1, detail),
        collar_role=A, use_torus=use_torus)
    # Port: broader, lower & further forward (deliberate captured asymmetry)
    hw.octagonal_drive_cowling(
        parts, glow, 'freighter.drive.port',
        loc=(-5.6, -0.7, z_eng_end + 1.8),
        half_w=4.7, half_h=3.9, length=8.2,
        nozzles=4 if detail >= 1 else 2,
        hull_mat=hull_mat, glow_mat=glow_mat, detail=max(1, detail),
        collar_role=A, use_torus=use_torus)
    # Central armored drive manifold locking both cowlings into stern spine
    kit.chamfer_block(parts, 'freighter.drive.bridge', H,
                      (0.0, -0.2, z_eng_end + 2.0),
                      (7.4, 7.2, 7.6), hull_mat, chamfer=1.4,
                      bevel=0.18 if detail >= 2 else 0.06)

    if detail < 1:
        return

    # ── 2. ZONE 1: BOW TUG MANDIBLE JAWS, SALVAGE BOOM & COMMAND TOWER ─────
    # Heavy double-deck tug boarding/docking jaws framing the tug ram
    hw.boarding_jaws(
        parts, glow, 'freighter.tug-jaws',
        root_z=-32.5,
        tip_z=-40.4,
        half_span=4.4,
        y_mid=0.4,
        jaw_height=3.6,
        beam_thick=0.72,
        hull_mat=hull_mat, glow_mat=glow_mat, detail=detail,
        asym=1.1, lower_chord=True, red_stripes=True)

    # Ventral skeletal salvage boom slung beneath the tug keel (~15.5 u ≈ 19%)
    sv.salvage_boom(
        parts, glow, 'freighter.boom',
        root=(0.0, sf.bottom_y(st, -25.0, 0.0) + 0.85, -25.0),
        tip=(0.0, sf.bottom_y(st, z_tug_nose, 0.0) - 5.2, -39.5),
        mat=hull_mat, glow_mat=glow_mat,
        radius=0.28, jaw=2.3, detail=detail, bays=5)

    # Stepped beveled tug command citadel overlooking the haulage spine
    ty_tug = sf.top_y(st, -27.5, 0.0)
    hw.armored_bridge(
        parts, glow, 'freighter.tug-bridge',
        (0.0, ty_tug - 0.25, -27.5),
        width=8.6, height=5.4, length=9.2,
        hull_mat=hull_mat, glow_mat=glow_mat, detail=detail,
        tiers=2, antennas=True)

    # Captured Veridian Combine donor sensor head strapped to tug stbd shoulder
    if detail >= 2:
        vh_loc = (4.8, sf.top_y(st, -31.5, 4.8) + 0.65, -31.5)
        dn.donor_veridian_head(parts, glow, 'freighter.donor-veridian',
                               vh_loc, hull_mat, glow_mat,
                               (2.2, 1.7, 3.0), detail)
        for wz, wtag in ((-32.5, 'fwd'), (-30.5, 'aft')):
            dn.weld_strap(parts, 'freighter.veridian-strap.' + wtag,
                          (4.8, vh_loc[1] + 0.85, wz),
                          hull_mat, (2.5, 0.16, 0.38), bolts=4, detail=detail)

    # ── 3. Heavy Butt-Welded Capture Collars across spine zones ────────────
    for z_s, stag, ribs in (
        (z_tug_seam, 'tug-collar', 8),
        (z_mid_a, 'mid-collar-a', 8),
        (z_mid_b, 'mid-collar-b', 8),
        (z_aft_seam, 'aft-collar', 8),
    ):
        hw_s, hh_s, yo_s, ch_s = sf.section(st, z_s)
        hw.capture_collar(parts, 'freighter.' + stag, hw_s, hh_s, yo_s, ch_s,
                          z_s, hull_mat, depth=1.25, ribs=ribs, detail=detail)

    # ── 4. ZONE 2: SEIZED CONTAINER RACKS (MODULAR, BEVELED, ZERO SLABS) ───
    # Flank sponsons carrying seized shipping containers in armored clamp racks
    # (Replaces old giant plain brown slabs — gives genuine industrial scale!)
    for sign, stag in ((-1.0, 'port'), (1.0, 'stbd')):
        # Forward flank container rack
        hw.seized_container_rack(
            parts, glow, 'freighter.flank-rack.fwd.' + stag,
            (sign * 11.4, -0.4, -12.8),
            (3.4, 5.8, 12.6), hull_mat, glow_mat, detail,
            count=4, accent_idx=(1 if sign < 0 else 2))
        # Aft flank container rack
        hw.seized_container_rack(
            parts, glow, 'freighter.flank-rack.aft.' + stag,
            (sign * 11.4, -0.4, 12.6),
            (3.4, 5.8, 12.6), hull_mat, glow_mat, detail,
            count=4, accent_idx=(2 if sign < 0 else 1))
        # Mid-flank armored structural crane bumper housing between racks
        kit.chamfer_block(parts, 'freighter.flank-bumper.' + stag, H,
                          (sign * 11.1, 0.0, 0.0),
                          (2.6, 6.4, 9.8), hull_mat, chamfer=0.65,
                          bevel=0.14 if detail >= 2 else 0.04)

    # Dorsal seized cargo container rows along outer spine walkways
    ty_sp = sf.top_y(st, 0.0, 0.0)
    hw.seized_container_rack(
        parts, glow, 'freighter.deck-rack.port-fwd',
        (-5.6, ty_sp + 1.55, -15.2), (4.6, 3.3, 8.8),
        hull_mat, glow_mat, detail, count=3, accent_idx=0)
    hw.seized_container_rack(
        parts, glow, 'freighter.deck-rack.stbd-aft',
        (5.6, ty_sp + 1.55, 14.8), (4.6, 3.3, 8.8),
        hull_mat, glow_mat, detail, count=3, accent_idx=2)

    # ── 5. THREE SCULPTURAL MODULAR RANSOM VAULTS ON HAULAGE SPINE ─────────
    hw.vault_block(parts, glow, 'freighter.vault-a',
                   (0.0, ty_sp + 2.35, -13.5), hull_mat, glow_mat,
                   (6.2, 4.6, 8.2), detail=detail, pads=4)
    hw.vault_block(parts, glow, 'freighter.vault-b',
                   (0.4, ty_sp + 2.05, 0.8), hull_mat, glow_mat,
                   (5.4, 4.0, 7.0), detail=detail, pads=4)
    hw.vault_block(parts, glow, 'freighter.vault-c',
                   (-0.6, ty_sp + 1.85, 13.8), hull_mat, glow_mat,
                   (4.8, 3.6, 6.2), detail=detail, pads=4)

    # ── 6. TWO OFFSET MOBILE COUNTING-HOUSE MODULES (ASYMMETRIC PAIRS) ─────
    # Port forward (z = -6.5) vs starboard aft (z = +7.5)
    hw.counting_house(parts, glow, 'freighter.counting.port',
                      (-5.8, ty_sp + 2.1, -6.5), hull_mat, glow_mat,
                      (4.6, 4.2, 6.8), detail=detail)
    hw.counting_house(parts, glow, 'freighter.counting.stbd',
                      (5.8, ty_sp + 2.1, 7.5), hull_mat, glow_mat,
                      (4.6, 4.2, 6.8), detail=detail)

    # ── 7. TWO OPEN PRIZE-CRAFT DOCK CRADLES HOLDING CAPTURED ESCORTS ──────
    # Starboard forward dock (z = -12.5) & port aft dock (z = +12.5)
    for px, pz, ptag, prow_r in (
        ( 6.0, -12.2, 'stbd-fwd', ACC),
        (-6.0,  12.5, 'port-aft', A),
    ):
        for cz_o, ctag in ((-2.4, 'f'), (2.4, 'a')):
            hw.clamp_pad(parts, 'freighter.dock-clamp.%s.%s' % (ptag, ctag),
                         (px, ty_sp + 0.35, pz + cz_o), hull_mat,
                         (3.6, 0.96, 1.45), teeth=3, detail=detail)
        # Docked captured escort craft sitting cleanly buried in the clamp pads
        kit.taper_block(parts, 'freighter.prize-hull.' + ptag, H,
                        (px, ty_sp + 1.55, pz),
                        (3.8, 2.2, 8.6), hull_mat,
                        front=(0.30, 0.42), back=(0.86, 0.88),
                        bevel=0.14 if detail >= 2 else 0.05)
        kit.box(parts, 'freighter.prize-mark.' + ptag, prow_r,
                (px, ty_sp + 2.35, pz - 0.6), (2.4, 0.75, 2.2), hull_mat,
                bevel=0.08 if detail >= 2 else 0.02, segments=1)

    # ── 8. CAPTURED DONOR PRIZES LASHED TO SPINE + DEFENSIVE TURRETS ───────
    if detail >= 2:
        # Donor 1: Freehold Compact habitation drum on port mid deck (z = +2.2)
        dr_loc = (-5.8, ty_sp + 1.55, 2.2)
        dn.donor_freehold_drum(parts, glow, 'freighter.donor-freehold',
                               dr_loc, hull_mat, glow_mat,
                               (4.0, 3.6, 6.6), detail)
        for wz, wtag in ((0.2, 'fwd'), (4.2, 'aft')):
            dn.weld_strap(parts, 'freighter.drum-strap.' + wtag,
                          (-5.8, dr_loc[1] + 1.72, wz),
                          hull_mat, (4.4, 0.22, 0.48), bolts=4, detail=detail)

        # Donor 2: Gilded Chain ceramic scale hull plate on starboard mid deck
        gc_loc = (5.8, ty_sp + 0.55, -2.0)
        dn.donor_gilded_panel(parts, glow, 'freighter.donor-gilded',
                              gc_loc, hull_mat, glow_mat,
                              (4.2, 1.15, 7.2), detail)
        for wz, wtag in ((-4.4, 'fwd'), (0.4, 'aft')):
            dn.weld_strap(parts, 'freighter.gilded-strap.' + wtag,
                          (5.8, gc_loc[1] + 0.72, wz),
                          hull_mat, (4.6, 0.20, 0.46), bolts=4, detail=detail)

    # Defensive dorsal armored gun barbettes (profitable enough to defend!)
    for tx, tz, ttag in ((0.0, -21.2, 'fwd'), (0.0, 21.8, 'aft')):
        ty_t = sf.top_y(st, tz, tx)
        hw.armored_turret(parts, glow, 'freighter.turret.' + ttag,
                          (tx, ty_t - 0.15, tz),
                          radius=1.65, height=1.95,
                          hull_mat=hull_mat, glow_mat=glow_mat,
                          detail=detail, barrels=2)

    # ── 9. Beveled armor strakes, wrapped tally bands & amber work galleries
    sv.armor_strakes(parts, 'freighter.strake.tug', st, sf,
                     -34.5, -23.0, hull_mat, detail,
                     n_panels=3, side='both', proud=0.22)
    sv.armor_strakes(parts, 'freighter.strake.eng', st, sf,
                     22.0, 30.8, hull_mat, detail,
                     n_panels=3, side='both', proud=0.22)
    sv.dorsal_armor_strakes(parts, 'freighter.keel.plates', st, sf,
                            -19.0, 19.0, hull_mat, detail,
                            n_panels=6, proud=0.20, width_frac=0.68,
                            underside=True)

    # Bold wrapped dried-red + tarnished-copper tally bands unifying the barge
    sv.wrapped_tally_band(parts, 'freighter.tally.tug', st, sf,
                          z_center=-29.5, band_len=4.2,
                          mat=hull_mat, detail=detail, side='both',
                          red_strokes=2, copper_strokes=2,
                          proud=0.25, wrap_deck=True)
    sv.wrapped_tally_band(parts, 'freighter.tally.mid', st, sf,
                          z_center=0.0, band_len=5.2,
                          mat=hull_mat, detail=detail, side='both',
                          red_strokes=3, copper_strokes=2,
                          proud=0.26, wrap_deck=False)
    if detail >= 2:
        sv.wrapped_tally_band(parts, 'freighter.tally.aft', st, sf,
                              z_center=25.5, band_len=4.0,
                              mat=hull_mat, detail=detail, side='both',
                              red_strokes=2, copper_strokes=2,
                              proud=0.25, wrap_deck=True)

    # Recessed warm-amber mechanical work galleries along spine lower flanks & tug
    for face, ftag in (('x', 'stbd'), ('-x', 'port')):
        hw.recessed_amber_gallery(
            parts, glow, 'freighter.gallery.spine.' + ftag,
            0.0, -3.4, -19.5, 19.0,
            height=1.25, face=face, hull_mat=hull_mat, glow_mat=glow_mat,
            detail=detail, bays=8,
            surf=(lambda z, yy, s=(1.0 if face == 'x' else -1.0):
                  s * sf.flank_x(st, z, yy)))
        if detail >= 3:
            hw.recessed_amber_gallery(
                parts, glow, 'freighter.gallery.tug.' + ftag,
                0.0, -1.2, -33.5, -23.0,
                height=1.05, face=face, hull_mat=hull_mat, glow_mat=glow_mat,
                detail=detail, bays=3,
                surf=(lambda z, yy, s=(1.0 if face == 'x' else -1.0):
                      s * sf.flank_x(st, z, yy)))

    # ── 10. Four Asymmetric Beveled Armored Radiator Wings on Stern Block ──
    if detail >= 2:
        hw.radiator_panel(parts, 'freighter.rad.p-hi',
                          (-10.8, 2.2, 27.5), hull_mat, (0.95, 4.8, 8.8),
                          detail=detail)
        hw.radiator_panel(parts, 'freighter.rad.p-lo',
                          (-10.8, -3.2, 31.8), hull_mat, (0.90, 4.2, 7.6),
                          detail=detail)
        hw.radiator_panel(parts, 'freighter.rad.s-hi',
                          (10.6, 2.8, 32.2), hull_mat, (0.95, 4.8, 8.4),
                          detail=detail)
        hw.radiator_panel(parts, 'freighter.rad.s-lo',
                          (10.6, -2.6, 26.8), hull_mat, (0.90, 4.0, 7.4),
                          detail=detail)
