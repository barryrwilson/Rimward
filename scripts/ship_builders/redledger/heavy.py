"""Red Ledger Heavy — TRIBUTE RAIDER (Pass C overhaul).

Bible §4.4: "A muscular captured hull rebuilt around a ram, four grappling
booms, recessed weapons, and modular ransom/cargo vaults. Deliberately
unbalanced secondary machinery is welcome."

Pass C design & silhouette (echoing docs/FactionExamples/04-red-ledger-ship.png):
  - Muscular three-zone butt-welded armored hull with beveled octagonal
    capture collars, multi-segment beveled flank armor strakes, and recessed
    warm-amber under-deck mechanical galleries (zero pixel-confetti quilt).
  - Properly tapered beveled dark-iron & copper wedge ram prow (replacing old
    boxy cardboard slabs) backed by a ventral skeletal salvage boom.
  - FOUR asymmetric articulated hydraulic grappling booms with beveled knuckles
    and pincer jaws flaring from armored flank sockets.
  - Stepped beveled two-tier armored command citadel aft-of-midship, twin
    armored dorsal barbettes, and four recessed weapon shutter wells.
  - Three sculptural beveled modular ransom/cargo vaults locked into armored
    deck & shoulder cradles (zero floating LEGO boxes).
  - Captured Ferrous Hegemony armour rib belt (port shoulder) + captured Gilded
    Chain ceramic scale panel (starboard deck), both with weld straps & cut edges.
  - Bold wrapped dried-red + tarnished-copper tally bands unifying the zones.
  - Deliberately unbalanced captured stern drives: heavier port twin-housing
    cluster (4+2 nozzles) vs starboard single cowling (2 nozzles), all hollow
    torus-bezeled glowing amber nozzles aligned to RIMWARD_ENGINE_GLOW.
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
import ship_kit as kit
from . import surface as sf
from . import hardware as hw
from . import salvage as sv
from . import donors as dn


def _heavy_stations(l, b, h):
    """Muscular three-zone tribute-raider hull stations (z ≈ -4.76 .. +6.46)."""
    return [
        # Bow captured section (k=0.22 — joins cleanly to tapered ram root)
        sf.hard_section(-l * 0.280, b * 0.235, h * 0.355,  0.00,     k=0.22),
        sf.hard_section(-l * 0.215, b * 0.278, h * 0.382,  h * 0.01, k=0.22),
        sf.hard_section(-l * 0.145, b * 0.312, h * 0.405,  h * 0.01, k=0.22),
        # Mid citadel core (k=0.24 — muscular armored shoulders)
        sf.hard_section(-l * 0.135, b * 0.332, h * 0.422,  h * 0.02, k=0.24),
        sf.hard_section(-l * 0.020, b * 0.345, h * 0.432,  h * 0.02, k=0.24),
        sf.hard_section( l * 0.110, b * 0.340, h * 0.425,  h * 0.01, k=0.24),
        sf.hard_section( l * 0.245, b * 0.310, h * 0.395,  0.00,     k=0.22),
        # Stern tapered drive core (k=0.20 — hosts unbalanced drive pods)
        sf.hard_section( l * 0.255, b * 0.282, h * 0.365, -h * 0.01, k=0.20),
        sf.hard_section( l * 0.340, b * 0.248, h * 0.330, -h * 0.01, k=0.20),
        sf.hard_section( l * 0.385, b * 0.220, h * 0.300, -h * 0.01, k=0.20),
    ]


def build_heavy(parts, glow, l, b, h, hull_mat, glow_mat, detail):
    """Build the Pass C Red Ledger Tribute Raider (heavy class)."""
    H = kit.ROLE_HULL
    A = kit.ROLE_ARMOUR

    st = _heavy_stations(l, b, h)
    segs = 2 if detail >= 3 else 1

    z_ram_tip = -l * 0.515       # -8.755
    z_bow_s = -l * 0.280         # -4.76   ram root / bow seam
    z_mid_f = -l * 0.140         # -2.38   bow/citadel weld seam
    z_mid_a = l * 0.250          # +4.25   citadel/stern weld seam
    z_core_end = l * 0.385       # +6.545  drive cluster anchor

    # ── 1. Primary lofted muscular hull + ventral armored keel spine ───────
    kit.hull_loft(parts, 'heavy.hull', H, st, hull_mat)

    by_mid = sf.bottom_y(st, 0.0, 0.0)
    kit.box(parts, 'heavy.keel.spine', A,
            (0.0, by_mid - 0.06, l * 0.02),
            (b * 0.28, 0.42, l * 0.58), hull_mat, bevel=0.06, segments=segs)

    # Properly tapered beveled dark-iron & copper wedge ram prow (detail 0+)
    bow_hw, bow_hh, bow_yo, _ = sf.section(st, z_bow_s)
    hw.ram_prow(parts, 'heavy.ram', z_ram_tip, z_bow_s + 0.36,
                bow_hw * 0.98, bow_hh * 0.96, hull_mat,
                courses=3, detail=detail, y_offset=bow_yo)

    if detail < 1:
        return

    # ── 2. Ventral skeletal salvage boom slung beneath ram & bow keel ──────
    boom_root_z = -l * 0.22
    boom_tip_z = -l * 0.465
    sv.salvage_boom(
        parts, glow, 'heavy.boom',
        root=(0.0, sf.bottom_y(st, boom_root_z, 0.0) + 0.24, boom_root_z),
        tip=(0.0, sf.bottom_y(st, z_bow_s, 0.0) - 0.92, boom_tip_z),
        mat=hull_mat, glow_mat=glow_mat,
        radius=0.078, jaw=0.62, detail=detail, bays=4)

    # ── 3. Butt-welded zone capture collars ────────────────────────────────
    for z_s, stag, ribs in (
        (z_bow_s + 0.08, 'ram-collar', 6),
        (z_mid_f, 'fwd-collar', 8),
        (z_mid_a, 'aft-collar', 8),
    ):
        hw_s, hh_s, yo_s, ch_s = sf.section(st, z_s)
        hw.capture_collar(parts, 'heavy.' + stag, hw_s, hh_s, yo_s, ch_s,
                          z_s, hull_mat, depth=0.38, ribs=ribs, detail=detail)

    # ── 4. FOUR ASYMMETRIC ARTICULATED GRAPPLING BOOMS ─────────────────────
    # Flaring from armored cheek/shoulder sockets, tips kept inside beam cap.
    booms = [
        # (name, side, root_z, root_y, tip_x, tip_y, tip_z, radius, jaw)
        ('boom-pf', -1.0, -l * 0.19,  0.10, -b * 0.39, -0.35, -l * 0.43, 0.115, 0.72),
        ('boom-sf',  1.0, -l * 0.16,  0.22,  b * 0.36, -0.18, -l * 0.38, 0.100, 0.62),
        ('boom-pa', -1.0,  l * 0.03, -0.25, -b * 0.40, -0.52, -l * 0.14, 0.095, 0.56),
        ('boom-sa',  1.0,  l * 0.07, -0.15,  b * 0.37, -0.40, -l * 0.08, 0.088, 0.52),
    ]
    for bname, sgn, rz, ry, tx, ty, tz, rad, jaw in booms:
        fx_r = sf.flank_x(st, rz, ry)
        root_pt = (sgn * max(fx_r - 0.36, 0.40), ry, rz)
        # Armored cheek sponsor pocket around grapple root
        kit.chamfer_block(parts, 'heavy.socket.' + bname, A,
                          (sgn * (fx_r - 0.06), ry, rz),
                          (0.62, 0.78, 1.15), hull_mat, chamfer=0.14, bevel=0.03)
        hw.grapple_arm(parts, glow, 'heavy.' + bname,
                       root_pt, (tx, ty, tz), hull_mat, glow_mat,
                       radius=rad, jaw=jaw, detail=detail)

    # ── 5. Stepped beveled armored command citadel & twin dorsal turrets ───
    z_bridge = l * 0.105
    ty_br = sf.top_y(st, z_bridge, 0.0)
    hw.armored_bridge(
        parts, glow, 'heavy.citadel',
        (0.0, ty_br - 0.12, z_bridge),
        width=b * 0.38, height=h * 0.26, length=l * 0.24,
        hull_mat=hull_mat, glow_mat=glow_mat, detail=detail,
        tiers=2, antennas=True)

    # Twin armored dorsal gun barbettes (forward port & aft starboard — deliberate offset)
    for tx, tz, ttag in ((-b * 0.15, -l * 0.18, 'fwd-p'), (b * 0.16, l * 0.22, 'aft-s')):
        ty_t = sf.top_y(st, tz, tx)
        hw.armored_turret(parts, glow, 'heavy.turret.' + ttag,
                          (tx, ty_t - 0.04, tz),
                          radius=0.52, height=0.64,
                          hull_mat=hull_mat, glow_mat=glow_mat,
                          detail=detail, barrels=2)

    # Recessed concealed weapon shutter wells (4 total)
    if detail >= 2:
        for sx, sz, wtag in (
            ( b * 0.16, -l * 0.17, 'fwd-s'),
            (-b * 0.18,  l * 0.20, 'aft-p'),
            (-b * 0.14, -l * 0.04, 'mid-p'),
            ( b * 0.14,  l * 0.00, 'mid-s'),
        ):
            ty_w = sf.top_y(st, sz, sx)
            hw.shutter_well(parts, 'heavy.shutter.' + wtag,
                            (sx, ty_w - 0.04, sz), hull_mat,
                            (0.68, 0.22, 1.25), plates=4, open_frac=0.0,
                            detail=detail)

    # ── 6. THREE SCULPTURAL MODULAR RANSOM / CARGO VAULTS ──────────────────
    # Vault A: heavy central forward deck ransom vault
    z_va = -l * 0.085
    ty_va = sf.top_y(st, z_va, 0.0)
    hw.vault_block(parts, glow, 'heavy.vault-a',
                   (0.0, ty_va + 0.52, z_va), hull_mat, glow_mat,
                   (1.92, 1.08, 2.35), detail=detail, pads=4)

    # Vault B: asymmetric port-flank armored prize vault pod
    z_vb = l * 0.06
    fx_vb = sf.flank_x(st, z_vb, 0.35)
    hw.vault_block(parts, glow, 'heavy.vault-b',
                   (-(fx_vb + 0.36), 0.35, z_vb), hull_mat, glow_mat,
                   (1.18, 1.22, 2.45), detail=detail, pads=4)

    # Vault C: compact starboard-aft vault pod
    if detail >= 2:
        z_vc = l * 0.175
        fx_vc = sf.flank_x(st, z_vc, 0.22)
        hw.vault_block(parts, glow, 'heavy.vault-c',
                       (fx_vc + 0.26, 0.22, z_vc), hull_mat, glow_mat,
                       (0.96, 1.02, 1.85), detail=detail, pads=4)

    # ── 7. Captured Donor Parts (Ferrous rib belt + Gilded Chain scale panel)
    if detail >= 2:
        # Donor 1: Ferrous Hegemony armour rib belt on port forward shoulder
        z_fr = -l * 0.21
        fr_x = -b * 0.15
        ty_fr = sf.top_y(st, z_fr, fr_x)
        fr_sz = (0.76, 0.34, 2.25)
        fr_cy = ty_fr + fr_sz[1] * 0.40 - 0.12
        dn.donor_ferrous_ribs(parts, glow, 'heavy.donor-ferrous',
                              (fr_x, fr_cy, z_fr), hull_mat, glow_mat,
                              fr_sz, detail, n_ribs=6)
        for wz, wtag in ((z_fr - 0.78, 'fwd'), (z_fr + 0.78, 'aft')):
            dn.weld_strap(parts, 'heavy.ferrous-strap.' + wtag,
                          (fr_x, fr_cy + fr_sz[1] * 0.48, wz),
                          hull_mat, (0.90, 0.07, 0.16), bolts=4, detail=detail)
        dn.cut_edge(parts, 'heavy.ferrous-cut',
                    (fr_x, fr_cy, z_fr - fr_sz[2] * 0.48),
                    hull_mat, (0.68, 0.26, 0.12), teeth=5, detail=detail)

        # Donor 2: Gilded Chain ceramic scale panel on starboard aft deck
        z_gc = l * 0.02
        gc_x = b * 0.16
        ty_gc = sf.top_y(st, z_gc, gc_x)
        gc_sz = (0.96, 0.24, 2.40)
        gc_cy = ty_gc + gc_sz[1] * 0.40 - 0.12
        dn.donor_gilded_panel(parts, glow, 'heavy.donor-gilded',
                              (gc_x, gc_cy, z_gc), hull_mat, glow_mat,
                              gc_sz, detail)
        for wz, wtag in ((z_gc - 0.85, 'fwd'), (z_gc + 0.85, 'aft')):
            dn.weld_strap(parts, 'heavy.gilded-strap.' + wtag,
                          (gc_x, gc_cy + gc_sz[1] * 0.56, wz),
                          hull_mat, (1.10, 0.07, 0.16), bolts=4, detail=detail)

    # ── 8. Beveled armor strakes, wrapped tally bands & amber work galleries
    sv.armor_strakes(parts, 'heavy.strake.mid', st, sf,
                     z_mid_f + 0.45, z_mid_a - 0.45, hull_mat, detail,
                     n_panels=5, side='both', proud=0.095)
    sv.dorsal_armor_strakes(parts, 'heavy.keel.plates', st, sf,
                            z_mid_f + 0.55, z_mid_a - 0.55, hull_mat, detail,
                            n_panels=4, proud=0.085, width_frac=0.68,
                            underside=True)

    # Bold wrapped dried-red + tarnished-copper tally bands unifying zones
    sv.wrapped_tally_band(parts, 'heavy.tally.fwd', st, sf,
                          z_center=-l * 0.22, band_len=1.45,
                          mat=hull_mat, detail=detail, side='both',
                          red_strokes=2, copper_strokes=2,
                          proud=0.10, wrap_deck=True)
    sv.wrapped_tally_band(parts, 'heavy.tally.aft', st, sf,
                          z_center=l * 0.19, band_len=1.35,
                          mat=hull_mat, detail=detail, side='both',
                          red_strokes=2, copper_strokes=2,
                          proud=0.10, wrap_deck=False)

    # Recessed warm amber mechanical bay galleries along lower flanks
    for face, ftag in (('x', 'stbd'), ('-x', 'port')):
        hw.recessed_amber_gallery(
            parts, glow, 'heavy.gallery.' + ftag,
            0.0, -h * 0.19, z_mid_f + 0.55, z_mid_a - 0.55,
            height=0.46, face=face, hull_mat=hull_mat, glow_mat=glow_mat,
            detail=detail, bays=6,
            surf=(lambda z, yy, s=(1.0 if face == 'x' else -1.0):
                  s * sf.flank_x(st, z, yy)))

    # ── 9. DELIBERATELY UNBALANCED CAPTURED STERN DRIVES ───────────────────
    # Port cluster: heavy main 4-nozzle cowling (upper-port) + auxiliary 2-nozzle pod (lower-port)
    p_main_z = z_core_end + 0.65      # +7.195, transom +8.20, nozzles ~+8.48
    hw.octagonal_drive_cowling(
        parts, glow, 'heavy.drive.port-main',
        loc=(-1.28, 0.34, p_main_z),
        half_w=1.24, half_h=1.08, length=2.05,
        nozzles=4, hull_mat=hull_mat, glow_mat=glow_mat, detail=detail,
        collar_role=A, use_torus=True)
    hw.octagonal_drive_cowling(
        parts, glow, 'heavy.drive.port-aux',
        loc=(-1.62, -0.92, z_core_end + 0.25),
        half_w=0.86, half_h=0.68, length=1.72,
        nozzles=2, hull_mat=hull_mat, glow_mat=glow_mat, detail=detail,
        collar_role=A, use_torus=True)

    # Starboard single: broad heavy 2-nozzle drive cowling (deliberate mismatch vs port)
    hw.octagonal_drive_cowling(
        parts, glow, 'heavy.drive.stbd',
        loc=(1.18, -0.10, z_core_end + 0.42),
        half_w=1.18, half_h=1.12, length=1.88,
        nozzles=2, hull_mat=hull_mat, glow_mat=glow_mat, detail=detail,
        collar_role=A, use_torus=True)

    # Central structural drive spine tying port & stbd cowlings solidly together
    kit.chamfer_block(parts, 'heavy.drive.spine', H,
                      (0.0, 0.0, z_core_end + 0.38),
                      (1.65, 1.88, 1.82), hull_mat, chamfer=0.32, bevel=0.05)

    # Twin armored beveled stern radiator wings
    if detail >= 2:
        hw.radiator_panel(parts, 'heavy.rad.port',
                          (-2.68, 0.38, z_core_end + 0.28),
                          hull_mat, (0.30, 1.95, 2.35), detail=detail)
        hw.radiator_panel(parts, 'heavy.rad.stbd',
                          (2.52, -0.06, z_core_end + 0.10),
                          hull_mat, (0.28, 1.72, 2.05), detail=detail)
