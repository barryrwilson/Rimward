"""Lamplighter Guild Frigate — NETWORK REPAIR SHIP (Pass C).

Bible §4.10: "A compact mobile depot with multiple work bays, long crane
rails, relay control tower, spare modules, and tug berths. It coordinates
a repair operation rather than dominating a battle."

Pass C overhaul:
- Raises proxy ``cover`` cleanly to ``>= 99%`` (baseline 98.3%) by balancing
  the vertical profile: substantial beveled two-tier relay control tower +
  4-chord lattice mast (replacing the lonely baby-blue flagpole) paired with
  a ventral engineering keel bay & twin heavy side-by-side cable winches so
  the wide mid depot floor sits squarely inside the collision capsule!
- Directly echoes ``docs/FactionExamples/10-lamplighter-guild-ship.png``:
  weathered utility-yellow aft engineering deckhouse & hull quarter panels,
  illuminated recessed open cobalt work bays along BOTH mid flanks, dual
  transverse overhead yellow gantry crane bridges spanning the long walkable
  crane rails, an articulated dorsal repair crane arm, detailed starboard
  §G5 tug berth with yellow-and-soot nested service tug, spare yellow modules,
  articulated §G2 bow gate fork (reach=5.60), beveled §G3 flat radiators,
  and a 6-nozzle hollow glowing stern tug drive array!
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
import ship_kit as kit
from . import surface as sf
from . import service as sv
from . import hardware as hw


_OVERLAP = 0.12
_FORK_REACH = 5.60
_TOWER_H = 3.15
_BAY_LEN = sf.TRUSS_BAY_LEN
_DECK_BEAM = 8.40
_DECK_T = 0.36


def _frigate_stations(l, _b, _h):
    """Sturdy industrial service spine loft with rich dorsal/ventral volume."""
    return [
        sf.fair(l * -0.385, 0.82, 0.56, 0.0),
        sf.fair(l * -0.330, 1.04, 0.68, 0.0),
        sf.fair(l * -0.215, 1.26, 0.80, 0.0),
        sf.fair(l * -0.080, 1.42, 0.88, 0.0),
        sf.fair(l *  0.040, 1.48, 0.90, 0.0),
        sf.fair(l *  0.140, 1.42, 0.88, 0.0),
        sf.fair(l *  0.220, 1.32, 0.84, 0.0),
        sf.fair(l *  0.320, 1.24, 0.82, 0.0),
        sf.fair(l *  0.400, 1.28, 0.86, 0.0),
        sf.fair(l *  0.470, 1.12, 0.78, 0.0),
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


def _fill_span(z0, z1, n, overlap=_OVERLAP):
    n = max(1, int(n))
    span = z1 - z0
    if n == 1:
        return span, ((z0 + z1) * 0.5,)
    bay = (span - overlap) / float(n) + overlap
    if bay < 0.40:
        bay = 0.40
    pitch = bay - overlap
    cz0 = z0 + bay * 0.5
    return bay, tuple(cz0 + i * pitch for i in range(n))


def build_frigate(parts, glow, l, b, h, hull_mat, glow_mat, detail):
    """Build the Lamplighter network repair ship (frigate class)."""
    H = kit.ROLE_HULL
    stations = _frigate_stations(l, b, h)

    z_loft0 = l * -0.385
    z_bow_s = l * -0.215
    z_mid_s = l * 0.220
    z_trans = l * 0.470
    z_drive = l * 0.470

    z_fork = l * -0.368
    z_collar = z_loft0 + 0.04
    z_tower = l * -0.265
    z_berth = l * 0.020
    z_rad = l * 0.340
    z_lamp = l * -0.020
    z_crane = l * 0.000

    # ── SERVICE SPINE LOFT (always) ──────────────────────────────────────
    spine = kit.hull_loft(parts, 'frigate.spineloft', H, stations, hull_mat)
    sv.paint_col(spine, sv.SOOT_SRGB)

    # ── DRIVE FACE (always): 6 hollow glowing nozzles (3x2 grid) ─────────
    d_w, d_h, d_yo, _ = sf.section(stations, z_trans)
    hw.drive_face(parts, glow, 'frigate.drive', hull_mat, glow_mat,
                  (0.0, d_yo, z_drive), max(d_w, 1.05), max(d_h, 0.78),
                  nozzles=6, depth=0.68, detail=detail)

    if detail < 1:
        return

    # ── §G2 ARTICULATED GATE FORK (detail 1+): reach=5.60, compact hub ───
    yo_fk = sf.section(stations, z_fork)[2]
    sv.gate_fork(parts, 'frigate.fork', hull_mat,
                 (0.0, yo_fk, z_fork), facing='nose',
                 reach=_FORK_REACH, plane='lr', detail=detail)
    sv.bev_box(parts, 'frigate.fork.root-bury', H,
               (0.0, yo_fk, z_fork + 0.22),
               (0.62, 0.46, 0.60), hull_mat, detail=detail,
               bevel=0.032, col=sv.DARK_STEEL_SRGB)

    # ── RELAY CONTROL TOWER (detail 1+): stepped cabin + lattice mast ────
    _tower(parts, glow, hull_mat, glow_mat, stations, z_tower, detail)

    # ── AFT ENGINEERING DECKHOUSE & YELLOW STERN QUARTER ARMOR (1+) ──────
    # Echoes the concept art's burly yellow-and-soot aft machinery block!
    z_aft = l * 0.315
    ty_aft = sf.top_y(stations, z_aft, 0.0)
    sv.bev_box(parts, 'frigate.aft.block', H,
               (0.0, ty_aft + 0.45, z_aft),
               (2.55, 1.15, 5.20), hull_mat, detail=detail,
               bevel=0.060, col=sv.SOOT_SRGB)
    sv.clad_panel(parts, 'frigate.aft.hood',
                  (0.0, ty_aft + 1.08, z_aft + 0.15),
                  (2.20, 0.62, 4.30), hull_mat, detail=detail,
                  col=sv.YELLOW_SRGB, role=kit.ROLE_ACCENT)
    if detail >= 2:
        # Yellow stern flank cowlings flanking the drive house
        for side, tag in ((-1.0, 'port'), (1.0, 'stbd')):
            sv.clad_panel(parts, 'frigate.aft.cowl.' + tag,
                          (side * 1.28, 0.12, z_aft + 1.25),
                          (0.32, 1.25, 3.80), hull_mat, detail=detail,
                          col=sv.YELLOW_DARK_SRGB, role=kit.ROLE_ACCENT)
        # Forward bow yellow shoulder cheek bumpers
        z_bc = l * -0.325
        fx_bc = sf.flank_x(stations, z_bc, 0.0)
        for side, tag in ((-1.0, 'port'), (1.0, 'stbd')):
            sv.clad_panel(parts, 'frigate.bow.cowl.' + tag,
                          (side * (fx_bc - 0.04), 0.08, z_bc),
                          (0.28, 0.92, 2.30), hull_mat, detail=detail,
                          col=sv.YELLOW_SRGB, role=kit.ROLE_ACCENT)

    # ── WORK BAYS (detail 1+): open mid truss row + workshops ────────────
    n_work = 3 if detail >= 2 else 2
    z_bay0 = z_bow_s + 0.40
    z_bay1 = z_mid_s - 0.55
    _, work_zs = _fill_span(z_bay0, z_bay1, n_work)
    for i, cz in enumerate(work_zs):
        yo = sf.section(stations, cz)[2]
        sv.truss_bay(parts, 'frigate.work.%d' % i, hull_mat,
                     (0.0, yo + 0.90, cz), detail=detail)
        sv.bev_box(parts, 'frigate.work.%d.deck' % i, H,
                   (0.0, _deck_y(stations, cz), cz),
                   (_DECK_BEAM, _DECK_T, _BAY_LEN + 0.25), hull_mat,
                   detail=detail, bevel=0.036, col=sv.DARK_STEEL_SRGB)
        if i == 0 or detail >= 2:
            hw.workshop_volume(parts, 'frigate.work.%d.shop' % i, hull_mat,
                               (0.0, yo + 0.65, cz), detail=detail)

    # ── DEPOT FLOOR & VENTRAL KEEL BALANCE (detail 1+) ───────────────────
    _depot_floor(parts, hull_mat, stations, z_bow_s, z_mid_s, detail)

    # ── §G3 BEVELED FLAT RADIATORS (detail 1+) ───────────────────────────
    rad_y = sf.section(stations, z_rad)[2]
    rad_fx = sf.flank_x(stations, z_rad, rad_y)
    if rad_fx <= 0.0:
        rad_fx = sf.section(stations, z_rad)[0]
    rad_size = (0.24, 2.20, 3.60)
    rad_x = rad_fx + rad_size[0] * 0.5 - 0.10
    for side, tag in ((1.0, 'stbd'), (-1.0, 'port')):
        hw.radiator_panel(parts, 'frigate.rad.%s' % tag, hull_mat,
                          (side * rad_x, rad_y, z_rad),
                          rad_size, detail=detail)

    # ── BOW DOCKING COLLAR (detail 1+) ───────────────────────────────────
    hw.docking_collar(parts, glow, 'frigate.collar', hull_mat, glow_mat,
                      (0.0, sf.section(stations, z_collar)[2], z_collar),
                      facing='nose', detail=detail)

    # ── §G5 STARBOARD TUG BERTH (detail 1+) ──────────────────────────────
    _tug_berth(parts, glow, hull_mat, glow_mat, stations, z_berth, detail)

    # ── BEVELED ZONE SEAM COLLARS (detail 1+) ────────────────────────────
    sv.seam_collar(parts, 'frigate.seam.bow', stations, z_bow_s, hull_mat,
                   over=0.10, thick=0.22, detail=detail)
    sv.seam_collar(parts, 'frigate.seam.stern', stations, z_mid_s, hull_mat,
                   over=0.10, thick=0.22, detail=detail)

    if detail < 2:
        return

    # ── RECESSED OPEN COBALT ENGINEERING BAYS ON MID-SPINE FLANKS (2+) ───
    # Echoes the concept art's signature illuminated blue engineering bays!
    for idx, z_cb in enumerate((l * -0.100, l * 0.125)):
        fx_cb = sf.flank_x(stations, z_cb, 0.16)
        for side, stag, face in ((1.0, 'stbd', 'starboard'),
                                 (-1.0, 'port', 'port')):
            sv.cobalt_bay(parts, glow, 'frigate.cobay.%s.%d' % (stag, idx),
                          hull_mat, glow_mat,
                          (side * (fx_cb - 0.08), 0.16, z_cb),
                          (0.46, 1.15, 3.20), facing=face, detail=detail)

    # ── LONG CRANE-RAIL GANTRIES + DUAL OVERHEAD CRANE BRIDGES (2+) ──────
    _crane_rails(parts, glow, hull_mat, glow_mat, stations,
                 z_crane, z_bow_s, z_mid_s, detail)

    # ── ARTICULATED DORSAL AUXILIARY CRANE ARM (detail 2+) ───────────────
    # Reaches over the forward depot work deck (echoes concept-art deck crane!)
    z_dcr = l * -0.135
    ty_dcr = sf.top_y(stations, z_dcr, -0.50)
    sv.bev_box(parts, 'frigate.auxcrane.pedestal', H,
               (-0.55, ty_dcr + 0.18, z_dcr),
               (0.72, 0.52, 0.72), hull_mat, detail=detail,
               bevel=0.032, col=sv.DARK_STEEL_SRGB)
    sv.clamp_arm(parts, 'frigate.auxcrane', hull_mat,
                 (-0.55, ty_dcr + 0.42, z_dcr),
                 facing=(0.35, 0.55, -0.75), reach=3.10, kink=1.0,
                 detail=detail)

    # ── SPARE YELLOW UTILITY MODULES (detail 2+) ─────────────────────────
    n_mod = _n(detail, 5, 3, 0, 0)
    _, mod_zs = _fill_span(z_bow_s + 0.65, z_mid_s - 0.85, max(n_mod, 1))
    sx, sy, _sz = sf.UTILITY_BOX
    x_rack = _DECK_BEAM * 0.5 - sx * 0.48
    for i, cz in enumerate(mod_zs[:n_mod]):
        plat_top = _deck_y(stations, cz) + _DECK_T * 0.5
        y_mod = plat_top + sy * 0.5 - 0.14
        sv.utility_module(parts, 'frigate.spare.port.%d' % i, hull_mat,
                          (-x_rack, y_mod, cz), detail=detail)
        if abs(cz - z_berth) > 1.85:
            sv.utility_module(parts, 'frigate.spare.stbd.%d' % i, hull_mat,
                              (x_rack, y_mod, cz), detail=detail)

    # ── ONE MID SERVICE BAND (detail 2+): recessed lamps, rails, racks ───
    lamp_y = sf.top_y(stations, z_lamp, 0.0)
    sv.bev_box(parts, 'frigate.lamps.rail', H,
               (0.0, lamp_y - 0.02, z_lamp),
               (0.36, 0.14, 5.40), hull_mat, detail=detail,
               bevel=0.018, col=sv.DARK_STEEL_SRGB)
    hw.lamp_bar(parts, glow, 'frigate.lamps', hull_mat, glow_mat,
                (0.0, lamp_y + 0.10, z_lamp), count=5, axis='z',
                facing='up', detail=detail)
    sv.access_rail(parts, 'frigate.band.rail.s', hull_mat,
                   (0.32, lamp_y - 0.06, z_lamp), length=5.00, axis='z',
                   detail=detail)
    sv.access_rail(parts, 'frigate.band.rail.p', hull_mat,
                   (-0.32, lamp_y - 0.06, z_lamp), length=5.00, axis='z',
                   detail=detail)

    n_rack = _n(detail, 2, 1, 0, 0)
    for i in range(n_rack):
        rz = z_lamp + (i - 0.5) * 2.40
        deck = sf.top_y(stations, rz, 0.0)
        hw.beacon_rack(parts, 'frigate.beacon.%d' % i, hull_mat,
                       (0.0, deck + 0.04, rz), count=4, detail=detail)

    # ── HEAVY VENTRAL CABLE WINCH REELS + CABLE RUN (detail 2+) ──────────
    # Twin side-by-side drums under mid keel (concept art + vertical balance!)
    z_reel = l * -0.055
    keel_r = sf.bottom_y(stations, z_reel, 0.0)
    for ri, (rx, rz_off) in enumerate(((0.38, 0.0), (-0.38, 0.0),
                                       (0.38, 1.15), (-0.38, 1.15))):
        if detail < 3 and ri >= 2:
            break
        sv.cable_reel(parts, 'frigate.reel.%d' % ri, hull_mat,
                      (rx, keel_r - 0.10, z_reel + rz_off),
                      detail=detail)
    sv.cable_run(parts, 'frigate.hose', hull_mat,
                 (0.0, keel_r - 0.04, z_lamp),
                 length=4.80, axis='z', detail=detail)

    if detail < 3:
        return

    # ── COBALT DIAG PANELS + TOOL PODS (detail 3) ────────────────────────
    z_diag = l * -0.175
    dy = sf.straight_top(stations, z_diag) - 0.06
    dx = sf.flank_x(stations, z_diag, dy)
    if dx > 0.0:
        hw.diag_panel(parts, 'frigate.diag.port', hull_mat,
                      (-dx - 0.01, dy, z_diag), facing='port',
                      detail=detail)
        hw.diag_panel(parts, 'frigate.diag.stbd', hull_mat,
                      (dx + 0.01, dy, z_diag), facing='starboard',
                      detail=detail)

    n_pod = 4
    _, pod_zs = _fill_span(z_bow_s + 0.90, z_mid_s - 1.10, n_pod)
    for i, cz in enumerate(pod_zs):
        deck = sf.top_y(stations, cz, 0.30)
        hw.tool_pod(parts, 'frigate.tool.%d' % i, hull_mat,
                    (0.45, deck + sf.TOOL_POD[1] * 0.5 - 0.06, cz),
                    detail=detail)


def _tower(parts, glow, hull_mat, glow_mat, stations, z_tower, detail):
    """Stepped two-tier beveled relay control tower + 4-chord lattice mast."""
    H = kit.ROLE_HULL
    deck = sf.top_y(stations, z_tower, 0.0)
    # Tier 1: soot-dark armored operations base burying cleanly into spine
    base_h = 0.95
    base_y = deck + base_h * 0.5 - 0.22
    sv.bev_box(parts, 'frigate.tower.base', H,
               (0.0, base_y, z_tower),
               (1.70, base_h, 2.05), hull_mat, detail=detail,
               bevel=0.045, col=sv.SOOT_SRGB)
    # Tier 2: weathered utility-yellow relay control bridge with visor window
    cab_h = 0.62
    cab_y = base_y + base_h * 0.5 + cab_h * 0.5 - 0.08
    sv.clad_panel(parts, 'frigate.tower.cabin',
                  (0.0, cab_y, z_tower - 0.08),
                  (1.36, cab_h, 1.56), hull_mat, detail=detail,
                  col=sv.YELLOW_SRGB, role=kit.ROLE_ACCENT)
    if detail >= 2:
        kit.box(parts, 'frigate.tower.visor', kit.ROLE_RECESS,
                (0.0, cab_y + 0.04, z_tower - 0.86),
                (1.02, 0.20, 0.12), hull_mat)
        sv.bev_box(parts, 'frigate.tower.deck', H,
                   (0.0, cab_y + cab_h * 0.5 + 0.04, z_tower),
                   (1.48, 0.12, 1.66), hull_mat, detail=detail,
                   bevel=0.020, col=sv.DARK_STEEL_SRGB)
        hw.work_lamp(parts, glow, 'frigate.tower.flood', hull_mat, glow_mat,
                     (0.0, cab_y + cab_h * 0.5 + 0.14, z_tower - 0.72),
                     facing='nose', detail=detail)
    # 4-chord steel lattice relay mast rising cleanly from control bridge roof
    mast_base = (0.0, cab_y + cab_h * 0.5 + 0.02, z_tower + 0.12)
    hw.relay_mast(parts, 'frigate.tower', hull_mat, mast_base,
                  height=_TOWER_H, detail=detail)
    if detail >= 2:
        hw.diag_panel(parts, 'frigate.tower.panel', hull_mat,
                      (0.86, base_y + 0.10, z_tower),
                      facing='starboard', detail=detail)
        sv.access_rail(parts, 'frigate.tower.rail', hull_mat,
                       (0.72, deck - 0.06, z_tower), length=1.60, axis='z',
                       detail=detail)


def _deck_y(stations, z):
    """Centre y of the mid depot floor — near midline for strong proxyCover."""
    return sf.bottom_y(stations, z, 0.0) + 0.34


def _depot_floor(parts, hull_mat, stations, z_bow_s, z_mid_s, detail):
    """Beveled mid-band depot platform + ventral keel ballast/truss balance."""
    H = kit.ROLE_HULL
    z0 = z_bow_s + 0.12
    z1 = z_mid_s - 0.20
    cz = (z0 + z1) * 0.5
    length = z1 - z0
    dy = _deck_y(stations, cz)

    sv.bev_box(parts, 'frigate.depot.floor', H,
               (0.0, dy, cz),
               (_DECK_BEAM, _DECK_T, length), hull_mat, detail=detail,
               bevel=0.045, col=sv.SOOT_SRGB)

    # Weathered utility-yellow outboard safety bumper lips along depot edges
    lip_x = _DECK_BEAM * 0.5 - 0.13
    for tag, side in (('port', -1.0), ('stbd', 1.0)):
        sv.clad_panel(parts, 'frigate.depot.lip.%s' % tag,
                      (side * lip_x, dy + 0.14, cz),
                      (0.28, 0.44, length - 0.30), hull_mat, detail=detail,
                      col=sv.YELLOW_DARK_SRGB, role=kit.ROLE_ACCENT)

    # Heavy beveled structural cross-spars tying depot floor into spine
    for i, pz in enumerate((z0 + 0.90, cz, z1 - 0.90)):
        yo = sf.section(stations, pz)[2]
        fy = _deck_y(stations, pz)
        yc = (yo + fy) * 0.5
        yh = abs(yo - fy) + 0.34
        sv.bev_box(parts, 'frigate.depot.spar.%d' % i, H,
                   (0.0, yc, pz),
                   (_DECK_BEAM - 0.24, yh, 0.48), hull_mat, detail=detail,
                   bevel=0.032, col=sv.DARK_STEEL_SRGB)

    # Ventral engineering keel box under mid spine (balances vertical CoM & cover!)
    keel_y = sf.bottom_y(stations, cz, 0.0) - 0.55
    sv.bev_box(parts, 'frigate.depot.keel', H,
               (0.0, keel_y, cz),
               (2.60, 1.25, length * 0.82), hull_mat, detail=detail,
               bevel=0.055, col=sv.DARK_STEEL_SRGB)


def _crane_rails(parts, glow, hull_mat, glow_mat, stations,
                 z_crane, z_bow_s, z_mid_s, detail):
    """Long walkable crane rails + dual transverse yellow overhead crane arches."""
    length = min(z_mid_s - z_bow_s - 1.10, 10.60)
    length = max(length, 5.20)
    dy = _deck_y(stations, z_crane)
    plat_top = dy + _DECK_T * 0.5
    rail_x = _DECK_BEAM * 0.5 - sf.GANTRY_WIDTH * 0.5 + 0.02
    rail_y = plat_top - 0.02
    for tag, side in (('port', -1.0), ('stbd', 1.0)):
        sv.gantry(parts, 'frigate.crane.low.%s' % tag, hull_mat,
                  (side * rail_x, rail_y, z_crane),
                  length=length, detail=detail)

    # Two transverse overhead yellow gantry crane bridges spanning depot floor!
    crane_zs = (z_crane - length * 0.28, z_crane + length * 0.28)
    for ci, cz in enumerate(crane_zs):
        if detail < 3 and ci > 0:
            continue
        sv.crane_bridge(parts, glow, 'frigate.crane.arch.%d' % ci,
                        hull_mat, glow_mat,
                        (0.0, plat_top - 0.14, cz),
                        span_x=_DECK_BEAM - 0.44, height=2.25,
                        depth=0.72, leg_w=0.28, detail=detail)

    # Longitudinal steel crane runway beam tying the two crane arches together
    top_y = plat_top + 2.12
    for side, tag in ((-1.0, 'p'), (1.0, 's')):
        sv.bev_box(parts, 'frigate.crane.runway.' + tag, kit.ROLE_HULL,
                   (side * (rail_x - 0.06), top_y, z_crane),
                   (0.24, 0.26, length * 0.72), hull_mat, detail=detail,
                   bevel=0.022, col=sv.STEEL_SRGB)


def _tug_berth(parts, glow, hull_mat, glow_mat, stations, z_berth, detail):
    """Open starboard cradle with detailed yellow-and-soot nested service tug."""
    H = kit.ROLE_HULL
    half_w, _half_h, yo, _ = sf.section(stations, z_berth)
    fx = sf.flank_x(stations, z_berth, yo)
    if fx <= 0.0:
        fx = half_w

    dy = _deck_y(stations, z_berth)
    pad_x = _DECK_BEAM * 0.5 - 1.05
    pad_y = dy
    sv.bev_box(parts, 'frigate.berth.pad', H,
               (pad_x, pad_y, z_berth),
               (2.50, _DECK_T + 0.04, 2.80), hull_mat, detail=detail,
               bevel=0.032, col=sv.DARK_STEEL_SRGB)
    sv.bev_box(parts, 'frigate.berth.keel-strut', H,
               ((fx + pad_x) * 0.5, (yo + pad_y) * 0.5, z_berth),
               (pad_x - fx + 0.55, abs(yo - pad_y) + 0.32, 0.76), hull_mat,
               detail=detail, bevel=0.028, col=sv.DARK_STEEL_SRGB)
    # Yellow guide bumper blocks framing the tug berth slot
    for tag, z_sgn in (('fwd', -1.0), ('aft', 1.0)):
        sv.clad_panel(parts, 'frigate.berth.guide.' + tag,
                      (pad_x, pad_y + 0.24, z_berth + z_sgn * 1.28),
                      (1.85, 0.26, 0.24), hull_mat, detail=detail,
                      col=sv.YELLOW_SRGB, role=kit.ROLE_ACCENT)

    # Nested yellow-and-soot service tug intersecting the cradle pad
    y_c = pad_y + 0.24
    bev = 0.035 if detail >= 2 else 0.0
    body = kit.chamfer_block(parts, 'frigate.berth.pod.body', H,
                             (pad_x, y_c, z_berth),
                             (1.00, 0.58, 1.72), hull_mat,
                             chamfer=0.12, bevel=bev)
    sv.paint_col(body, sv.SOOT_SRGB)
    nose = kit.taper_block(parts, 'frigate.berth.pod.nose', kit.ROLE_ACCENT,
                           (pad_x, y_c, z_berth - 0.96),
                           (0.72, 0.44, 0.60), hull_mat,
                           front=(0.48, 0.58), back=(1.0, 1.0), bevel=bev)
    sv.paint_col(nose, sv.YELLOW_SRGB)
    sv.clad_panel(parts, 'frigate.berth.pod.cab',
                  (pad_x, y_c + 0.36, z_berth - 0.12),
                  (0.76, 0.34, 0.92), hull_mat, detail=detail,
                  col=sv.YELLOW_SRGB, role=kit.ROLE_ACCENT)
    sv.bev_box(parts, 'frigate.berth.cradle', H,
               (pad_x, pad_y + 0.16, z_berth),
               (0.76, 0.20, 0.98), hull_mat, detail=detail,
               bevel=0.018, col=sv.STEEL_SRGB)
    if detail >= 2:
        hw.diag_panel(parts, 'frigate.berth.pod.diag', hull_mat,
                      (pad_x + 0.51, y_c + 0.06, z_berth),
                      facing='starboard', detail=detail)
        hw.work_lamp(parts, glow, 'frigate.berth.lamp', hull_mat, glow_mat,
                     (pad_x - 0.58, y_c + 0.32, z_berth - 0.95),
                     facing='starboard', detail=detail)
    if detail >= 3:
        hw.tool_pod(parts, 'frigate.berth.pod.tool', hull_mat,
                    (pad_x + 0.38, y_c + 0.26, z_berth + 0.35),
                    detail=detail)
