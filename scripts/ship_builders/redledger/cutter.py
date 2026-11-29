"""Red Ledger Cutter — BOARDING TALON (Pass C overhaul).

Bible §4.4: "The faction's clearest statement: forked grappling arms around a
central breaching tube, strong reverse thrust, prisoner/cargo transfer locks,
and protected cockpit placement."

Pass C design & silhouette (echoing the escort raiders in
docs/FactionExamples/04-red-ledger-ship.png):
  - Tapered octagonal-beveled dark-iron predatory boarding hull with weighted
    normals and sculpted beveled armor strakes (zero pixel-confetti quilt).
  - Massive signature double-deck forked boarding mandible jaws projecting
    proudly ahead of the sloped prow (asymmetric port jaw longer), framing a
    central armored breaching tube with hollow glowing amber mouth.
  - Ventral skeletal salvage boom hanging below the bow keel.
  - Strong forward-facing reverse-thrust braking blocks with hollow -Z nozzles
    on both bow shoulders.
  - Low-profile protected armored command cockpit brow aft of the bow glacis.
  - Flank caged prisoner/cargo transfer locks + lashed Freehold Compact
    habitation drum donor on aft working deck (weld straps + cut edge).
  - Bold wrapped dried-red + tarnished-copper tally bands unifying the hull,
    plus recessed warm-amber under-deck mechanical galleries.
  - Chunky octagonal stern drive cowling aligned to RIMWARD_ENGINE_GLOW with
    4 hollow torus-bezeled glowing amber nozzles and beveled radiator fins.
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
import ship_kit as kit
from . import surface as sf
from . import hardware as hw
from . import salvage as sv
from . import donors as dn


def _cutter_stations(l, b, h):
    """Boarding-talon hull stations (z ≈ -4.18 .. +3.96)."""
    return [
        # Bow sloped armored snout (k=0.26)
        sf.hard_section(-l * 0.380, b * 0.145, h * 0.210, -h * 0.03, k=0.26),
        sf.hard_section(-l * 0.310, b * 0.215, h * 0.285, -h * 0.01, k=0.24),
        sf.hard_section(-l * 0.220, b * 0.275, h * 0.345,  h * 0.01, k=0.22),
        # Mid working hull (k=0.24 — armored constant beam shoulders)
        sf.hard_section(-l * 0.210, b * 0.298, h * 0.375,  h * 0.01, k=0.24),
        sf.hard_section(-l * 0.080, b * 0.310, h * 0.390,  h * 0.02, k=0.24),
        sf.hard_section( l * 0.080, b * 0.308, h * 0.385,  h * 0.02, k=0.24),
        sf.hard_section( l * 0.220, b * 0.288, h * 0.355,  h * 0.00, k=0.22),
        # Stern tapered waist feeding the chunky octagonal drive cowling
        sf.hard_section( l * 0.230, b * 0.262, h * 0.325,  0.00,     k=0.24),
        sf.hard_section( l * 0.360, b * 0.238, h * 0.295,  0.00,     k=0.26),
    ]


def build_cutter(parts, glow, l, b, h, hull_mat, glow_mat, detail):
    """Build the Pass C Red Ledger Boarding Talon (cutter class)."""
    H = kit.ROLE_HULL
    A = kit.ROLE_ARMOUR

    st = _cutter_stations(l, b, h)
    segs = 2 if detail >= 3 else 1

    z_nose = -l * 0.380      # -4.18
    z_bow_s = -l * 0.215     # -2.365  bow/mid seam
    z_mid_s = l * 0.225      # +2.475  mid/stern seam
    z_waist = l * 0.360      # +3.96

    # ── 1. Primary lofted armored hull + dorsal & ventral spine keels ──────
    kit.hull_loft(parts, 'cutter.hull', H, st, hull_mat)

    ty_mid = sf.top_y(st, 0.0, 0.0)
    by_mid = sf.bottom_y(st, 0.0, 0.0)
    kit.box(parts, 'cutter.spine.dorsal', H,
            (0.0, ty_mid + 0.02, l * 0.03),
            (b * 0.28, 0.24, l * 0.48), hull_mat, bevel=0.045, segments=segs)
    kit.box(parts, 'cutter.keel.spine', A,
            (0.0, by_mid - 0.04, 0.0),
            (b * 0.26, 0.24, l * 0.56), hull_mat, bevel=0.045, segments=segs)

    if detail < 1:
        return

    # ── 2. SIGNATURE DOUBLE-DECK FORKED BOARDING JAWS + BREACHING TUBE ─────
    # Heavy articulated upper+lower beveled iron mandible jaws (port longer!)
    hw.boarding_jaws(
        parts, glow, 'cutter.jaws',
        root_z=z_nose + 0.85,
        tip_z=-l * 0.545,          # -5.995 stbd tip; port extends to -6.245
        half_span=b * 0.165,
        y_mid=-h * 0.03,
        jaw_height=h * 0.32,
        beam_thick=0.20,
        hull_mat=hull_mat, glow_mat=glow_mat, detail=detail,
        asym=0.25, lower_chord=True, red_stripes=True)

    # Central armored breaching tube nestled between the forked grappling arms
    hw.breach_tube(
        parts, glow, 'cutter.breach',
        z0=z_nose - 0.92,          # -5.10 mouth facing -Z between the jaws
        z1=z_nose + 0.85,          # deeply rooted inside bow hull
        mat=hull_mat, glow_mat=glow_mat,
        radius=0.38, detail=detail, y_offset=-h * 0.03)

    # Ventral skeletal salvage boom hanging below the bow keel (outline breaker)
    boom_root_z = -l * 0.23
    boom_tip_z = -l * 0.50
    sv.salvage_boom(
        parts, glow, 'cutter.boom',
        root=(0.0, sf.bottom_y(st, boom_root_z, 0.0) + 0.18, boom_root_z),
        tip=(0.0, sf.bottom_y(st, z_nose, 0.0) - 0.58, boom_tip_z),
        mat=hull_mat, glow_mat=glow_mat,
        radius=0.055, jaw=0.44, detail=detail, bays=4)

    # Strong forward-facing reverse-thrust braking blocks on bow cheeks
    z_rev = -l * 0.275
    rev_y = h * 0.04
    fx_rev = sf.flank_x(st, z_rev, rev_y)
    for sign, stag in ((-1.0, 'port'), (1.0, 'stbd')):
        hw.reverse_block(
            parts, glow, 'cutter.reverse.' + stag,
            (sign * (fx_rev + 0.14), rev_y, z_rev),
            hull_mat, glow_mat, (0.64, 0.58, 1.38), detail=detail)

    # ── 3. Butt-welded zone capture collars ────────────────────────────────
    for z_s, stag, ribs in ((z_bow_s, 'bow-seam', 6), (z_mid_s, 'stern-seam', 6)):
        hw_s, hh_s, yo_s, ch_s = sf.section(st, z_s)
        hw.capture_collar(parts, 'cutter.' + stag, hw_s, hh_s, yo_s, ch_s,
                          z_s, hull_mat, depth=0.28, ribs=ribs, detail=detail)

    # ── 4. Protected armored cockpit brow (recessed behind bow glacis) ─────
    z_ck = -l * 0.105
    ty_ck = sf.top_y(st, z_ck, 0.0)
    hw.armored_bridge(
        parts, glow, 'cutter.cockpit',
        (0.0, ty_ck - 0.03, z_ck),
        width=b * 0.38, height=h * 0.30, length=l * 0.21,
        hull_mat=hull_mat, glow_mat=glow_mat, detail=detail,
        tiers=1, antennas=True)

    # ── 5. Flank caged prisoner/cargo transfer locks + dorsal shutter well ─
    if detail >= 2:
        for sign, stag, z_lk in ((-1.0, 'port', -l * 0.03), (1.0, 'stbd', l * 0.05)):
            fx_lk = sf.flank_x(st, z_lk, h * 0.02)
            # Recessed mounting saddle burying lock cleanly into flank
            kit.box(parts, 'cutter.lock-mount.' + stag, A,
                    (sign * (fx_lk - 0.08), h * 0.02, z_lk),
                    (0.46, 0.72, 1.38), hull_mat, bevel=0.03, segments=1)
            hw.transfer_lock(parts, glow, 'cutter.lock.' + stag,
                             (sign * (fx_lk + 0.14), h * 0.02, z_lk),
                             hull_mat, glow_mat, (0.58, 0.58, 1.24),
                             detail=detail)

        # Dorsal concealed weapon shutter well behind cockpit
        z_sh = l * 0.03
        ty_sh = sf.top_y(st, z_sh, 0.0)
        hw.shutter_well(parts, 'cutter.shutter.mid',
                        (0.0, ty_sh - 0.03, z_sh), hull_mat,
                        (0.95, 0.20, 1.15), plates=4, open_frac=0.0, detail=detail)

    # ── 6. Captured Freehold habitation drum donor (prisoner hold, aft deck)
    z_drum = l * 0.155
    ty_drum = sf.top_y(st, z_drum, 0.0)
    drum_sz = (1.16, 0.92, 1.62)
    drum_cy = ty_drum + drum_sz[1] * 0.36 - 0.12
    dn.donor_freehold_drum(parts, glow, 'cutter.donor-freehold',
                           (0.0, drum_cy, z_drum), hull_mat, glow_mat,
                           drum_sz, detail)
    if detail >= 2:
        for wz, wtag in ((z_drum - 0.48, 'fwd'), (z_drum + 0.48, 'aft')):
            dn.weld_strap(parts, 'cutter.drum-strap.' + wtag,
                          (0.0, drum_cy + drum_sz[1] * 0.46, wz),
                          hull_mat, (1.28, 0.07, 0.14), bolts=4, detail=detail)
        dn.cut_edge(parts, 'cutter.drum-cut',
                    (0.0, drum_cy, z_drum - drum_sz[2] * 0.48),
                    hull_mat, (0.86, 0.56, 0.10), teeth=5, detail=detail)

    # ── 7. Beveled armor strakes, wrapped tally bands & amber work galleries
    sv.armor_strakes(parts, 'cutter.strake.bow', st, sf,
                     z_nose + 0.38, z_bow_s - 0.24, hull_mat, detail,
                     n_panels=2, side='both', proud=0.065)
    sv.armor_strakes(parts, 'cutter.strake.mid', st, sf,
                     z_bow_s + 0.32, z_mid_s - 0.28, hull_mat, detail,
                     n_panels=5, side='both', proud=0.07)
    sv.dorsal_armor_strakes(parts, 'cutter.keel.plates', st, sf,
                            z_bow_s + 0.40, z_mid_s - 0.40, hull_mat, detail,
                            n_panels=4, proud=0.06, width_frac=0.68,
                            underside=True)

    # Bold wrapped dried-red + tarnished-copper tally bands (echoing concept art)
    sv.wrapped_tally_band(parts, 'cutter.tally.prow', st, sf,
                          z_center=-l * 0.245, band_len=1.08,
                          mat=hull_mat, detail=detail, side='both',
                          red_strokes=2, copper_strokes=2,
                          proud=0.08, wrap_deck=True)
    if detail >= 2:
        sv.wrapped_tally_band(parts, 'cutter.tally.stbd', st, sf,
                              z_center=l * 0.10, band_len=0.92,
                              mat=hull_mat, detail=detail, side='stbd',
                              red_strokes=2, copper_strokes=2,
                              proud=0.08, wrap_deck=False)

    # Recessed warm amber mechanical bay galleries along lower mid flanks
    for face, ftag in (('x', 'stbd'), ('-x', 'port')):
        hw.recessed_amber_gallery(
            parts, glow, 'cutter.gallery.' + ftag,
            0.0, -h * 0.16, z_bow_s + 0.42, z_mid_s - 0.38,
            height=0.32, face=face, hull_mat=hull_mat, glow_mat=glow_mat,
            detail=detail, bays=5,
            surf=(lambda z, yy, s=(1.0 if face == 'x' else -1.0):
                  s * sf.flank_x(st, z, yy)))

    # ── 8. Chunky octagonal stern drive cowling + 4 hollow glowing nozzles ─
    # Transom at z ≈ +5.08, nozzle mouths at z ≈ +5.34 (aligned to RIMWARD_ENGINE_GLOW = +5.17)
    hw.octagonal_drive_cowling(
        parts, glow, 'cutter.drive',
        loc=(0.0, 0.0, z_waist + 0.56),
        half_w=b * 0.31, half_h=h * 0.36, length=1.68,
        nozzles=4, hull_mat=hull_mat, glow_mat=glow_mat, detail=detail,
        collar_role=A, use_torus=True)

    # Twin beveled armored stern radiator wings
    if detail >= 2:
        for sign, stag in ((-1.0, 'port'), (1.0, 'stbd')):
            hw.radiator_panel(parts, 'cutter.rad.' + stag,
                              (sign * (b * 0.33), -h * 0.02, z_waist + 0.35),
                              hull_mat, (0.20, h * 0.46, 1.32), detail=detail)
