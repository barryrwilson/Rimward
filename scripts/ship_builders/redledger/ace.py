"""Red Ledger Ace — COLLECTOR (Pass C overhaul).

Bible §4.4: "A low, unmistakable pursuit hull with offset captured engines, a
precise boarding spike, retractable gun ports, and repeated tally grooves cut
into one armor flank."

Pass C design & silhouette (echoing docs/FactionExamples/04-red-ledger-ship.png):
  - Razor-low, aggressive hard-chined pursuit blade (ht/len ≈ 0.21-0.24) with
    multi-segment beveled armor strakes and weighted normals.
  - Precision dried-red & iron boarding lance spike projecting from the nose
    flanked by swept beveled cheek mandibles and a ventral skeletal salvage boom.
  - Low raked armored canopy slit tucked cleanly into the dorsal spine.
  - Repeated vertical dried-red + tarnished-copper tally bands & scored grooves
    on the PORT flank only (leaving starboard clean for captured Ferrous rib belt).
  - Retractable concealed gun-port shutter wells along starboard flank & dorsal spine.
  - Unmistakably OFFSET captured stern drives: heavier 4-nozzle port drive cowling
    mounted lower & further aft vs leaner 2-nozzle starboard drive higher & forward,
    both featuring hollow torus-bezeled glowing amber nozzles.
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
import ship_kit as kit
from . import surface as sf
from . import hardware as hw
from . import salvage as sv
from . import donors as dn


def _ace_stations(l, b, h):
    """Low narrow hard-chined pursuit blade stations (z ≈ -3.10 .. +2.90)."""
    return [
        # Bow chase nose (sleek low tapered iron prow)
        sf.hard_section(-l * 0.430, b * 0.115, h * 0.215,  h * 0.02, k=0.26),
        sf.hard_section(-l * 0.350, b * 0.210, h * 0.295,  h * 0.03, k=0.24),
        sf.hard_section(-l * 0.245, b * 0.278, h * 0.345,  h * 0.04, k=0.22),
        # Mid pursuit blade (wide armored shoulders, low height)
        sf.hard_section(-l * 0.235, b * 0.312, h * 0.365,  h * 0.04, k=0.22),
        sf.hard_section(-l * 0.060, b * 0.335, h * 0.375,  h * 0.04, k=0.22),
        sf.hard_section( l * 0.110, b * 0.325, h * 0.360,  h * 0.03, k=0.22),
        sf.hard_section( l * 0.215, b * 0.288, h * 0.330,  h * 0.02, k=0.20),
        # Stern tapered spine receiving offset captured drives
        sf.hard_section( l * 0.225, b * 0.255, h * 0.305,  h * 0.01, k=0.22),
        sf.hard_section( l * 0.355, b * 0.195, h * 0.265,  0.00,     k=0.24),
        sf.hard_section( l * 0.445, b * 0.145, h * 0.235,  0.00,     k=0.24),
    ]


def build_ace(parts, glow, l, b, h, hull_mat, glow_mat, detail):
    """Build the Pass C Red Ledger Collector (ace class)."""
    H = kit.ROLE_HULL
    A = kit.ROLE_ARMOUR
    ACC = kit.ROLE_ACCENT
    T = kit.ROLE_TRIM

    st = _ace_stations(l, b, h)
    segs = 2 if detail >= 3 else 1

    z_nose = -l * 0.430      # -3.096
    z_bow_s = -l * 0.240     # -1.728  bow/mid seam
    z_mid_s = l * 0.220      # +1.584  mid/stern seam
    z_tail = l * 0.445       # +3.204

    # ── 1. Primary lofted pursuit blade hull (detail 0+) ───────────────────
    kit.hull_loft(parts, 'ace.hull', H, st, hull_mat)

    # Low sculpted armored dorsal chine ridge + ventral keel rib
    ty_mid = sf.top_y(st, 0.0, 0.0)
    by_mid = sf.bottom_y(st, 0.0, 0.0)
    kit.taper_block(parts, 'ace.spine.dorsal', H,
                    (0.0, ty_mid + 0.03, l * 0.03),
                    (b * 0.32, 0.18, l * 0.48), hull_mat,
                    front=(0.68, 0.65), back=(0.86, 0.85), bevel=0.03)
    kit.box(parts, 'ace.keel', A,
            (0.0, by_mid - 0.02, 0.0),
            (b * 0.24, 0.14, l * 0.58), hull_mat, bevel=0.025, segments=segs)

    # ── 2. Precision boarding spike (ROLE_ACCENT lance + cheek blades) ─────
    spike_len = 1.08
    spike_root = z_nose + 0.24
    spike_tip = spike_root - spike_len       # z ≈ -3.936
    spike_cz = (spike_root + spike_tip) * 0.5
    nose_yo = sf.section(st, z_nose)[2]
    # Main dried-red machined boarding spike lance
    kit.taper_block(parts, 'ace.boarding-spike', ACC,
                    (0.0, nose_yo, spike_cz),
                    (b * 0.15, h * 0.26, spike_len), hull_mat,
                    front=(0.12, 0.14), back=(1.0, 1.0), bevel=0.022)
    # Beveled copper recoil collar at spike root
    kit.chamfer_block(parts, 'ace.spike-collar', A,
                      (0.0, nose_yo, z_nose + 0.04),
                      (b * 0.24, h * 0.38, 0.26), hull_mat,
                      chamfer=0.08, bevel=0.02)

    if detail < 1:
        return

    # Twin swept beveled iron cheek fangs framing the boarding spike
    for sign, stag in ((-1.0, 'port'), (1.0, 'stbd')):
        extra = 0.14 if sign < 0.0 else 0.0
        fang_len = 1.15 + extra
        fang_root = z_nose + 0.56
        fang_cz = fang_root - fang_len * 0.5
        kit.taper_block(parts, 'ace.cheek-fang.' + stag, H,
                        (sign * b * 0.155, nose_yo - 0.02, fang_cz),
                        (0.14, h * 0.24, fang_len), hull_mat,
                        front=(0.24, 0.30), back=(1.0, 1.0), bevel=0.02)
        if detail >= 2:
            kit.box(parts, 'ace.fang-rail.' + stag, T,
                    (sign * b * 0.185, nose_yo + 0.05, fang_cz + 0.18),
                    (0.06, 0.07, fang_len * 0.56), hull_mat, bevel=0.01, segments=1)

    # Ventral skeletal salvage boom tucked beneath forward keel
    boom_root_z = -l * 0.20
    boom_tip_z = -l * 0.46
    sv.salvage_boom(
        parts, glow, 'ace.boom',
        root=(0.0, sf.bottom_y(st, boom_root_z, 0.0) + 0.14, boom_root_z),
        tip=(0.0, sf.bottom_y(st, z_nose, 0.0) - 0.26, boom_tip_z),
        mat=hull_mat, glow_mat=glow_mat,
        radius=0.038, jaw=0.28, detail=detail, bays=3)

    # ── 3. Zone capture weld collars ───────────────────────────────────────
    for z_s, stag, ribs in ((z_bow_s, 'bow-seam', 4), (z_mid_s, 'stern-seam', 6)):
        hw_s, hh_s, yo_s, ch_s = sf.section(st, z_s)
        hw.capture_collar(parts, 'ace.' + stag, hw_s, hh_s, yo_s, ch_s,
                          z_s, hull_mat, depth=0.20, ribs=ribs, detail=detail)

    # ── 4. Low raked pursuit cockpit canopy ────────────────────────────────
    z_ck = -l * 0.12
    ty_ck = sf.top_y(st, z_ck, 0.0)
    hw.armored_bridge(
        parts, glow, 'ace.cockpit',
        (0.0, ty_ck - 0.03, z_ck),
        width=b * 0.34, height=h * 0.24, length=l * 0.22,
        hull_mat=hull_mat, glow_mat=glow_mat, detail=detail,
        tiers=1, antennas=False)

    # ── 5. Beveled hull armor strakes + PORT-only tally bands & grooves ────
    sv.armor_strakes(parts, 'ace.strake.mid', st, sf,
                     z_bow_s + 0.22, z_mid_s - 0.20, hull_mat, detail,
                     n_panels=4, side='both', proud=0.05)

    # Bold dried-red & copper tally clusters on PORT flank ONLY (Bible §4.4)
    sv.wrapped_tally_band(parts, 'ace.tally.fwd', st, sf,
                          z_center=-l * 0.28, band_len=0.72,
                          mat=hull_mat, detail=detail, side='port',
                          red_strokes=2, copper_strokes=2,
                          proud=0.06, wrap_deck=True)
    sv.wrapped_tally_band(parts, 'ace.tally.mid', st, sf,
                          z_center=l * 0.04, band_len=0.92,
                          mat=hull_mat, detail=detail, side='port',
                          red_strokes=3, copper_strokes=2,
                          proud=0.06, wrap_deck=True)

    # Scored repeated tally grooves along aft port flank (detail 2+)
    if detail >= 2:
        z_g0, z_g1 = -l * 0.15, l * 0.14
        yo_g = sf.section(st, 0.0)[2]
        fx_g = sf.flank_x(st, 0.0, yo_g)
        hw.tally_band(parts, 'ace.grooves.port', -fx_g, yo_g,
                      z_g0, z_g1, hull_mat, strokes=6, inward=1.0, detail=detail)

    # ── 6. Retractable gun ports + captured Ferrous rib belt (STARBOARD) ───
    if detail >= 2:
        # Starboard flank & dorsal concealed retractable weapon shutter wells
        for sz_w, wtag in ((-l * 0.06, 'fwd'), (l * 0.10, 'aft')):
            ty_w = sf.top_y(st, sz_w, b * 0.14)
            hw.shutter_well(parts, 'ace.gunport.' + wtag,
                            (b * 0.14, ty_w - 0.04, sz_w), hull_mat,
                            (0.36, 0.14, 0.72), plates=2, open_frac=0.0,
                            detail=detail)

        # Captured Ferrous Hegemony armour rib belt bolted to starboard shoulder
        z_rib = -l * 0.02
        rib_x = b * 0.20
        ty_rib = sf.top_y(st, z_rib, rib_x)
        rib_sz = (0.34, 0.20, 1.32)
        rib_cy = ty_rib + rib_sz[1] * 0.42 - 0.08
        dn.donor_ferrous_ribs(parts, glow, 'ace.donor-ferrous',
                              (rib_x, rib_cy, z_rib), hull_mat, glow_mat,
                              rib_sz, detail, n_ribs=5)
        for wz, wtag in ((z_rib - 0.46, 'fwd'), (z_rib + 0.46, 'aft')):
            dn.weld_strap(parts, 'ace.donor-strap.' + wtag,
                          (rib_x, rib_cy + rib_sz[1] * 0.48, wz),
                          hull_mat, (0.42, 0.05, 0.11), bolts=3, detail=detail)
        dn.cut_edge(parts, 'ace.donor-cut',
                    (rib_x, rib_cy, z_rib - rib_sz[2] * 0.48),
                    hull_mat, (0.30, 0.16, 0.08), teeth=4, detail=detail)

    # Recessed warm amber mechanical bay slits along lower flanks
    for face, ftag in (('x', 'stbd'), ('-x', 'port')):
        hw.recessed_amber_gallery(
            parts, glow, 'ace.gallery.' + ftag,
            0.0, -h * 0.12, z_bow_s + 0.30, z_mid_s - 0.28,
            height=0.18, face=face, hull_mat=hull_mat, glow_mat=glow_mat,
            detail=detail, bays=3,
            surf=(lambda z, yy, s=(1.0 if face == 'x' else -1.0):
                  s * sf.flank_x(st, z, yy)))

    # ── 7. OFFSET CAPTURED STERN DRIVES (UNMISTAKABLE ASYMMETRY) ───────────
    # Port drive: heavier 4-nozzle captured package, mounted lower & further aft
    p_z = l * 0.405       # +2.916, extends aft to ~+3.72
    p_len = 1.38
    p_fx = sf.flank_x(st, p_z, -0.06)
    p_cx = -(p_fx + 0.14)
    # Structural grafting web connecting offset drive housing cleanly into stern hull
    kit.box(parts, 'ace.drive.port.mount', A,
            (p_cx * 0.55, -0.06, p_z - 0.12),
            (abs(p_cx) * 1.10, 0.42, p_len * 0.72), hull_mat,
            bevel=0.03, segments=segs)
    hw.octagonal_drive_cowling(
        parts, glow, 'ace.drive.port',
        loc=(p_cx, -0.06, p_z),
        half_w=0.44, half_h=0.38, length=p_len,
        nozzles=4, hull_mat=hull_mat, glow_mat=glow_mat, detail=detail,
        collar_role=A, use_torus=True)

    # Starboard drive: leaner 2-nozzle pursuit package, mounted higher & forward
    s_z = l * 0.305       # +2.196, extends aft to ~+2.82
    s_len = 1.12
    s_fx = sf.flank_x(st, s_z, 0.08)
    s_cx = s_fx + 0.12
    kit.box(parts, 'ace.drive.stbd.mount', A,
            (s_cx * 0.55, 0.08, s_z - 0.10),
            (abs(s_cx) * 1.10, 0.34, s_len * 0.72), hull_mat,
            bevel=0.025, segments=segs)
    hw.octagonal_drive_cowling(
        parts, glow, 'ace.drive.stbd',
        loc=(s_cx, 0.08, s_z),
        half_w=0.34, half_h=0.29, length=s_len,
        nozzles=2, hull_mat=hull_mat, glow_mat=glow_mat, detail=detail,
        collar_role=A, use_torus=True)

    # Central tail vernier cap so stern tail finishes cleanly near RIMWARD_ENGINE_GLOW
    hw.hollow_nozzle(parts, glow, 'ace.drive.center',
                     (0.0, 0.0, z_tail - 0.04), 0.19, 0.24,
                     hull_mat, glow_mat, detail, facing=1.0, use_torus=True)

    # Asymmetric beveled stern stabilizer/radiator fins
    if detail >= 2:
        hw.radiator_panel(parts, 'ace.rad.port',
                          (p_cx - 0.44, -0.08, p_z + 0.05),
                          hull_mat, (0.12, 0.44, 0.92), detail=detail)
        hw.radiator_panel(parts, 'ace.rad.stbd',
                          (s_cx + 0.34, 0.10, s_z + 0.04),
                          hull_mat, (0.11, 0.36, 0.78), detail=detail)
