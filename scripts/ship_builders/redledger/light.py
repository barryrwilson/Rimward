"""Red Ledger Light — ACCOUNT RUNNER (Pass C overhaul).

Bible §4.4: "A lean spotter with a narrow predatory nose, oversized comms
receiver, hidden weapon shutters, and one external lockbox for contracts or
payment."

Pass C design & silhouette (echoing docs/FactionExamples/04-red-ledger-ship.png):
  - Tapered octagonal-beveled dark-iron spotter hull with weighted normals and
    multi-segment beveled longitudinal armor strakes (zero pixel-confetti quilt).
  - Predatory forward snout carrying twin mini-grapple mandible prongs + ventral
    skeletal salvage boom hanging cleanly below the keel.
  - Low-profile stepped armored cockpit brow with recessed warm-amber viewport
    slit behind dark mullions.
  - Oversized tilted parabolic comms receiver dish on a braced port gimbal mast
    paired with a captured Veridian Combine donor sensor head (weld straps + cut edge).
  - Hidden recessed weapon shutter wells + starboard ventral armored contract lockbox.
  - Bold wrapped dried-red + tarnished-copper tally band across forward shoulder/flank.
  - Chunky octagonal armored stern drive cowling aligned to RIMWARD_ENGINE_GLOW
    with 2 hollow torus-bezeled glowing amber nozzles and beveled radiator fins.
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


def _light_stations(l, b, h):
    """Beveled predatory spotter hull stations (z ≈ -3.12 .. +2.50)."""
    return [
        # Bow snout: lean tapered armored nose
        sf.hard_section(-l * 0.400, b * 0.085, h * 0.145, -h * 0.02, k=0.28),
        sf.hard_section(-l * 0.340, b * 0.165, h * 0.225, -h * 0.01, k=0.26),
        sf.hard_section(-l * 0.250, b * 0.235, h * 0.290,  0.00,     k=0.24),
        sf.hard_section(-l * 0.185, b * 0.265, h * 0.315,  h * 0.01, k=0.22),
        # Mid captured armored hull: muscular constant shoulder
        sf.hard_section(-l * 0.175, b * 0.292, h * 0.340,  h * 0.01, k=0.24),
        sf.hard_section(-l * 0.040, b * 0.305, h * 0.348,  h * 0.01, k=0.24),
        sf.hard_section( l * 0.100, b * 0.296, h * 0.335,  h * 0.00, k=0.24),
        sf.hard_section( l * 0.215, b * 0.270, h * 0.310, -h * 0.01, k=0.22),
        # Stern tapered neck entering octagonal drive cowling
        sf.hard_section( l * 0.225, b * 0.280, h * 0.320,  0.00,     k=0.26),
        sf.hard_section( l * 0.320, b * 0.255, h * 0.295,  0.00,     k=0.28),
    ]


def build_light(parts, glow, l, b, h, hull_mat, glow_mat, detail):
    """Build the Pass C Red Ledger Account Runner (light class)."""
    H = kit.ROLE_HULL
    A = kit.ROLE_ARMOUR
    T = kit.ROLE_TRIM
    R = kit.ROLE_RECESS

    st = _light_stations(l, b, h)
    segs = 2 if detail >= 3 else 1

    z_nose = -l * 0.400       # -3.12
    z_bow_s = -l * 0.180      # -1.404  bow/mid weld seam
    z_mid_s = l * 0.220       # +1.716  mid/stern weld seam
    z_neck = l * 0.320        # +2.496  drive cowling graft

    # ── 1. Primary lofted dark-iron hull (detail 0+) ───────────────────────
    kit.hull_loft(parts, 'light.hull', H, st, hull_mat)

    # Dorsal armored spine ridge + keel backbone (gives crisp beveled silhouette)
    ty_mid = sf.top_y(st, 0.0, 0.0)
    by_mid = sf.bottom_y(st, 0.0, 0.0)
    kit.box(parts, 'light.spine.dorsal', A,
            (0.0, ty_mid + 0.02, l * 0.02),
            (b * 0.24, 0.18, l * 0.42), hull_mat, bevel=0.035, segments=segs)
    kit.box(parts, 'light.keel.spine', H,
            (0.0, by_mid - 0.03, l * 0.00),
            (b * 0.26, 0.20, l * 0.56), hull_mat, bevel=0.035, segments=segs)

    if detail < 1:
        return

    # ── 2. Forward predatory mandible prow + ventral salvage boom ──────────
    hw.boarding_jaws(
        parts, glow, 'light.prow-jaws',
        root_z=z_nose + 0.55,
        tip_z=-l * 0.435,           # -3.393 forward tip (keeps light <= ace)
        half_span=b * 0.115,
        y_mid=-h * 0.02,
        jaw_height=h * 0.22,
        beam_thick=0.11,
        hull_mat=hull_mat, glow_mat=glow_mat, detail=detail,
        asym=0.12, lower_chord=False, red_stripes=True)

    # Ventral skeletal salvage boom hanging cleanly below bow keel
    boom_root_z = -l * 0.21
    boom_tip_z = -l * 0.425
    keel_root_y = sf.bottom_y(st, boom_root_z, 0.0)
    keel_tip_y = sf.bottom_y(st, z_nose, 0.0)
    sv.salvage_boom(
        parts, glow, 'light.boom',
        root=(0.0, keel_root_y + 0.14, boom_root_z),
        tip=(0.0, keel_tip_y - 0.34, boom_tip_z),
        mat=hull_mat, glow_mat=glow_mat,
        radius=0.042, jaw=0.30, detail=detail, bays=3)

    # ── 3. Zone capture collars (butt-welded captured sections) ────────────
    for z_s, stag, ribs in ((z_bow_s, 'bow-seam', 4), (z_mid_s, 'stern-seam', 6)):
        hw_s, hh_s, yo_s, ch_s = sf.section(st, z_s)
        hw.capture_collar(parts, 'light.' + stag, hw_s, hh_s, yo_s, ch_s,
                          z_s, hull_mat, depth=0.22, ribs=ribs, detail=detail)

    # ── 4. Armored stepped cockpit brow overlooking the predatory nose ─────
    z_cockpit = -l * 0.14
    ty_ck = sf.top_y(st, z_cockpit, 0.0)
    hw.armored_bridge(
        parts, glow, 'light.cockpit',
        (0.0, ty_ck - 0.02, z_cockpit),
        width=b * 0.36, height=h * 0.28, length=l * 0.20,
        hull_mat=hull_mat, glow_mat=glow_mat, detail=detail,
        tiers=1, antennas=False)

    # ── 5. Oversized parabolic comms receiver dish (port-offset, braced) ───
    z_dish = l * 0.045
    dish_x = -b * 0.075
    ty_dish = sf.top_y(st, z_dish, dish_x)
    ped_h = h * 0.24
    # Armored gimbal turret pedestal buried cleanly into dorsal spine
    kit.chamfer_block(parts, 'light.dish.base', A,
                      (dish_x, ty_dish + ped_h * 0.35 - 0.10, z_dish),
                      (0.46, ped_h + 0.16, 0.56), hull_mat,
                      chamfer=0.10, bevel=0.025)
    # Braced yoke struts holding the tilted dish
    dish_cy = ty_dish + ped_h + 0.24
    kit.strut(parts, 'light.dish.yoke.l', T,
              (dish_x - 0.16, ty_dish + ped_h * 0.5, z_dish + 0.08),
              (dish_x - 0.18, dish_cy, z_dish + 0.02),
              hull_mat, radius=0.042, vertices=10 if detail >= 3 else 6)
    kit.strut(parts, 'light.dish.yoke.r', T,
              (dish_x + 0.16, ty_dish + ped_h * 0.5, z_dish + 0.08),
              (dish_x + 0.18, dish_cy, z_dish + 0.02),
              hull_mat, radius=0.042, vertices=10 if detail >= 3 else 6)
    # Tilted parabolic dish backing + torus rim + copper feed horn
    dish_r = 0.56
    dish_rot = (math.radians(58.0), 0.0, math.radians(12.0))
    c_v = 20 if detail >= 3 else (14 if detail == 2 else 10)
    kit.cyl(parts, 'light.dish.back', H,
            (dish_x, dish_cy, z_dish), dish_r, 0.10, hull_mat,
            rotation=dish_rot, vertices=c_v)
    kit.cyl(parts, 'light.dish.face', R,
            (dish_x, dish_cy + 0.03, z_dish - 0.04), dish_r * 0.86, 0.06,
            hull_mat, rotation=dish_rot, vertices=c_v)
    kit.torus(parts, 'light.dish.rim', A,
              (dish_x, dish_cy + 0.03, z_dish - 0.04), dish_r * 0.96, 0.052,
              hull_mat, rotation=dish_rot)
    if detail >= 2:
        kit.strut(parts, 'light.dish.feed', T,
                  (dish_x, dish_cy, z_dish),
                  (dish_x - 0.04, dish_cy + 0.22, z_dish - 0.34),
                  hull_mat, radius=0.030, vertices=8)
        kit.sphere(parts, 'light.dish.horn', A,
                   (dish_x - 0.04, dish_cy + 0.22, z_dish - 0.34),
                   (0.065, 0.065, 0.065), hull_mat, segments=10)

    # ── 6. Captured Veridian Combine donor sensor head (port forward deck) ─
    if detail >= 2:
        z_don = -l * 0.075
        don_x = -b * 0.145
        ty_don = sf.top_y(st, z_don, don_x)
        don_sz = (0.34, 0.24, 0.50)
        don_cy = ty_don + don_sz[1] * 0.5 - 0.12
        dn.donor_veridian_head(parts, glow, 'light.donor-veridian',
                               (don_x, don_cy, z_don),
                               hull_mat, glow_mat, don_sz, detail)
        for wz, wtag in ((z_don - 0.16, 'fwd'), (z_don + 0.16, 'aft')):
            dn.weld_strap(parts, 'light.donor-strap.' + wtag,
                          (don_x, don_cy + don_sz[1] * 0.48, wz),
                          hull_mat, (0.42, 0.05, 0.10), bolts=3, detail=detail)
        dn.cut_edge(parts, 'light.donor-cut',
                    (don_x, don_cy, z_don + don_sz[2] * 0.44),
                    hull_mat, (0.30, 0.20, 0.08), teeth=4, detail=detail)

    # ── 7. Hidden weapon shutter wells + starboard ventral contract lockbox ─
    if detail >= 2:
        # Dorsal starboard concealed weapon shutter well
        z_sh = l * 0.02
        sh_x = b * 0.125
        ty_sh = sf.top_y(st, z_sh, sh_x)
        hw.shutter_well(parts, 'light.shutter.stbd',
                        (sh_x, ty_sh - 0.04, z_sh), hull_mat,
                        (0.38, 0.16, 0.92), plates=4, open_frac=0.0, detail=detail)

        # Starboard ventral external contract/payment lockbox
        z_lb = -l * 0.02
        lb_x = b * 0.14
        by_lb = sf.bottom_y(st, z_lb, lb_x)
        hw.vault_block(parts, glow, 'light.lockbox',
                       (lb_x, by_lb - 0.12, z_lb), hull_mat, glow_mat,
                       (0.42, 0.34, 0.72), detail=detail, pads=2)

    # ── 8. Beveled armor strakes, wrapped tally band & recessed amber bays ─
    sv.armor_strakes(parts, 'light.strake.mid', st, sf,
                     z_bow_s + 0.24, z_mid_s - 0.22, hull_mat, detail,
                     n_panels=4, side='both', proud=0.05)
    sv.dorsal_armor_strakes(parts, 'light.deck.aft', st, sf,
                            l * 0.08, z_mid_s - 0.18, hull_mat, detail,
                            n_panels=2, proud=0.045, width_frac=0.68)

    # Bold wrapped dried-red + tarnished-copper tally band across forward mid
    sv.wrapped_tally_band(parts, 'light.tally.main', st, sf,
                          z_center=-l * 0.23, band_len=0.78,
                          mat=hull_mat, detail=detail, side='both',
                          red_strokes=2, copper_strokes=2,
                          proud=0.06, wrap_deck=True)
    # Secondary port-only prize tally stripes aft of seam
    if detail >= 2:
        sv.wrapped_tally_band(parts, 'light.tally.port', st, sf,
                              z_center=l * 0.11, band_len=0.52,
                              mat=hull_mat, detail=detail, side='port',
                              red_strokes=2, copper_strokes=1,
                              proud=0.06, wrap_deck=False)

    # Recessed warm amber mechanical work-light galleries along lower flanks
    for face, ftag in (('x', 'stbd'), ('-x', 'port')):
        hw.recessed_amber_gallery(
            parts, glow, 'light.gallery.' + ftag,
            0.0, -h * 0.14, z_bow_s + 0.35, z_mid_s - 0.30,
            height=0.22, face=face, hull_mat=hull_mat, glow_mat=glow_mat,
            detail=detail, bays=4,
            surf=(lambda z, yy, s=(1.0 if face == 'x' else -1.0):
                  s * sf.flank_x(st, z, yy)))

    # ── 9. Chunky octagonal stern drive cowling + 2 hollow glowing nozzles ─
    # Transom ends around z = +3.35, nozzle mouths at +3.55 (right at RIMWARD_ENGINE_GLOW = +3.67)
    hw.octagonal_drive_cowling(
        parts, glow, 'light.drive',
        loc=(0.0, 0.0, z_neck + 0.32),
        half_w=b * 0.29, half_h=h * 0.33, length=1.06,
        nozzles=2, hull_mat=hull_mat, glow_mat=glow_mat, detail=detail,
        collar_role=A, use_torus=True)

    # Twin beveled flanking stern radiator wings
    if detail >= 2:
        rad_z = z_neck + 0.22
        for sign, stag in ((-1.0, 'port'), (1.0, 'stbd')):
            hw.radiator_panel(parts, 'light.rad.' + stag,
                              (sign * (b * 0.31), -h * 0.02, rad_z),
                              hull_mat, (0.14, h * 0.38, 0.88), detail=detail)
