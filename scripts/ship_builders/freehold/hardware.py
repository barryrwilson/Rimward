"""Freehold Compact Pass C shared architectural hardware.

Inspired directly by docs/FactionExamples/03-freehold-compact-ship.png and
docs/FactionShipDesignBible.md §4.3 ("a home that happens to fly — barn red,
weathered cream, faded blue, bare metal, warm windows; greenhouses, water
tanks, external tools, and visible rescue gear").

Craft rules enforced across every helper:
  - Multi-segment bevels (segments=2 at detail >= 3) so weighted normals
    produce crisp specular edge highlights with zero flat-faceted LEGO stacking.
  - High-segment smooth cylinders (16–24 sides at detail >= 3) for curved
    barrels, water tanks, engine bells, and turrets.
  - Zero kit.greeble_field micro-speckles and zero flat kit.plate_grid waffles.
  - Hollow torus-bezeled glowing stern drive nozzles with proud amber cores
    inside dark recessed throats (never occluded by solid cylinder caps).
  - Real 3D raked panoramic greenhouse canopies with glowing warm amber bays
    recessed behind crisp dark structural mullions and beveled armored brows.
  - Every part overlaps its host cleanly (>= 0.08–0.14 u) so voxel island
    probes always report ONE CONNECTED BODY across every LOD.
"""
import math
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
import ship_kit as kit

from . import surface as sf


_BURY = 0.12


def glow_tag(obj):
    if obj:
        obj['skin_role'] = 'glow'
    return obj


def _segs(detail):
    return 2 if detail >= 3 else 1


def _cyl_v(detail, hi=18, mid=14, lo=10):
    if detail >= 3:
        return hi
    if detail >= 2:
        return mid
    return lo


# =============================================================================
# 1. PANORAMIC RAKED GREENHOUSE CANOPY
# =============================================================================

def greenhouse_canopy(parts, glow, name, loc, width, height, length,
                      hull_mat, glow_mat, detail,
                      rake=0.42, mullions=4,
                      roof_role=kit.ROLE_ARMOUR,
                      sill_role=kit.ROLE_HULL,
                      side_glass=True):
    """Build a raked multi-pane Freehold greenhouse cockpit / bridge canopy.

    loc -- (cx, y_base, cz) where y_base is the deck surface the canopy sits on.
           The canopy buries 0.12 u below y_base for rock-solid connectivity.
    width, height, length -- full exterior extents of the canopy assembly.
    rake -- fraction of length taken by the forward sloped glass face (0.25–0.55).
    """
    cx, y0, cz = loc
    hw = width * 0.5
    hl = length * 0.5
    z_front = cz - hl
    z_back = cz + hl
    z_brow = z_front + length * max(0.20, min(0.60, rake))
    segs = _segs(detail)
    bev = min(height * 0.10, width * 0.06, 0.06) if detail >= 2 else 0.02

    # Base armored sill collar burying into deck
    sill_h = max(height * 0.24, 0.14)
    kit.box(parts, name + '.sill', sill_role,
            (cx, y0 + sill_h * 0.5 - _BURY * 0.5, cz + length * 0.03),
            (width * 1.04, sill_h + _BURY, length * 1.02),
            hull_mat, bevel=bev * 0.8, segments=segs)

    # Solid aft cabin enclosure behind the greenhouse bays (pulled aft enough
    # so side_glass wraps clearly around the front-quarter cabin corners)
    aft_len = max(z_back - z_brow - length * 0.06, length * 0.28) if side_glass else max(z_back - z_brow + length * 0.12, length * 0.34)
    aft_z = z_back - aft_len * 0.5 + 0.02
    aft_h = height * 0.94
    kit.chamfer_block(parts, name + '.aft-house', roof_role,
                      (cx, y0 + aft_h * 0.5 - 0.04, aft_z),
                      (width * 0.94, aft_h + 0.08, aft_len),
                      hull_mat, chamfer=min(width, aft_h) * 0.22,
                      bevel=bev * 0.8)

    # Dark glazed interior backing core (sloped loft)
    # Runs from bow sill up-and-back to roof brow, then into aft house
    glass_y0 = y0 + sill_h * 0.55
    glass_y1 = y0 + height * 0.94
    top_hw = hw * 0.80
    base_hw = hw * 0.95

    # Glowing sloped greenhouse volume (slightly proud of dark backing, framed by mullions)
    if detail >= 1:
        # Inner dark structural core inside the glass so there are no hollow gaps
        core_st = [
            sf.fair(z_front + 0.06, base_hw * 0.88, (glass_y1 - glass_y0) * 0.20,
                    glass_y0 + (glass_y1 - glass_y0) * 0.18, k=0.28),
            sf.fair(z_brow + 0.04, top_hw * 0.90, (glass_y1 - glass_y0) * 0.44,
                    (glass_y0 + glass_y1) * 0.50, k=0.28),
            sf.fair(z_back - aft_len * 0.45, top_hw * 0.88, (glass_y1 - glass_y0) * 0.44,
                    (glass_y0 + glass_y1) * 0.50, k=0.28),
        ]
        kit.hull_loft(parts, name + '.core', kit.ROLE_RECESS, core_st, hull_mat)

        # Warm glowing amber glass volume — raked loft wrapping the forward greenhouse
        gl_w_bot = base_hw * 0.94
        gl_w_top = top_hw * 0.95
        gl_hh_bot = max((glass_y1 - glass_y0) * 0.20, 0.06)
        gl_hh_mid = (glass_y1 - glass_y0) * 0.47
        gl_z_end = (z_back - aft_len * 0.72) if side_glass else z_brow + 0.10
        gl_st = [
            (z_front + 0.03, gl_w_bot, gl_hh_bot,
             glass_y0 + gl_hh_bot * 0.70, gl_hh_bot * 0.35),
            (z_brow, gl_w_top, gl_hh_mid,
             (glass_y0 + glass_y1) * 0.50, min(gl_w_top, gl_hh_mid) * 0.22),
            (gl_z_end, gl_w_top * 0.99, gl_hh_mid * 0.96,
             (glass_y0 + glass_y1) * 0.50, min(gl_w_top, gl_hh_mid) * 0.22),
        ]
        gl_obj = kit.hull_loft(glow, name + '.greenhouse-glass',
                               kit.ROLE_RECESS, gl_st, glow_mat)
        glow_tag(gl_obj)

    # Beveled armored roof visor cap overhanging the top of the greenhouse
    roof_len = (z_back - z_brow) + length * 0.10
    roof_z = z_brow - length * 0.04 + roof_len * 0.5
    roof_t = max(height * 0.16, 0.10)
    kit.box(parts, name + '.roof-cap', roof_role,
            (cx, y0 + height - roof_t * 0.35, roof_z),
            (width * 0.84, roof_t, roof_len),
            hull_mat, bevel=bev, segments=segs)

    # Rolled drip brow across the leading roof edge (catches a crisp specular line)
    if detail >= 2:
        brow_r = max(height * 0.052, 0.032)
        kit.cyl(parts, name + '.brow-bar', kit.ROLE_TRIM,
                (cx, y0 + height - roof_t * 0.32, z_brow - 0.02),
                brow_r, width * 0.80, hull_mat,
                rotation=sf.CYL_ALONG_X, vertices=_cyl_v(detail, 12, 10, 8))

    # Crisp dark structural mullions dividing the warm greenhouse panes
    if detail >= 1:
        n_mull = max(2, mullions if detail >= 2 else min(2, mullions))
        m_rad = max(min(width, height) * 0.042, 0.030)
        m_verts = 8 if detail >= 3 else 6
        # Vertical/raked front windshield mullions (slightly proud of glass slope)
        for i in range(n_mull):
            frac = -1.0 + 2.0 * i / float(n_mull - 1) if n_mull > 1 else 0.0
            bx = cx + frac * base_hw * 0.94
            tx = cx + frac * top_hw * 0.94
            kit.strut(parts, '%s.mullion-f.%02d' % (name, i), kit.ROLE_RECESS,
                      (bx, glass_y0 - 0.04, z_front - 0.01),
                      (tx, glass_y1 + 0.02, z_brow - 0.03),
                      hull_mat, radius=m_rad, vertices=m_verts)

        # Mid-height horizontal windshield crossbar
        if detail >= 2:
            mid_z = (z_front + z_brow) * 0.50 - 0.02
            mid_y = (glass_y0 + glass_y1) * 0.50
            mid_hw = (base_hw + top_hw) * 0.48
            kit.strut(parts, name + '.crossbar-f', kit.ROLE_RECESS,
                      (cx - mid_hw, mid_y, mid_z),
                      (cx + mid_hw, mid_y, mid_z),
                      hull_mat, radius=m_rad * 0.95, vertices=m_verts)

        # Side greenhouse corner pillars & mid-mullions
        if side_glass and detail >= 2:
            z_side_end = z_back - aft_len * 0.72
            for sign, stag in ((-1.0, 'port'), (1.0, 'stbd')):
                # Top side rail
                kit.strut(parts, '%s.siderail-top.%s' % (name, stag),
                          kit.ROLE_RECESS,
                          (cx + sign * (top_hw * 0.96), glass_y1 - 0.02, z_brow),
                          (cx + sign * (top_hw * 0.96), glass_y1 - 0.02, z_side_end),
                          hull_mat, radius=m_rad, vertices=m_verts)
                # Mid side vertical pillar
                z_sm = (z_brow + z_side_end) * 0.50
                kit.strut(parts, '%s.side-pillar.%s' % (name, stag),
                          kit.ROLE_RECESS,
                          (cx + sign * (base_hw * 0.95), glass_y0 - 0.04, z_sm),
                          (cx + sign * (top_hw * 0.96), glass_y1 + 0.02, z_sm),
                          hull_mat, radius=m_rad, vertices=m_verts)


# =============================================================================
# 2. RECESSED CABIN WINDOW BANK (BEHIND MULLIONS & EAVES)
# =============================================================================

def recessed_window_bank(parts, glow, name, loc, count, spacing, face,
                         hull_mat, glow_mat, detail,
                         pane_w=0.22, pane_h=0.14,
                         frame_role=kit.ROLE_TRIM):
    """Recessed warm cabin window row framed by eaves, sill, and mullions.

    loc  -- centre on the host hull/module outer surface.
    face -- 'x', '-x', '-z', or 'z' (outward normal direction).
    """
    if detail < 2 or count < 1:
        return
    x, y, z = loc
    n = count if detail >= 3 else max(1, (count + 1) // 2)
    run = max((n - 1) * spacing + pane_w + 0.14, pane_w + 0.18)
    segs = _segs(detail)
    bev = 0.015 if detail >= 3 else 0.0

    # Orientation: normal axis vs span axis
    if face in ('x', '-x'):
        sgn = 1.0 if face == 'x' else -1.0
        # Recessed dark frame box buried into flank
        kit.box(parts, name + '.well', kit.ROLE_RECESS,
                (x - sgn * 0.03, y, z),
                (0.14, pane_h + 0.10, run),
                hull_mat)
        # Upper eave & lower sill
        for ey, etag in ((pane_h * 0.5 + 0.045, 'eave'),
                         (-pane_h * 0.5 - 0.045, 'sill')):
            kit.box(parts, '%s.%s' % (name, etag), frame_role,
                    (x + sgn * 0.015, y + ey, z),
                    (0.14, 0.055, run + 0.04),
                    hull_mat, bevel=bev, segments=segs)
        # Warm glowing panes seated into the dark well
        start = -(n - 1) * spacing * 0.5
        for i in range(n):
            pz = z + start + i * spacing
            p = kit.box(glow, '%s.pane.%02d' % (name, i), kit.ROLE_RECESS,
                        (x + sgn * 0.015, y, pz),
                        (0.08, pane_h, pane_w), glow_mat)
            glow_tag(p)
        # Vertical mullions between panes
        if n > 1 and detail >= 3:
            for i in range(n - 1):
                mz = z + start + (i + 0.5) * spacing
                kit.box(parts, '%s.mul.%02d' % (name, i), kit.ROLE_RECESS,
                        (x + sgn * 0.035, y, mz),
                        (0.08, pane_h + 0.06, max(spacing - pane_w, 0.055)),
                        hull_mat)
    else:
        sgn = 1.0 if face == 'z' else -1.0
        kit.box(parts, name + '.well', kit.ROLE_RECESS,
                (x, y, z - sgn * 0.03),
                (run, pane_h + 0.10, 0.14),
                hull_mat)
        for ey, etag in ((pane_h * 0.5 + 0.045, 'eave'),
                         (-pane_h * 0.5 - 0.045, 'sill')):
            kit.box(parts, '%s.%s' % (name, etag), frame_role,
                    (x, y + ey, z + sgn * 0.015),
                    (run + 0.04, 0.055, 0.14),
                    hull_mat, bevel=bev, segments=segs)
        start = -(n - 1) * spacing * 0.5
        for i in range(n):
            px = x + start + i * spacing
            p = kit.box(glow, '%s.pane.%02d' % (name, i), kit.ROLE_RECESS,
                        (px, y, z + sgn * 0.015),
                        (pane_w, pane_h, 0.08), glow_mat)
            glow_tag(p)
        if n > 1 and detail >= 3:
            for i in range(n - 1):
                mx = x + start + (i + 0.5) * spacing
                kit.box(parts, '%s.mul.%02d' % (name, i), kit.ROLE_RECESS,
                        (mx, y, z + sgn * 0.035),
                        (max(spacing - pane_w, 0.055), pane_h + 0.06, 0.08),
                        hull_mat)


# =============================================================================
# 3. HOLLOW GLOWING STERN DRIVE NOZZLES & DRIVE BLOCK
# =============================================================================

def hollow_nozzle(parts, glow, name, loc, radius, depth,
                  hull_mat, glow_mat, detail,
                  casing_role=kit.ROLE_HULL, lip_role=kit.ROLE_TRIM,
                  use_torus=True):
    """Single hollow torus-bezeled glowing stern drive nozzle facing +Z.

    loc    -- centre of the transom mounting plane (bell extends toward +Z).
    radius -- outer engine bell radius.
    depth  -- axial protrusion behind transom.
    Never occluded by a solid cylinder cap: the glow disc sits inside the
    hollow torus lip and proud of the recessed dark throat cap.
    """
    x, y, z = loc
    c_verts = _cyl_v(detail, 18, 14, 10)

    # Outer cylindrical engine bell shroud buried into transom housing
    bell_len = depth + _BURY
    bell_z = z + depth * 0.5 - _BURY * 0.5
    kit.cyl(parts, name + '.bell', casing_role,
            (x, y, bell_z), radius * 1.02, bell_len,
            hull_mat, rotation=sf.CYL_ALONG_Z, vertices=c_verts)

    # Recessed dark inner throat inside the bell (stops short of mouth)
    throat_z = z + depth * 0.55
    kit.cyl(parts, name + '.throat', kit.ROLE_RECESS,
            (x, y, throat_z), radius * 0.86, max(depth * 0.65, 0.12),
            hull_mat, rotation=sf.CYL_ALONG_Z, vertices=c_verts)

    # Hollow armored torus nozzle lip framing the glowing exhaust aperture
    mouth_z = z + depth
    lip_minor = max(radius * 0.19, 0.038)
    if use_torus:
        kit.torus(parts, name + '.lip', lip_role,
                  (x, y, mouth_z + lip_minor * 0.25),
                  radius * 0.90, lip_minor,
                  hull_mat, rotation=sf.CYL_ALONG_Z)
    else:
        # Lean cylinder bezel rim for distant freighter LOD2/LOD3 caps
        kit.cyl(parts, name + '.lip', lip_role,
                (x, y, mouth_z), radius * 1.08, max(lip_minor * 1.6, 0.10),
                hull_mat, rotation=sf.CYL_ALONG_Z, vertices=c_verts)

    # Proud glowing warm amber exhaust core inside the hollow torus ring
    core_depth = max(depth * 0.28, 0.08)
    disc = kit.cyl(glow, name + '.core', kit.ROLE_RECESS,
                   (x, y, mouth_z + (0.04 if not use_torus else -core_depth * 0.10)),
                   radius * 0.72, core_depth,
                   glow_mat, rotation=sf.CYL_ALONG_Z,
                   vertices=max(8, c_verts - 4))
    glow_tag(disc)

    # Structural actuator brackets tying the bell to the transom (detail 3)
    if detail >= 3 and radius >= 0.18:
        for ai in range(4):
            ang = math.pi * 0.25 + ai * math.pi * 0.5
            bx = x + math.cos(ang) * radius * 0.98
            by = y + math.sin(ang) * radius * 0.98
            kit.box(parts, '%s.rib.%d' % (name, ai), kit.ROLE_TRIM,
                    (bx, by, z + depth * 0.36),
                    (max(radius * 0.16, 0.05), max(radius * 0.16, 0.05),
                     max(depth * 0.72, 0.14)),
                    hull_mat, bevel=0.015, segments=1)


def drive_block(parts, glow, name, loc, half_w, half_h, length,
                nozzles, hull_mat, glow_mat, detail,
                rad_span=0.0, rad_len=0.0, rad_t=0.08,
                shield_r=0.0, accent_patch=True):
    """Complete Pass C Freehold stern drive assembly.

    loc -- centre of the chamfered drive housing.
    nozzles -- 2 (2x1), 4 (2x2), 6 (3x2), or 8 (4x2) hollow glowing nozzles.
    """
    lx, ly, lz = loc
    segs = _segs(detail)
    bev = min(half_h * 0.08, 0.08) if detail >= 2 else 0.02
    ch = min(half_w, half_h) * 0.34

    # Primary chamfered drive housing
    kit.chamfer_block(parts, name + '.housing', kit.ROLE_HULL,
                      (lx, ly, lz),
                      (half_w * 2.0, half_h * 2.0, length),
                      hull_mat, chamfer=ch, bevel=bev)

    # Forward & aft structural collar bands wrapping the drive block
    if detail >= 1:
        col_d = max(length * 0.13, 0.14)
        proud = max(min(half_w, half_h) * 0.08, 0.05)
        for z_off, ctag, crole in (
            (-length * 0.42, 'fwd-collar', kit.ROLE_ARMOUR),
            ( length * 0.36, 'aft-collar', kit.ROLE_TRIM),
        ):
            kit.chamfer_block(parts, '%s.%s' % (name, ctag), crole,
                              (lx, ly, lz + z_off),
                              ((half_w + proud) * 2.0,
                               (half_h + proud) * 2.0, col_d),
                              hull_mat, chamfer=ch * 1.05, bevel=bev * 0.8)

    # Weathered cream + faded-blue side access panels & dorsal coolant manifold
    # (replaces old white confetti greeble_field!)
    if detail >= 2:
        flank_h = (half_h - ch) * 1.65
        flank_h = max(flank_h, half_h * 0.85)
        p_len = length * 0.56
        p_t = max(half_w * 0.10, 0.06)
        for sign, stag in ((-1.0, 'port'), (1.0, 'stbd')):
            prole = kit.ROLE_ACCENT if (accent_patch and sign > 0) else kit.ROLE_ARMOUR
            kit.box(parts, '%s.panel.%s' % (name, stag), prole,
                    (lx + sign * (half_w + p_t * 0.25), ly, lz - length * 0.03),
                    (p_t + _BURY * 0.5, flank_h, p_len),
                    hull_mat, bevel=bev * 0.7, segments=segs)

        # Dorsal coolant manifold + smooth twin pressure headers (zero speckles)
        top_y = ly + half_h
        flat_w = max(half_w - ch, half_w * 0.45)
        kit.box(parts, name + '.manifold-base', kit.ROLE_ARMOUR,
                (lx, top_y + max(half_h * 0.08, 0.04), lz - length * 0.04),
                (flat_w * 1.38, max(half_h * 0.20, 0.12) + _BURY * 0.5,
                 length * 0.48),
                hull_mat, bevel=bev * 0.7, segments=segs)
        if detail >= 3:
            pipe_r = max(half_h * 0.075, 0.045)
            for sign, ptag in ((-1.0, 'p'), (1.0, 's')):
                kit.cyl(parts, '%s.header.%s' % (name, ptag), kit.ROLE_TRIM,
                        (lx + sign * flat_w * 0.36,
                         top_y + max(half_h * 0.18, 0.10), lz - length * 0.04),
                        pipe_r, length * 0.52, hull_mat,
                        rotation=sf.CYL_ALONG_Z, vertices=_cyl_v(detail, 12, 10, 8))

        # Recessed drive-status indicator slits on the manifold
        n_slit = 2 if nozzles >= 4 else 1
        recessed_window_bank(parts, glow, name + '.status',
                             (lx, top_y + max(half_h * 0.14, 0.08),
                              lz - length * 0.28),
                             n_slit, sf.PORT_SPACING * 0.9, '-z',
                             hull_mat, glow_mat, detail,
                             pane_w=0.14, pane_h=0.06, frame_role=kit.ROLE_TRIM)

    # Optional annular radiation shield torus (freighter NASA-shuttle silhouette)
    if shield_r > 0.0:
        if detail >= 1:
            kit.torus(parts, name + '.shield-torus', kit.ROLE_ARMOUR,
                      (lx, ly, lz - length * 0.48),
                      shield_r, max(length * 0.11, 0.18),
                      hull_mat, rotation=sf.CYL_ALONG_Z)
        else:
            kit.cyl(parts, name + '.shield-disc', kit.ROLE_ARMOUR,
                    (lx, ly, lz - length * 0.48),
                    shield_r * 1.12, max(length * 0.18, 0.40),
                    hull_mat, rotation=sf.CYL_ALONG_Z, vertices=12)

    # Swept flat empty radiator fins breaking the stern outline (§21 G3)
    if rad_span > 0.0:
        r_len = rad_len if rad_len > 0.0 else length * 1.15
        for sign, stag in ((-1.0, 'port'), (1.0, 'stbd')):
            # Beveled root mount embedded in drive block
            kit.box(parts, '%s.rad-root.%s' % (name, stag), kit.ROLE_TRIM,
                    (lx + sign * (half_w + 0.02), ly, lz - length * 0.04),
                    (max(rad_t * 2.2, 0.16) + _BURY, max(rad_t * 2.0, 0.16),
                     r_len * 0.72),
                    hull_mat, bevel=bev * 0.5, segments=segs)
            # Clean swept thermal fin
            kit.taper_block(parts, '%s.radiator.%s' % (name, stag),
                            kit.ROLE_ARMOUR,
                            (lx + sign * (half_w + rad_span * 0.5 - 0.04),
                             ly, lz - length * 0.06),
                            (rad_span + 0.12, max(rad_t, 0.08), r_len),
                            hull_mat, front=(0.56, 0.42), back=(1.0, 0.88),
                            bevel=min(rad_t * 0.28, 0.03))

    # Countable hollow glowing stern nozzles
    grid_map = {2: (2, 1), 4: (2, 2), 6: (3, 2), 8: (4, 2)}
    cols, rows = grid_map.get(nozzles, (2, 1))
    face_z = lz + length * 0.5
    span_x = half_w * 0.74
    span_y = half_h * 0.68
    pitch_x = (2.0 * span_x) / cols
    pitch_y = (2.0 * span_y) / rows
    nr = max(0.11, min(pitch_x, pitch_y) * 0.40)
    ndepth = max(nr * 1.35, length * 0.24)
    idx = 0
    use_torus = detail >= 2 or nozzles <= 6
    for row in range(rows):
        for col in range(cols):
            if idx >= nozzles:
                break
            nx = lx - span_x + pitch_x * (col + 0.5)
            ny = ly - span_y + pitch_y * (row + 0.5)
            hollow_nozzle(parts, glow, '%s.nozzle.%02d' % (name, idx),
                          (nx, ny, face_z), nr, ndepth,
                          hull_mat, glow_mat, detail,
                          use_torus=use_torus)
            idx += 1


# =============================================================================
# 4. EXPOSED OPEN SOUND FRAME (FREEHOLD THUMBNAIL SIGNATURE)
# =============================================================================

def sound_frame(parts, name, z0, z1, frame_x, frame_y, center_y, spar_r,
                hull_mat, detail, hoops=2, asym_brace=True,
                tank_r=0.0, tank_role=kit.ROLE_ARMOUR):
    """Exposed structural open truss between hull transom (z0) and drive (z1).

    Spars bury deeply past z0 and z1 so every endpoint is inside solid hull/drive
    volumes. Leaves the truss gap clearly open so the Freehold silhouette reads
    instantly at thumbnail size.
    """
    sv = _cyl_v(detail, 12, 8, 6)
    gap = z1 - z0
    embed = max(gap * 0.14, 0.14)
    sr = max(spar_r, 0.045)

    # Bolted bulkhead flange collars at both ends of the open frame
    if detail >= 1:
        flange_d = max(sr * 2.4, 0.10)
        for fz, ftag in ((z0 + flange_d * 0.25, 'fwd-flange'),
                         (z1 - flange_d * 0.25, 'aft-flange')):
            kit.chamfer_block(parts, '%s.%s' % (name, ftag), kit.ROLE_TRIM,
                              (0.0, center_y, fz),
                              ((frame_x + sr * 1.6) * 2.0,
                               (frame_y + sr * 1.6) * 2.0, flange_d),
                              hull_mat, chamfer=min(frame_x, frame_y) * 0.22,
                              bevel=min(sr * 0.35, 0.03))

    # Four longitudinal structural spars
    for xi, xtag in ((-1, 'p'), (1, 's')):
        for yi, ytag in ((-1, 'lo'), (1, 'hi')):
            kit.strut(parts, '%s.spar.%s-%s' % (name, ytag, xtag),
                      kit.ROLE_TRIM,
                      (xi * frame_x, center_y + yi * frame_y, z0 - embed),
                      (xi * frame_x, center_y + yi * frame_y, z1 + embed),
                      hull_mat, radius=sr, vertices=sv)

    # Rectangular transverse hoops at even pitch across the gap
    hr = max(sr * 0.80, 0.038)
    for hi in range(hoops):
        hz = z0 + gap * float(hi + 1) / float(hoops + 1)
        for seg, a, b in (
            ('top', (-frame_x, center_y + frame_y, hz), (frame_x, center_y + frame_y, hz)),
            ('bot', (-frame_x, center_y - frame_y, hz), (frame_x, center_y - frame_y, hz)),
            ('prt', (-frame_x, center_y - frame_y, hz), (-frame_x, center_y + frame_y, hz)),
            ('stb', ( frame_x, center_y - frame_y, hz), ( frame_x, center_y + frame_y, hz)),
        ):
            kit.strut(parts, '%s.hoop.%02d.%s' % (name, hi, seg),
                      kit.ROLE_TRIM, a, b, hull_mat, radius=hr, vertices=sv)

    # Crossed yard-repair diagonal bracing (asymmetric crossing directions)
    br = max(sr * 0.72, 0.035)
    kit.strut(parts, name + '.brace-port', kit.ROLE_TRIM,
              (-frame_x, center_y - frame_y, z0),
              (-frame_x, center_y + frame_y, z1),
              hull_mat, radius=br, vertices=sv)
    if asym_brace:
        kit.strut(parts, name + '.brace-stbd', kit.ROLE_TRIM,
                  (frame_x, center_y + frame_y, z0),
                  (frame_x, center_y - frame_y, z1),
                  hull_mat, radius=br, vertices=sv)

    # Optional cylindrical water/propellant tank cradled inside the frame
    if tank_r > 0.0:
        t_len = gap + embed * 1.1
        t_z = (z0 + z1) * 0.5
        t_y = center_y - frame_y * 0.18
        kit.cyl(parts, name + '.water-tank', tank_role,
                (0.0, t_y, t_z), tank_r, t_len,
                hull_mat, rotation=sf.CYL_ALONG_Z,
                vertices=_cyl_v(detail, 18, 14, 10))
        if detail >= 2:
            for si, sf_pos in enumerate((0.28, 0.72)):
                sz = z0 + gap * sf_pos
                kit.cyl(parts, '%s.tank-strap.%d' % (name, si), kit.ROLE_HULL,
                        (0.0, t_y, sz), tank_r * 1.07, max(sr * 2.2, 0.09),
                        hull_mat, rotation=sf.CYL_ALONG_Z,
                        vertices=_cyl_v(detail, 16, 12, 10))


# =============================================================================
# 5. BOW TUBULAR PUSH-BUMPER & HEADLIGHTS (CONCEPT ART SIGNATURE)
# =============================================================================

def bow_bumper(parts, glow, name, bow_z, bow_y, half_w, half_h,
               hull_mat, glow_mat, detail, tube_r=0.055, lamps=True):
    """Heavy lower bow push-bar / bull-bar with corner work headlights."""
    tr = max(tube_r, 0.042)
    tv = _cyl_v(detail, 12, 10, 8)
    bar_z = bow_z - tr * 2.6
    bar_hw = half_w * 0.78
    y_lo = bow_y - half_h * 0.52
    y_hi = y_lo + tr * 3.0

    # Twin horizontal bumper tubes
    for by, btag in ((y_lo, 'lo'), (y_hi, 'hi')):
        kit.cyl(parts, '%s.bar.%s' % (name, btag), kit.ROLE_TRIM,
                (0.0, by, bar_z), tr, bar_hw * 2.0,
                hull_mat, rotation=sf.CYL_ALONG_X, vertices=tv)

    # Vertical end-caps & four standoffs deeply embedded into bow chin
    for sign, stag in ((-1.0, 'port'), (1.0, 'stbd')):
        kit.strut(parts, '%s.end.%s' % (name, stag), kit.ROLE_TRIM,
                  (sign * bar_hw, y_lo, bar_z),
                  (sign * bar_hw, y_hi, bar_z),
                  hull_mat, radius=tr * 1.05, vertices=tv)
        for frac, ftag in ((0.45, 'in'), (0.95, 'out')):
            sx = sign * bar_hw * frac
            kit.strut(parts, '%s.stay.%s.%s' % (name, stag, ftag),
                      kit.ROLE_HULL,
                      (sx, (y_lo + y_hi) * 0.5, bar_z),
                      (sx, (y_lo + y_hi) * 0.5, bow_z + _BURY + 0.08),
                      hull_mat, radius=tr * 1.08, vertices=tv)

    # Corner recessed warm work headlights (like 03-freehold-compact-ship.png)
    if lamps and detail >= 2:
        lamp_y = bow_y + half_h * 0.05
        lamp_x = half_w * 0.76
        for sign, stag in ((-1.0, 'port'), (1.0, 'stbd')):
            kit.box(parts, '%s.lamp-box.%s' % (name, stag), kit.ROLE_RECESS,
                    (sign * lamp_x, lamp_y, bow_z + 0.02),
                    (0.24, 0.20, 0.20), hull_mat,
                    bevel=0.02, segments=_segs(detail))
            gl = kit.box(glow, '%s.headlight.%s' % (name, stag),
                         kit.ROLE_RECESS,
                         (sign * lamp_x, lamp_y, bow_z - 0.07),
                         (0.16, 0.12, 0.08), glow_mat)
            glow_tag(gl)


# =============================================================================
# 6. UNDERSLUNG CYLINDRICAL WATER TANK
# =============================================================================

def underslung_tank(parts, name, loc, radius, length, hull_mat, detail,
                    tank_role=kit.ROLE_ARMOUR, strap_role=kit.ROLE_HULL,
                    straps=3):
    """Smooth pressurized cylindrical water/fuel tank with domed ends & straps."""
    x, y, z = loc
    cv = _cyl_v(detail, 20, 14, 10)
    kit.cyl(parts, name + '.body', tank_role,
            (x, y, z), radius, length,
            hull_mat, rotation=sf.CYL_ALONG_Z, vertices=cv)

    # Stepped chamfered end caps (avoids flat raw cylinder ends)
    cap_d = max(radius * 0.22, 0.08)
    for sign, ctag in ((-1.0, 'fwd'), (1.0, 'aft')):
        kit.cyl(parts, '%s.cap.%s' % (name, ctag), strap_role,
                (x, y, z + sign * (length * 0.5 + cap_d * 0.22)),
                radius * 0.78, cap_d, hull_mat,
                rotation=sf.CYL_ALONG_Z, vertices=cv)

    # Circumferential retaining straps & upper hull saddle
    if detail >= 1:
        st_w = max(length * 0.075, 0.09)
        for i in range(straps):
            frac = -0.34 + 0.68 * i / float(max(straps - 1, 1)) if straps > 1 else 0.0
            sz = z + frac * length
            kit.cyl(parts, '%s.strap.%02d' % (name, i), strap_role,
                    (x, y, sz), radius * 1.07, st_w,
                    hull_mat, rotation=sf.CYL_ALONG_Z, vertices=cv)
            kit.box(parts, '%s.saddle.%02d' % (name, i), kit.ROLE_TRIM,
                    (x, y + radius * 0.85, sz),
                    (radius * 1.10, radius * 0.65, st_w * 1.15),
                    hull_mat, bevel=0.02, segments=1)


# =============================================================================
# 7. MILITIA DEFENSIVE TURRET (CONCEPT ART DORSAL BARBETTE)
# =============================================================================

def turret_barbette(parts, glow, name, loc, radius, height,
                    hull_mat, glow_mat, detail,
                    barrels=2, role=kit.ROLE_ARMOUR):
    """Beveled dorsal defensive militia turret with twin barrels & optic."""
    x, y, z = loc
    segs = _segs(detail)
    cv = _cyl_v(detail, 16, 12, 8)
    bev = min(radius * 0.14, 0.04) if detail >= 2 else 0.015

    # Circular pedestal ring buried into deck
    ped_h = height * 0.55 + _BURY
    kit.cyl(parts, name + '.pedestal', kit.ROLE_HULL,
            (x, y + height * 0.25 - _BURY * 0.5, z),
            radius * 0.96, ped_h, hull_mat, vertices=cv)

    # Beveled armored turret cupola
    cup_y = y + height * 0.76
    cup_h = height * 0.66
    kit.chamfer_block(parts, name + '.cupola', role,
                      (x, cup_y, z + radius * 0.08),
                      (radius * 1.72, cup_h, radius * 1.90),
                      hull_mat, chamfer=min(radius * 0.34, cup_h * 0.30),
                      bevel=bev)

    if detail < 1:
        return

    # Dark gun mantlet recessed at turret front (-Z)
    kit.box(parts, name + '.mantlet', kit.ROLE_RECESS,
            (x, cup_y, z - radius * 0.82),
            (radius * 0.95, cup_h * 0.62, radius * 0.36),
            hull_mat)

    # Forward-pointing gun barrels with muzzle collars
    b_len = radius * 1.95
    b_r = max(radius * 0.105, 0.042)
    b_v = 10 if detail >= 3 else 8
    offsets = (-radius * 0.24, radius * 0.24) if barrels >= 2 else (0.0,)
    for bi, bx in enumerate(offsets):
        kit.cyl(parts, '%s.barrel.%d' % (name, bi), kit.ROLE_HULL,
                (x + bx, cup_y, z - radius * 0.85 - b_len * 0.44),
                b_r, b_len, hull_mat,
                rotation=sf.CYL_ALONG_Z, vertices=b_v)
        if detail >= 2:
            kit.cyl(parts, '%s.muzzle.%d' % (name, bi), kit.ROLE_TRIM,
                    (x + bx, cup_y, z - radius * 0.85 - b_len * 0.86),
                    b_r * 1.35, max(b_len * 0.14, 0.08), hull_mat,
                    rotation=sf.CYL_ALONG_Z, vertices=b_v)

    # Tiny warm targeting optic on turret brow
    if detail >= 2:
        op = kit.box(glow, name + '.optic', kit.ROLE_RECESS,
                     (x, cup_y + cup_h * 0.42, z - radius * 0.62),
                     (max(radius * 0.28, 0.10), max(cup_h * 0.18, 0.06), 0.08),
                     glow_mat)
        glow_tag(op)


# =============================================================================
# 8. PARABOLIC COMMS DISH & SENSOR MAST (CONCEPT ART ROOF DISH)
# =============================================================================

def comms_dish_mast(parts, glow, name, loc, height, radius,
                    hull_mat, glow_mat, detail):
    """Freehold parabolic comms dish & mast with warm masthead beacon."""
    if detail < 1:
        return
    x, y, z = loc
    r = max(radius, 0.048)
    cv = _cyl_v(detail, 14, 10, 8)
    segs = _segs(detail)

    # Plinth buried into deck
    kit.cyl(parts, name + '.plinth', kit.ROLE_HULL,
            (x, y + height * 0.08 - _BURY * 0.5, z),
            r * 2.2, height * 0.18 + _BURY, hull_mat, vertices=cv)

    # Main mast pole
    kit.cyl(parts, name + '.pole', kit.ROLE_TRIM,
            (x, y + height * 0.50, z),
            r * 0.85, height, hull_mat, vertices=cv)

    # Parabolic comms dish facing forward (-Z)
    dish_y = y + height * 0.62
    dish_r = max(height * 0.28, r * 3.8)
    kit.cyl(parts, name + '.dish-back', kit.ROLE_ARMOUR,
            (x, dish_y, z - r * 0.8),
            dish_r, max(r * 0.9, 0.07), hull_mat,
            rotation=sf.CYL_ALONG_Z, vertices=cv)
    if detail >= 2:
        kit.torus(parts, name + '.dish-rim', kit.ROLE_TRIM,
                  (x, dish_y, z - r * 1.1),
                  dish_r * 0.94, max(dish_r * 0.11, 0.032),
                  hull_mat, rotation=sf.CYL_ALONG_Z)
        # Feed horn spike
        kit.cyl(parts, name + '.dish-horn', kit.ROLE_HULL,
                (x, dish_y, z - r * 1.1 - dish_r * 0.42),
                max(r * 0.42, 0.028), dish_r * 0.72, hull_mat,
                rotation=sf.CYL_ALONG_Z, vertices=8)
        # Yardarm crossbar + warm beacon at masthead
        kit.box(parts, name + '.yardarm', kit.ROLE_TRIM,
                (x, y + height * 0.86, z),
                (dish_r * 1.35, max(r * 0.7, 0.05), max(r * 0.7, 0.05)),
                hull_mat, bevel=0.012, segments=segs)
        bc = kit.box(glow, name + '.navigation-light', kit.ROLE_RECESS,
                     (x, y + height + 0.03, z),
                     sf.MARKER_LAMP, glow_mat)
        glow_tag(bc)


# =============================================================================
# 9. SIDE EXTERNAL WORK PORCH / RESCUE WINCH BAY (CONCEPT ART SIGNATURE)
# =============================================================================

def work_porch(parts, glow, name, loc, side, length, height, depth,
               hull_mat, glow_mat, detail):
    """Open external tool/winch porch anchored to a hull flank.

    loc  -- (flank_x * side, cy, cz) on the hull outer surface.
    side -- -1.0 (port) or +1.0 (starboard).
    """
    if detail < 2:
        return
    fx, cy, cz = loc
    segs = _segs(detail)
    bev = 0.025 if detail >= 3 else 0.01
    out_x = fx + side * (depth * 0.5)
    frame_r = max(min(height, depth) * 0.065, 0.04)

    # Dark recessed backing wall buried into hull flank
    kit.box(parts, name + '.backing', kit.ROLE_RECESS,
            (fx - side * 0.04, cy, cz),
            (0.24, height * 0.94, length * 0.94),
            hull_mat)

    # Heavy beveled floor platform & roof canopy deck extending outboard
    deck_t = max(height * 0.12, 0.09)
    for dy, dtag in ((-height * 0.46, 'floor'), (height * 0.46, 'roof')):
        kit.box(parts, '%s.%s' % (name, dtag), kit.ROLE_TRIM,
                (out_x - side * 0.06, cy + dy, cz),
                (depth + _BURY + 0.06, deck_t, length),
                hull_mat, bevel=bev, segments=segs)

    # Outboard corner stanchion posts + lower knee braces
    post_x = fx + side * (depth - frame_r * 1.4)
    for z_s, ztag in ((-1.0, 'fwd'), (1.0, 'aft')):
        pz = cz + z_s * (length * 0.46)
        kit.strut(parts, '%s.post.%s' % (name, ztag), kit.ROLE_TRIM,
                  (post_x, cy - height * 0.46, pz),
                  (post_x, cy + height * 0.46, pz),
                  hull_mat, radius=frame_r, vertices=8)
        kit.strut(parts, '%s.brace.%s' % (name, ztag), kit.ROLE_HULL,
                  (fx - side * 0.06, cy - height * 0.68, pz),
                  (post_x, cy - height * 0.46, pz),
                  hull_mat, radius=frame_r * 0.9, vertices=8)

    # Stowed barn-red & cream supply drums + faded-blue tool crate inside porch
    floor_top = cy - height * 0.46 + deck_t * 0.5
    crate_h = height * 0.46
    crate_d = depth * 0.66
    kit.box(parts, name + '.crate', kit.ROLE_ACCENT,
            (out_x - side * 0.04, floor_top + crate_h * 0.5 - 0.02,
             cz - length * 0.22),
            (crate_d, crate_h + 0.04, length * 0.34),
            hull_mat, bevel=bev * 0.8, segments=segs)
    if detail >= 3:
        drum_r = min(depth * 0.24, length * 0.13)
        drum_h = height * 0.44
        for di, (dz_f, drole) in enumerate(((0.10, kit.ROLE_HULL),
                                            (0.30, kit.ROLE_ARMOUR))):
            kit.cyl(parts, '%s.drum.%d' % (name, di), drole,
                    (out_x, floor_top + drum_h * 0.5 - 0.02, cz + length * dz_f),
                    drum_r, drum_h + 0.04, hull_mat, vertices=12)

    # Warm overhead work lamp lighting the porch bay
    wl = kit.box(glow, name + '.work-lamp', kit.ROLE_RECESS,
                 (out_x - side * depth * 0.12,
                  cy + height * 0.46 - deck_t * 0.65, cz),
                 (0.10, 0.08, min(length * 0.28, 0.34)), glow_mat)
    glow_tag(wl)


# =============================================================================
# 10. BEVELED CLAMP-ON SUPPLY LOCKER
# =============================================================================

def supply_locker(parts, name, loc, side, host_flank_x, hull_mat, detail,
                  role=kit.ROLE_ACCENT):
    """Human-scale beveled Freehold clamp-on supply locker with straps."""
    if detail < 2:
        return
    x, y, z = loc
    sx, sy, sz = sf.SUPPLY_LOCKER
    segs = _segs(detail)
    kit.chamfer_block(parts, name, role, (x, y, z), (sx, sy, sz),
                      hull_mat, chamfer=0.14, bevel=0.032 if detail >= 3 else 0.018)
    # Two clamp straps crossing from inside hull flank into locker body
    inner_x = side * (host_flank_x - _BURY)
    outer_x = x - side * (sx * 0.30)
    for ci, cz_off in ((0, -0.28), (1, 0.28)):
        kit.strut(parts, '%s.clamp.%d' % (name, ci), kit.ROLE_TRIM,
                  (inner_x, y, z + cz_off),
                  (outer_x, y, z + cz_off),
                  hull_mat, radius=0.048, vertices=8)
    # Recessed latch strip on outboard face
    if detail >= 3:
        kit.box(parts, name + '.latch', kit.ROLE_RECESS,
                (x + side * (sx * 0.48), y, z),
                (0.06, sy * 0.16, sz * 0.62),
                hull_mat, bevel=0.01, segments=1)


# =============================================================================
# 11. SMOOTH ARCH-RIBBED BARREL GREENHOUSE MODULE
# =============================================================================

def barrel_greenhouse(parts, glow, name, loc, radius, length,
                      hull_mat, glow_mat, detail,
                      ribs=4, role=kit.ROLE_ARMOUR,
                      rib_role=kit.ROLE_HULL, skylight_rows=3):
    """Curved barrel-vault greenhouse module with structural arch ribs & skylights."""
    x, y, z = loc
    cv = _cyl_v(detail, 24, 18, 12)

    # Smooth curved barrel body
    kit.cyl(parts, name + '.barrel', role,
            (x, y, z), radius, length,
            hull_mat, rotation=sf.CYL_ALONG_Z, vertices=cv)

    # Circumferential structural arch ribs & end bulkhead collars
    if detail >= 1:
        rib_d = max(length * 0.045, 0.12)
        n_ribs = max(2, ribs if detail >= 2 else min(2, ribs))
        for ri in range(n_ribs):
            frac = -0.46 + 0.92 * ri / float(max(n_ribs - 1, 1))
            rz = z + frac * length
            kit.cyl(parts, '%s.rib.%02d' % (name, ri), rib_role,
                    (x, y, rz), radius * 1.055, rib_d,
                    hull_mat, rotation=sf.CYL_ALONG_Z, vertices=cv)

    # Recessed warm skylight galleries along the barrel crest between ribs
    if detail >= 2 and skylight_rows > 0:
        n_bays = max(1, (ribs - 1) if detail >= 3 else min(2, max(1, ribs - 1)))
        bay_span = (length * 0.92) / float(n_bays)
        for bi in range(n_bays):
            bz = z - length * 0.46 + (bi + 0.5) * bay_span
            gl_len = max(bay_span * 0.68, 0.24)
            # Dark skylight frame track embedded into barrel top
            kit.box(parts, '%s.track.%02d' % (name, bi), kit.ROLE_RECESS,
                    (x, y + radius * 0.93, bz),
                    (radius * 0.86, max(radius * 0.14, 0.10), gl_len + 0.08),
                    hull_mat)
            # Glowing warm greenhouse panes along the crest
            n_panes = skylight_rows if detail >= 3 else max(1, skylight_rows - 1)
            pane_w = min(0.24, (radius * 0.72) / max(n_panes, 1))
            pane_gap = (radius * 0.74) / max(n_panes, 1)
            for pi in range(n_panes):
                px = x + (pi - (n_panes - 1) * 0.5) * pane_gap
                gl = kit.box(glow, '%s.greenhouse-pane.%02d.%d' % (name, bi, pi),
                             kit.ROLE_RECESS,
                             (px, y + radius * 0.985, bz),
                             (pane_w, 0.08, gl_len * 0.86), glow_mat)
                glow_tag(gl)


# =============================================================================
# 12. CIRCUMFERENTIAL BULKHEAD COLLAR
# =============================================================================

def bulkhead_collar(parts, name, stations, z, depth, proud,
                    hull_mat, detail, role=kit.ROLE_TRIM):
    """Beveled circumferential structural collar dividing hull zones cleanly."""
    hw, hh, yo, ch = sf.section(stations, z)
    segs = _segs(detail)
    bev = min(depth * 0.22, 0.05) if detail >= 2 else 0.015
    kit.chamfer_block(parts, name, role,
                      (0.0, yo, z),
                      ((hw + proud) * 2.0, (hh + proud) * 2.0, depth),
                      hull_mat, chamfer=sf.clamped(hw, hh, ch) * 1.04,
                      bevel=bev)
    if detail >= 2:
        kit.chamfer_block(parts, name + '.seam', kit.ROLE_RECESS,
                          (0.0, yo, z + depth * 0.56),
                          ((hw + proud * 0.45) * 2.0,
                           (hh + proud * 0.45) * 2.0,
                           max(depth * 0.34, 0.09)),
                          hull_mat, chamfer=sf.clamped(hw, hh, ch) * 1.02)
