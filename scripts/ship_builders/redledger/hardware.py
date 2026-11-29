"""Red Ledger Pass C shared equipment and predatory war-machine kit.

Inspired directly by docs/FactionExamples/04-red-ledger-ship.png and
docs/FactionShipDesignBible.md §4.4 ("captured hardware reorganized into a
deliberate predatory machine — long grasping/boarding prows, visible clamps
and grapples, dark iron, dried-red tally divisions, tarnished copper, amber
work lights").

Craft rules enforced across every helper:
  - Consistent FULL-EXTENT sizing matching ship_kit.py (no half-extent drift).
  - Multi-segment bevels (segments=2 at detail >= 3) so Blender 5.2 weighted
    normals produce crisp specular edge highlights on dark iron and copper.
  - Smooth high-segment cylinders (16-20 sides at detail >= 3) for hinge drums,
    breaching bores, drive bells, and gun barrels.
  - Hollow torus-bezeled glowing amber stern nozzles (and forward braking
    nozzles) with proud emissive cores over dark recessed throats — never
    occluded by solid cylinder caps.
  - Every part overlaps its host cleanly (>= 0.10-0.18 u) so voxel island
    probes always report ONE CONNECTED BODY across every LOD.
"""
import math
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
import ship_kit as kit


_CYL_Z = (math.pi * 0.5, 0.0, 0.0)
_CYL_X = (0.0, math.pi * 0.5, 0.0)
_BURY = 0.14


def _segs(detail):
    return 2 if detail >= 3 else 1


def _cyl_v(detail, hi=18, mid=14, lo=10):
    if detail >= 3:
        return hi
    if detail >= 2:
        return mid
    return lo


def glow_tag(obj):
    """Force skin_role='glow' on an emissive part."""
    if obj:
        obj['skin_role'] = 'glow'
    return obj


def _glow_box(glow, name, loc, size, glow_mat):
    """Create one emissive box appended to *glow* with FULL extents *size*."""
    obj = kit.box(glow, name, kit.ROLE_RECESS, loc, size, glow_mat)
    return glow_tag(obj)


# ===========================================================================
# 1.  HOLLOW TORUS-BEZELED NOZZLE & CAPTURED DRIVE COWLINGS
# ===========================================================================
def hollow_nozzle(parts, glow, name, loc, radius, depth,
                  hull_mat, glow_mat, detail,
                  facing=1.0, casing_role=kit.ROLE_HULL,
                  lip_role=kit.ROLE_TRIM, use_torus=True):
    """Single hollow torus-bezeled glowing amber nozzle.

    loc    -- centre on the mounting plane (bell extends toward facing * Z).
    facing -- +1.0 for stern drive exhaust (+Z), -1.0 for bow reverse brake (-Z).
    """
    x, y, z = loc
    sgn = 1.0 if facing >= 0.0 else -1.0
    c_verts = _cyl_v(detail, 18, 14, 10)
    objs = []

    # Outer armored bell shroud buried cleanly into housing
    bell_len = depth + _BURY
    bell_z = z + sgn * (depth * 0.5 - _BURY * 0.5)
    objs.append(kit.cyl(parts, name + '.bell', casing_role,
                        (x, y, bell_z), radius * 1.02, bell_len,
                        hull_mat, rotation=_CYL_Z, vertices=c_verts))

    # Recessed dark inner throat inside the bell (anchored into transom plane,
    # stops short of mouth so hollow glowing core is never occluded)
    throat_d = depth * 0.80 + _BURY
    throat_z = z + sgn * (depth * 0.40 - _BURY * 0.5)
    objs.append(kit.cyl(parts, name + '.throat', kit.ROLE_RECESS,
                        (x, y, throat_z), radius * 0.85, throat_d,
                        hull_mat, rotation=_CYL_Z, vertices=c_verts))

    # Hollow armored torus lip framing the glowing exhaust core
    mouth_z = z + sgn * depth
    lip_minor = max(radius * 0.19, 0.036)
    if use_torus:
        objs.append(kit.torus(parts, name + '.lip', lip_role,
                              (x, y, mouth_z + sgn * lip_minor * 0.22),
                              radius * 0.90, lip_minor,
                              hull_mat, rotation=_CYL_Z))
    else:
        objs.append(kit.cyl(parts, name + '.lip', lip_role,
                            (x, y, mouth_z), radius * 1.06,
                            max(lip_minor * 1.5, 0.08),
                            hull_mat, rotation=_CYL_Z, vertices=c_verts))

    # Proud warm amber exhaust core inside the hollow torus mouth
    core_d = max(depth * 0.26, 0.07)
    core_z = mouth_z + sgn * (0.04 if not use_torus else -core_d * 0.08)
    disc = kit.cyl(glow, name + '.core', kit.ROLE_RECESS,
                   (x, y, core_z), radius * 0.72, core_d,
                   glow_mat, rotation=_CYL_Z, vertices=max(8, c_verts - 4))
    glow_tag(disc)
    objs.append(disc)

    # Four armored actuator struts around the outer bell (detail 3)
    if detail >= 3 and radius >= 0.17:
        for ai in range(4):
            ang = math.pi * 0.25 + ai * math.pi * 0.5
            bx = x + math.cos(ang) * radius * 0.98
            by = y + math.sin(ang) * radius * 0.98
            objs.append(kit.box(parts, '%s.rib.%d' % (name, ai), kit.ROLE_ARMOUR,
                                (bx, by, z + sgn * depth * 0.36),
                                (max(radius * 0.16, 0.045),
                                 max(radius * 0.16, 0.045),
                                 max(depth * 0.70, 0.12)),
                                hull_mat, bevel=0.012, segments=1))
    return objs


def octagonal_drive_cowling(parts, glow, name, loc, half_w, half_h, length,
                            nozzles, hull_mat, glow_mat, detail,
                            collar_role=kit.ROLE_ARMOUR, use_torus=True):
    """Chunky beveled octagonal Red Ledger stern drive cowling.

    Directly inspired by docs/FactionExamples/04-red-ledger-ship.png: heavy
    chamfered iron drive shroud with welded capture collar, recessed mechanical
    side galleries, and clustered hollow glowing amber exhaust bells.
    """
    lx, ly, lz = loc
    segs = _segs(detail)
    ch = min(half_w, half_h) * 0.38
    bev = min(half_w, half_h) * 0.08 if detail >= 2 else 0.02
    objs = []

    # Main heavy octagonal iron cowling
    objs.append(kit.chamfer_block(parts, name + '.cowling', kit.ROLE_HULL,
                                  (lx, ly, lz),
                                  (half_w * 2.0, half_h * 2.0, length),
                                  hull_mat, chamfer=ch, bevel=bev))

    # Raised capture weld collar where cowling grafts onto hull (-Z face)
    if detail >= 1:
        col_d = max(length * 0.18, 0.16)
        proud = max(min(half_w, half_h) * 0.08, 0.05)
        objs.append(kit.chamfer_block(parts, name + '.collar', collar_role,
                                      (lx, ly, lz - length * 0.44),
                                      ((half_w + proud) * 2.0,
                                       (half_h + proud) * 2.0, col_d),
                                      hull_mat, chamfer=ch * 1.05,
                                      bevel=bev * 0.8))

    # Armored aft perimeter shroud lip & recessed dark transom face
    transom_z = lz + length * 0.5
    objs.append(kit.chamfer_block(parts, name + '.transom', kit.ROLE_RECESS,
                                  (lx, ly, transom_z - 0.04),
                                  (half_w * 1.76, half_h * 1.76, 0.18),
                                  hull_mat, chamfer=ch * 0.88))

    # Structural armor ribs & recessed amber work-light side slots (detail 2+)
    if detail >= 2:
        rib_t = max(min(half_w, half_h) * 0.10, 0.06)
        for sign, tag in ((-1.0, 'port'), (1.0, 'stbd')):
            # Beveled side armor cheek frame
            objs.append(kit.box(parts, '%s.cheek.%s' % (name, tag),
                                kit.ROLE_ARMOUR,
                                (lx + sign * (half_w - rib_t * 0.25), ly, lz + length * 0.06),
                                (rib_t * 1.3, (half_h - ch) * 1.45, length * 0.62),
                                hull_mat, bevel=bev * 0.5, segments=segs))
            # Recessed dark vent channel + amber work light slit
            if detail >= 3:
                vent_x = lx + sign * (half_w + rib_t * 0.22)
                objs.append(kit.box(parts, '%s.vent.%s' % (name, tag),
                                    kit.ROLE_RECESS,
                                    (vent_x, ly, lz + length * 0.06),
                                    (rib_t * 0.75, (half_h - ch) * 0.85, length * 0.44),
                                    hull_mat))
                objs.append(_glow_box(glow, '%s.slit.%s' % (name, tag),
                                      (lx + sign * (half_w + rib_t * 0.52), ly,
                                       lz + length * 0.06),
                                      (0.04, max((half_h - ch) * 0.28, 0.05),
                                       length * 0.30),
                                      glow_mat))
        # Dorsal & ventral spine armor cap plates on the cowling
        for sy_s, tag in ((1.0, 'top'), (-1.0, 'bot')):
            objs.append(kit.box(parts, '%s.cap.%s' % (name, tag),
                                kit.ROLE_ARMOUR,
                                (lx, ly + sy_s * (half_h - rib_t * 0.2), lz + length * 0.04),
                                ((half_w - ch) * 1.45, rib_t * 1.2, length * 0.58),
                                hull_mat, bevel=bev * 0.5, segments=segs))

    # Countable hollow glowing stern nozzles arranged strictly inside transom
    if nozzles >= 1:
        cols = 1 if nozzles <= 1 else (2 if nozzles <= 4 else (3 if nozzles <= 6 else 4))
        rows = int(math.ceil(float(nozzles) / cols))
        usable_w = half_w * 1.54
        usable_h = half_h * 1.54
        cell_w = usable_w / cols
        cell_h = usable_h / rows
        noz_r = min(cell_w, cell_h) * 0.43
        noz_d = max(min(length * 0.26, noz_r * 1.15), 0.14)
        emitted = 0
        for r in range(rows):
            for c in range(cols):
                if emitted >= nozzles:
                    break
                nx = lx + (c - (cols - 1) * 0.5) * cell_w
                ny = ly + (r - (rows - 1) * 0.5) * cell_h
                objs.extend(hollow_nozzle(
                    parts, glow, '%s.noz.%02d' % (name, emitted),
                    (nx, ny, transom_z - 0.04), noz_r, noz_d,
                    hull_mat, glow_mat, detail,
                    facing=1.0, use_torus=use_torus))
                emitted += 1
    return objs


def captured_drive(parts, glow, name, loc, mat, glow_mat, radius, depth,
                   nozzles, detail, use_torus=True):
    """Seized asymmetric drive package welded onto a Ledger hull.

    Upgraded for Pass C: beveled octagonal iron housing, thick tarnished-copper
    capture adapter collar at -Z, and hollow torus-bezeled glowing amber nozzles.
    """
    if detail < 1:
        return []
    return octagonal_drive_cowling(
        parts, glow, name, loc,
        half_w=radius * 1.18, half_h=radius * 0.98, length=depth,
        nozzles=nozzles, hull_mat=mat, glow_mat=glow_mat, detail=detail,
        collar_role=kit.ROLE_ARMOUR, use_torus=use_torus)


# ===========================================================================
# 2.  SIGNATURE FORKED BOARDING JAWS (FROM 04-RED-LEDGER-SHIP.PNG)
# ===========================================================================
def boarding_jaws(parts, glow, name, root_z, tip_z, half_span, y_mid,
                  jaw_height, beam_thick, hull_mat, glow_mat, detail,
                  asym=0.0, lower_chord=True, red_stripes=True):
    """Heavy articulated twin-mandible Red Ledger boarding prow.

    Directly inspired by the iconic forward grasping jaws in
    docs/FactionExamples/04-red-ledger-ship.png:
      - Twin heavy beveled iron upper mandibles projecting forward from
        armored circular hinge drums buried deeply inside the bow cheeks.
      - Optional lower parallel structural beams forming a heavy double-deck
        truss frame joined by vertical stanchions and diagonal cross-braces.
      - Serrated forward boarding claws/spikes and copper hydraulic clamps.
      - Optional dried-red tally markings on upper mandible cheeks and warm
        amber recessed boarding work lights tucked inside the jaw throat.

    root_z -- Z coordinate deeply INSIDE the bow hull (>= 0.25 u burial).
    tip_z  -- forward Z extent of the nominal jaw tips (tip_z < root_z).
    asym   -- extra forward extension on port jaw (in world units, >= 0).
    """
    if detail < 1:
        return []
    segs = _segs(detail)
    bev = min(beam_thick * 0.22, 0.045) if detail >= 2 else 0.015
    c_verts = _cyl_v(detail, 16, 12, 8)
    objs = []

    y_up = y_mid + (jaw_height * 0.34 if lower_chord else 0.0)
    y_lo = y_mid - jaw_height * 0.44

    for sign, stag in ((-1.0, 'port'), (1.0, 'stbd')):
        extra = asym if sign < 0.0 else 0.0
        z_end = tip_z - extra
        arm_len = root_z - z_end
        if arm_len <= 0.1:
            continue
        x_arm = sign * half_span
        cz = (root_z + z_end) * 0.5

        # Heavy circular hinge drum anchoring jaw root into the bow hull
        drum_r = max(beam_thick * 1.15, jaw_height * 0.32)
        drum_w = max(beam_thick * 1.45, 0.14)
        objs.append(kit.cyl(parts, '%s.hinge.%s' % (name, stag), kit.ROLE_ARMOUR,
                            (x_arm * 0.86, y_mid, root_z - arm_len * 0.08),
                            drum_r, drum_w, hull_mat,
                            rotation=_CYL_X, vertices=c_verts))
        # Structural shoulder socket tying hinge drum cleanly into hull core
        objs.append(kit.box(parts, '%s.socket.%s' % (name, stag), kit.ROLE_HULL,
                            (x_arm * 0.55, y_mid, root_z - arm_len * 0.06),
                            (abs(x_arm) * 0.95, drum_r * 1.45, drum_r * 1.65),
                            hull_mat, bevel=bev, segments=segs))

        # Main upper beveled iron mandible beam (tapered slightly toward claw)
        objs.append(kit.taper_block(
            parts, '%s.upper.%s' % (name, stag), kit.ROLE_HULL,
            (x_arm, y_up, cz),
            (beam_thick * 1.15, beam_thick * 1.35, arm_len),
            hull_mat, front=(0.76, 0.72), back=(1.08, 1.10), bevel=bev))

        # Lower parallel structural jaw beam (double-deck truss from concept art)
        if lower_chord:
            lo_end = z_end + arm_len * 0.06
            lo_len = root_z - lo_end
            lo_cz = (root_z + lo_end) * 0.5
            objs.append(kit.taper_block(
                parts, '%s.lower.%s' % (name, stag), kit.ROLE_HULL,
                (x_arm, y_lo, lo_cz),
                (beam_thick * 0.95, beam_thick * 0.92, lo_len),
                hull_mat, front=(0.78, 0.78), back=(1.05, 1.05), bevel=bev * 0.8))

            # Vertical cross-posts tying upper & lower jaw chords together
            n_posts = 3 if detail >= 3 else 2
            post_h = (y_up - y_lo) + beam_thick * 0.65
            for pi in range(n_posts):
                frac = 0.24 + 0.66 * (pi / float(max(n_posts - 1, 1)))
                pz = root_z - frac * arm_len
                objs.append(kit.box(parts, '%s.post.%s.%d' % (name, stag, pi),
                                    kit.ROLE_ARMOUR,
                                    (x_arm, (y_up + y_lo) * 0.5, pz),
                                    (beam_thick * 0.78, post_h, beam_thick * 0.78),
                                    hull_mat, bevel=bev * 0.5, segments=1))

            # Diagonal truss brace & hydraulic cylinder inside the jaw frame (detail 3)
            if detail >= 3:
                for bi in range(n_posts - 1):
                    f0 = 0.24 + 0.66 * (bi / float(max(n_posts - 1, 1)))
                    f1 = 0.24 + 0.66 * ((bi + 1) / float(max(n_posts - 1, 1)))
                    z_a = root_z - f0 * arm_len
                    z_b = root_z - f1 * arm_len
                    p0 = (x_arm, y_lo if bi % 2 == 0 else y_up, z_a)
                    p1 = (x_arm, y_up if bi % 2 == 0 else y_lo, z_b)
                    kit.strut(parts, '%s.diag.%s.%d' % (name, stag, bi),
                              kit.ROLE_TRIM, p0, p1, hull_mat,
                              radius=max(beam_thick * 0.22, 0.028), vertices=8)

        # Forward grappling claw / ram tip & inward-biting tooth
        claw_len = max(arm_len * 0.20, beam_thick * 2.2)
        claw_z = z_end - claw_len * 0.35
        objs.append(kit.taper_block(
            parts, '%s.claw.%s' % (name, stag), kit.ROLE_ARMOUR,
            (x_arm - sign * beam_thick * 0.18, y_up, claw_z),
            (beam_thick * 0.92, beam_thick * 1.15, claw_len),
            hull_mat, front=(0.18, 0.24), back=(1.0, 1.0), bevel=bev * 0.6))
        if lower_chord:
            lo_claw_len = claw_len * 0.85
            lo_claw_z = lo_end - lo_claw_len * 0.22
            objs.append(kit.taper_block(
                parts, '%s.claw-lo.%s' % (name, stag), kit.ROLE_ARMOUR,
                (x_arm - sign * beam_thick * 0.14, y_lo, lo_claw_z),
                (beam_thick * 0.84, beam_thick * 0.90, lo_claw_len),
                hull_mat, front=(0.20, 0.25), back=(1.0, 1.0), bevel=bev * 0.5))

        # Inward-facing clamping bite jaw pad near tip (detail 2+)
        if detail >= 2:
            objs.append(kit.box(parts, '%s.bite.%s' % (name, stag),
                                kit.ROLE_TRIM,
                                (x_arm - sign * beam_thick * 0.62, y_up,
                                 z_end + arm_len * 0.18),
                                (beam_thick * 0.68, beam_thick * 0.78,
                                 arm_len * 0.22),
                                hull_mat, bevel=bev * 0.4, segments=1))

        # Dried-red tally armor cladding along upper outer mandible cheek
        if red_stripes and detail >= 2:
            objs.append(kit.box(parts, '%s.tally.%s' % (name, stag),
                                kit.ROLE_ACCENT,
                                (x_arm + sign * beam_thick * 0.46, y_up,
                                 root_z - arm_len * 0.42),
                                (beam_thick * 0.34, beam_thick * 0.88,
                                 arm_len * 0.42),
                                hull_mat, bevel=bev * 0.3, segments=1))

        # Warm amber boarding work light tucked on the inner cheek near hinge
        if detail >= 3:
            objs.append(_glow_box(
                glow, '%s.lamp.%s' % (name, stag),
                (x_arm - sign * beam_thick * 0.46, y_up - beam_thick * 0.12,
                 root_z - arm_len * 0.24),
                (max(beam_thick * 0.26, 0.045),
                 max(beam_thick * 0.34, 0.055),
                 max(arm_len * 0.09, 0.08)),
                glow_mat))

    # Recessed lower forward spreader tie-bar bridging port & stbd lower chords
    if lower_chord and detail >= 2:
        bar_z = root_z - (root_z - tip_z) * 0.32
        objs.append(kit.box(parts, name + '.spreader', kit.ROLE_ARMOUR,
                            (0.0, y_lo, bar_z),
                            (half_span * 2.04, beam_thick * 0.72, beam_thick * 0.85),
                            hull_mat, bevel=bev * 0.5, segments=segs))
    return objs


# ===========================================================================
# 3.  WELD BEAD & CAPTURE COLLAR (WATERPROOF BEVELED OCTAGONAL RINGS)
# ===========================================================================
def weld_bead(parts, name, hw, hh, yo, ch, z, mat,
              thickness=0.10, over=0.06, detail=1):
    """Raised beveled octagonal armour weld ring wrapping a section seam."""
    if detail < 1:
        return []
    segs = _segs(detail)
    bev = min(thickness * 0.28, 0.035) if detail >= 2 else 0.01
    ring = kit.chamfer_block(
        parts, name + '.ring', kit.ROLE_ARMOUR,
        (0.0, yo, z),
        ((hw + thickness) * 2.0, (hh + thickness) * 2.0, max(thickness * 2.0, 0.16)),
        mat, chamfer=ch, bevel=bev)
    _ = (over, segs)
    return [ring]


def capture_collar(parts, name, hw, hh, yo, ch, z, mat,
                   depth, ribs=4, detail=1):
    """Heavy zone-boundary capture collar: octagonal weld ring + beveled tie-ribs."""
    if detail < 1:
        return []
    segs = _segs(detail)
    objs = []
    thick = max(min(hw, hh) * 0.075, 0.11)
    bev = min(thick * 0.25, 0.04) if detail >= 2 else 0.015

    # Primary heavy octagonal weld flange
    objs.append(kit.chamfer_block(
        parts, name + '.flange', kit.ROLE_ARMOUR,
        (0.0, yo, z),
        ((hw + thick) * 2.0, (hh + thick) * 2.0, max(depth * 0.42, 0.20)),
        mat, chamfer=ch, bevel=bev))

    # Recessed dark weld seam groove right beside the flange
    if detail >= 2:
        objs.append(kit.chamfer_block(
            parts, name + '.seam', kit.ROLE_RECESS,
            (0.0, yo, z + depth * 0.24),
            ((hw + thick * 0.55) * 2.0, (hh + thick * 0.55) * 2.0,
             max(depth * 0.18, 0.10)),
            mat, chamfer=ch))

        # Beveled longitudinal mechanical tie-clamps on the four flat faces
        rib_w = max(min(hw, hh) * 0.08, 0.08)
        rib_t = max(thick * 1.05, 0.10)
        rib_cz = z + depth * 0.36
        flat_hw = max(hw - ch, hw * 0.30)
        flat_hh = max(hh - ch, hh * 0.30)
        for i in range(ribs):
            face = i % 4
            step = i // 4
            frac = 0.58 if step == 0 else 0.24
            if face == 0:
                loc = (flat_hw * frac, yo + hh + rib_t * 0.15, rib_cz)
                sz = (rib_w, rib_t * 1.4, depth)
            elif face == 2:
                loc = (-flat_hw * frac, yo - hh - rib_t * 0.15, rib_cz)
                sz = (rib_w, rib_t * 1.4, depth)
            elif face == 1:
                loc = (hw + rib_t * 0.15, yo + flat_hh * frac, rib_cz)
                sz = (rib_t * 1.4, rib_w, depth)
            else:
                loc = (-(hw + rib_t * 0.15), yo - flat_hh * frac, rib_cz)
                sz = (rib_t * 1.4, rib_w, depth)
            objs.append(kit.box(parts, '%s.rib.%02d' % (name, i), kit.ROLE_TRIM,
                                loc, sz, mat, bevel=bev * 0.45, segments=segs))
    return objs


# ===========================================================================
# 4.  TALLY BAND (DISCIPLINED DRIED-RED SCORED MARKS)
# ===========================================================================
def tally_band(parts, name, x, y, z0, z1, mat, strokes, inward, detail=1):
    """Disciplined run of beveled dried-red tally strokes on one flank."""
    if detail < 1 or strokes < 1:
        return []
    objs = []
    run = z1 - z0
    pitch = run / float(strokes)
    stroke_w = 0.14   # full X extent (buried deep inside flank)
    stroke_h = 0.34   # full Y extent
    stroke_d = min(0.08, pitch * 0.48)
    sx = x + inward * (stroke_w * 0.5 - 0.04)

    for i in range(strokes):
        sz = z0 + (i + 0.5) * pitch
        objs.append(kit.box(parts, '%s.%02d' % (name, i), kit.ROLE_ACCENT,
                            (sx, y, sz), (stroke_w, stroke_h, stroke_d),
                            mat, bevel=0.012 if detail >= 3 else 0.0, segments=1))
    return objs


# ===========================================================================
# 5.  GRAPPLE ARM (ARTICULATED HYDRAULIC BOARDING BOOM)
# ===========================================================================
def grapple_arm(parts, glow, name, root, tip, mat, glow_mat, radius, jaw, detail):
    """Swept articulated hydraulic grappling arm with beveled knuckle & claws."""
    if detail < 1:
        return []
    objs = []
    rx, ry, rz = root
    tx, ty, tz = tip
    segs = _segs(detail)
    s_verts = 12 if detail >= 3 else 8

    # Elbow knuckle biased slightly outward for an aggressive predatory crook
    kx = (rx + tx) * 0.5 + (0.14 * (1.0 if tx >= rx else -1.0) * max(radius * 4.0, 0.25))
    ky = (ry + ty) * 0.5 + radius * 0.6
    kz = (rz + tz) * 0.5

    # Reinforced cylindrical anchor socket at root (inside hull)
    objs.append(kit.cyl(parts, name + '.root-drum', kit.ROLE_ARMOUR,
                        root, radius * 2.0, radius * 2.4, mat,
                        rotation=_CYL_X, vertices=s_verts))

    # Main upper & lower hydraulic arm segments
    s0 = kit.strut(parts, name + '.seg0', kit.ROLE_HULL, root, (kx, ky, kz),
                   mat, radius * 1.15, vertices=s_verts)
    s1 = kit.strut(parts, name + '.seg1', kit.ROLE_ARMOUR, (kx, ky, kz), tip,
                   mat, radius * 0.96, vertices=s_verts)
    if s0:
        objs.append(s0)
    if s1:
        objs.append(s1)

    if detail < 2:
        return objs

    # Beveled octagonal elbow knuckle housing
    ksize = radius * 3.1
    objs.append(kit.chamfer_block(parts, name + '.knuckle', kit.ROLE_ARMOUR,
                                  (kx, ky, kz), (ksize, ksize, ksize * 1.15),
                                  mat, chamfer=ksize * 0.26, bevel=radius * 0.22))

    # Parallel copper hydraulic actuator rod along upper segment (detail 3)
    if detail >= 3:
        p0 = (rx, ry + radius * 1.35, rz)
        p1 = (kx, ky + radius * 1.25, kz)
        act = kit.strut(parts, name + '.piston', kit.ROLE_TRIM, p0, p1,
                        mat, radius * 0.45, vertices=8)
        if act:
            objs.append(act)

    # Converging pincer jaw opening toward -Z (nose)
    jaw_half = jaw * 0.5
    jaw_r = radius * 0.72
    wrist = (tx, ty, tz)
    objs.append(kit.chamfer_block(parts, name + '.wrist', kit.ROLE_HULL,
                                  wrist, (jaw * 0.72, radius * 2.2, radius * 2.4),
                                  mat, chamfer=radius * 0.45, bevel=radius * 0.16))
    for s_j, jtag in ((-1.0, 'a'), (1.0, 'b')):
        p_out = (tx + s_j * jaw_half, ty, tz - jaw * 0.42)
        p_tip = (tx + s_j * jaw_half * 0.55, ty, tz - jaw * 0.92)
        j0 = kit.strut(parts, '%s.jaw0.%s' % (name, jtag), kit.ROLE_ARMOUR,
                       wrist, p_out, mat, jaw_r, vertices=8)
        j1 = kit.strut(parts, '%s.jaw1.%s' % (name, jtag), kit.ROLE_TRIM,
                       p_out, p_tip, mat, jaw_r * 0.80, vertices=8)
        if j0:
            objs.append(j0)
        if j1:
            objs.append(j1)

    if detail >= 3:
        # Amber status work light seated directly on the knuckle top
        objs.append(_glow_box(glow, name + '.lamp',
                              (kx, ky + ksize * 0.48, kz),
                              (max(radius * 1.1, 0.07),
                               max(radius * 0.7, 0.05),
                               max(radius * 1.1, 0.07)),
                              glow_mat))
    _ = segs
    return objs


# ===========================================================================
# 6.  CLAMP PAD
# ===========================================================================
def clamp_pad(parts, name, loc, mat, size, teeth=3, detail=1):
    """Beveled magnetic clamp pad with gripping teeth on +Y face."""
    if detail < 1:
        return []
    lx, ly, lz = loc
    sx, sy, sz = size
    segs = _segs(detail)
    bev = min(sx, sy, sz) * 0.14 if detail >= 2 else 0.01
    objs = [kit.box(parts, name + '.pad', kit.ROLE_ARMOUR, loc, size, mat,
                    bevel=bev, segments=segs)]
    if detail < 2:
        return objs
    tooth_w = sx * 0.52
    tooth_h = max(sy * 0.42, 0.06)
    tooth_d = min(sz / max(teeth * 2.2, 1.0), 0.12)
    tooth_y = ly + sy * 0.5 + tooth_h * 0.35
    for i in range(teeth):
        tz = lz - sz * 0.42 + sz * 0.84 * (i / float(max(teeth - 1, 1))) if teeth > 1 else lz
        objs.append(kit.box(parts, '%s.tooth.%02d' % (name, i), kit.ROLE_TRIM,
                            (lx, tooth_y, tz), (tooth_w, tooth_h, tooth_d),
                            mat, bevel=0.01, segments=1))
    return objs


# ===========================================================================
# 7.  BREACH TUBE
# ===========================================================================
def breach_tube(parts, glow, name, z0, z1, mat, glow_mat, radius, detail, y_offset=0.0):
    """Armoured centreline breaching tube facing -Z with hollow glowing throat."""
    if detail < 1:
        return []
    objs = []
    length = z1 - z0
    ctr_z = (z0 + z1) * 0.5
    c_verts = _cyl_v(detail, 18, 14, 10)

    # Main heavy armored breaching bore
    objs.append(kit.cyl(parts, name + '.body', kit.ROLE_HULL,
                        (0.0, y_offset, ctr_z), radius, length, mat,
                        rotation=_CYL_Z, vertices=c_verts))

    if detail >= 2:
        # Torus armored reinforcement collars along the breaching tube
        n_rings = max(2, min(4, int(length / 1.4)))
        ring_minor = max(radius * 0.13, 0.032)
        for i in range(n_rings):
            rz = z0 + (i + 0.8) * length / float(n_rings + 0.8)
            objs.append(kit.torus(parts, '%s.ring.%02d' % (name, i),
                                  kit.ROLE_ARMOUR,
                                  (0.0, y_offset, rz),
                                  radius + ring_minor * 0.65, ring_minor,
                                  mat, rotation=_CYL_Z))

    # Hollow breaching mouth seal at z0 (-Z) with recessed warm amber lock light
    mouth_d = max(radius * 0.36, 0.12)
    objs.extend(hollow_nozzle(parts, glow, name + '.mouth',
                              (0.0, y_offset, z0 + mouth_d * 0.45),
                              radius * 0.98, mouth_d, mat, glow_mat, detail,
                              facing=-1.0, casing_role=kit.ROLE_ARMOUR,
                              lip_role=kit.ROLE_TRIM, use_torus=True))
    return objs


# ===========================================================================
# 8.  SHUTTER WELL (RECESSED HIDDEN WEAPON BAY)
# ===========================================================================
def shutter_well(parts, name, loc, mat, size, plates=2, open_frac=0.0, detail=1):
    """Beveled recessed weapon well with sliding armored shutter doors."""
    if detail < 1:
        return []
    lx, ly, lz = loc
    sx, sy, sz = size
    segs = _segs(detail)
    objs = []

    # Armored beveled coaming frame buried into deck
    bev = min(sx, sz) * 0.08 if detail >= 2 else 0.01
    objs.append(kit.box(parts, name + '.coaming', kit.ROLE_ARMOUR,
                        (lx, ly, lz), (sx * 1.12, sy, sz * 1.10),
                        mat, bevel=bev, segments=segs))
    # Recessed dark weapon well interior
    objs.append(kit.box(parts, name + '.well', kit.ROLE_RECESS,
                        (lx, ly + sy * 0.10, lz), (sx * 0.94, sy * 0.90, sz * 0.94),
                        mat))
    if detail < 2:
        return objs

    # Sliding beveled cover doors
    plate_t = max(sy * 0.24, 0.045)
    pairs = max(1, plates // 2)
    pair_sz = (sz * 0.92) / float(pairs)
    for p in range(pairs):
        pz = lz - sz * 0.46 + (p + 0.5) * pair_sz
        for s_idx, side in enumerate((-1.0, 1.0)):
            cx = lx + side * (sx * 0.23 + open_frac * sx * 0.28)
            cy = ly + sy * 0.52
            objs.append(kit.box(parts, '%s.plate.%02d' % (name, p * 2 + s_idx),
                                kit.ROLE_HULL,
                                (cx, cy, pz),
                                (sx * 0.44, plate_t, pair_sz * 0.92),
                                mat, bevel=min(plate_t * 0.35, 0.018),
                                segments=1))
    return objs


# ===========================================================================
# 9.  ARMORED TURRET (PASS C BROADSIDE / DORSAL BARBETTE)
# ===========================================================================
def armored_turret(parts, glow, name, loc, radius, height,
                   hull_mat, glow_mat, detail, barrels=2):
    """Crisp beveled Red Ledger gun barbette with twin smooth iron barrels."""
    if detail < 1:
        return []
    lx, ly, lz = loc
    segs = _segs(detail)
    c_verts = _cyl_v(detail, 16, 12, 8)
    objs = []

    # Armored circular barbette pedestal buried cleanly into deck
    objs.append(kit.cyl(parts, name + '.base', kit.ROLE_ARMOUR,
                        (lx, ly + height * 0.12 - _BURY * 0.5, lz),
                        radius * 1.08, height * 0.46 + _BURY,
                        hull_mat, vertices=c_verts))

    # Beveled hexagonal/chamfered gun turret house
    house_y = ly + height * 0.58
    house_h = height * 0.62
    objs.append(kit.chamfer_block(parts, name + '.house', kit.ROLE_HULL,
                                  (lx, house_y, lz + radius * 0.08),
                                  (radius * 1.85, house_h, radius * 2.05),
                                  hull_mat, chamfer=radius * 0.38,
                                  bevel=min(radius * 0.12, 0.04)))

    # Gun barrels projecting forward (-Z)
    b_len = radius * 2.45
    b_r = max(radius * 0.14, 0.036)
    b_z = lz - radius * 0.65 - b_len * 0.42
    offsets = [0.0] if barrels <= 1 else [-radius * 0.34, radius * 0.34]
    for bi, ox in enumerate(offsets):
        objs.append(kit.cyl(parts, '%s.barrel.%d' % (name, bi), kit.ROLE_HULL,
                            (lx + ox, house_y + house_h * 0.04, b_z),
                            b_r, b_len, hull_mat,
                            rotation=_CYL_Z, vertices=max(8, c_verts - 4)))
        if detail >= 2:
            objs.append(kit.cyl(parts, '%s.sleeve.%d' % (name, bi), kit.ROLE_TRIM,
                                (lx + ox, house_y + house_h * 0.04,
                                 b_z + b_len * 0.25),
                                b_r * 1.38, b_len * 0.34, hull_mat,
                                rotation=_CYL_Z, vertices=max(8, c_verts - 4)))

    # Recessed amber optic sight slit on forward turret brow (detail 3)
    if detail >= 3:
        objs.append(_glow_box(glow, name + '.sight',
                              (lx, house_y + house_h * 0.28, lz - radius * 0.94),
                              (radius * 0.52, max(house_h * 0.16, 0.04), 0.06),
                              glow_mat))
    _ = segs
    return objs


# ===========================================================================
# 10. VAULT BLOCK (SCULPTURAL BEVELED RANSOM / PRIZE VAULT)
# ===========================================================================
def vault_block(parts, glow, name, loc, mat, glow_mat, size, detail, pads=4):
    """Heavy beveled ransom/cargo vault locked in an armored structural cradle."""
    if detail < 1:
        return []
    lx, ly, lz = loc
    sx, sy, sz = size
    segs = _segs(detail)
    ch = min(sx, sy) * 0.24
    bev = min(sx, sy, sz) * 0.07 if detail >= 2 else 0.02
    objs = []

    # Main armored dark-iron octagonal vault hull
    objs.append(kit.chamfer_block(parts, name + '.body', kit.ROLE_HULL,
                                  loc, size, mat, chamfer=ch, bevel=bev))

    # Armored copper structural clamping ribs wrapping the vault
    if detail >= 2:
        rib_d = max(sz * 0.12, 0.12)
        for rz_off, rtag in ((-sz * 0.30, 'fwd'), (sz * 0.30, 'aft')):
            objs.append(kit.chamfer_block(parts, '%s.rib.%s' % (name, rtag),
                                          kit.ROLE_ARMOUR,
                                          (lx, ly, lz + rz_off),
                                          (sx * 1.07, sy * 1.07, rib_d),
                                          mat, chamfer=ch * 1.05, bevel=bev * 0.6))

        # Heavy armored cradle legs burying cleanly into host hull
        leg_h = max(sy * 0.26, 0.22)
        for s_x, xtag in ((-1.0, 'p'), (1.0, 's')):
            objs.append(kit.box(parts, '%s.cradle.%s' % (name, xtag),
                                kit.ROLE_ARMOUR,
                                (lx + s_x * sx * 0.34, ly - sy * 0.5 - leg_h * 0.25, lz),
                                (sx * 0.20, leg_h + _BURY, sz * 0.82),
                                mat, bevel=bev * 0.4, segments=1))

        # Recessed vault door on stern (+Z) face with copper locking bar
        door_z = lz + sz * 0.5
        objs.append(kit.box(parts, name + '.door', kit.ROLE_RECESS,
                            (lx, ly, door_z - 0.01),
                            (sx * 0.68, sy * 0.66, 0.08), mat))
        objs.append(kit.box(parts, name + '.lockbar', kit.ROLE_TRIM,
                            (lx, ly, door_z + 0.03),
                            (sx * 0.52, max(sy * 0.10, 0.06), 0.06),
                            mat, bevel=0.01, segments=1))

    if detail >= 3:
        # Amber seal status slit above the vault door
        door_z = lz + sz * 0.5
        objs.append(_glow_box(glow, name + '.slit',
                              (lx, ly + sy * 0.30, door_z + 0.03),
                              (min(sx * 0.34, 0.28), max(sy * 0.08, 0.05), 0.05),
                              glow_mat))
    _ = (pads, segs)
    return objs


# ===========================================================================
# 11. ARMORED BRIDGE & COUNTING HOUSE SUPERSTRUCTURES
# ===========================================================================
def armored_bridge(parts, glow, name, loc, width, height, length,
                   hull_mat, glow_mat, detail, tiers=2, antennas=True):
    """Stepped beveled Red Ledger command citadel (from 04-red-ledger-ship.png).

    loc -- (cx, y_base, cz) where y_base sits on the deck; buried cleanly below.
    """
    if detail < 1:
        return []
    cx, y0, cz = loc
    segs = _segs(detail)
    bev = min(width, height) * 0.07 if detail >= 2 else 0.02
    objs = []

    # Tier 1: sloped armored citadel plinth burying into hull deck
    t1_h = height * (0.56 if tiers >= 2 else 1.0)
    t1_y = y0 + t1_h * 0.5 - _BURY * 0.4
    objs.append(kit.taper_block(
        parts, name + '.tier1', kit.ROLE_HULL,
        (cx, t1_y, cz),
        (width, t1_h + _BURY * 0.8, length),
        hull_mat, front=(0.82, 0.86), back=(0.94, 0.96), bevel=bev))

    # Tier 1 beveled shoulder armor strakes
    if detail >= 2:
        for sign, stag in ((-1.0, 'port'), (1.0, 'stbd')):
            objs.append(kit.box(parts, '%s.cheek.%s' % (name, stag),
                                kit.ROLE_ARMOUR,
                                (cx + sign * width * 0.46, y0 + t1_h * 0.46, cz + length * 0.06),
                                (width * 0.14, t1_h * 0.52, length * 0.72),
                                hull_mat, bevel=bev * 0.6, segments=segs))

    # Upper command bridge deck (Tier 2) or single-tier bridge visor
    if tiers >= 2:
        t2_w = width * 0.72
        t2_h = height * 0.48
        t2_l = length * 0.66
        t2_z = cz + length * 0.08
        t2_y = y0 + t1_h + t2_h * 0.44
        objs.append(kit.taper_block(
            parts, name + '.tier2', kit.ROLE_HULL,
            (cx, t2_y, t2_z),
            (t2_w, t2_h, t2_l),
            hull_mat, front=(0.86, 0.88), back=(0.96, 0.96), bevel=bev * 0.8))
        brow_w, brow_h, brow_l, brow_y, brow_z = t2_w, t2_h, t2_l, t2_y, t2_z
    else:
        brow_w, brow_h, brow_l, brow_y, brow_z = width, t1_h, length, y0 + t1_h * 0.5, cz

    # Armored visor overhang & deeply recessed warm-amber command slit gallery
    vis_z = brow_z - brow_l * 0.44
    vis_y = brow_y + brow_h * 0.12
    slit_h = max(brow_h * 0.22, 0.08)
    objs.append(kit.box(parts, name + '.visor-cap', kit.ROLE_ARMOUR,
                        (cx, vis_y + slit_h * 0.85, vis_z - 0.04),
                        (brow_w * 0.86, max(brow_h * 0.18, 0.08), brow_l * 0.30),
                        hull_mat, bevel=bev * 0.5, segments=segs))
    objs.append(kit.box(parts, name + '.gallery-well', kit.ROLE_RECESS,
                        (cx, vis_y, vis_z - 0.02),
                        (brow_w * 0.78, slit_h * 1.15, brow_l * 0.16),
                        hull_mat))
    objs.append(_glow_box(glow, name + '.bridge-slit',
                          (cx, vis_y, vis_z - brow_l * 0.07),
                          (brow_w * 0.68, slit_h * 0.62, 0.08),
                          glow_mat))

    # Crisp dark armored mullions dividing the bridge viewport slit
    if detail >= 2:
        n_mul = 3 if brow_w >= 1.8 else 2
        for mi in range(n_mul):
            frac = -0.5 + (mi + 0.5) / float(n_mul)
            mx = cx + frac * brow_w * 0.62
            objs.append(kit.box(parts, '%s.mul.%d' % (name, mi), kit.ROLE_HULL,
                                (mx, vis_y, vis_z - brow_l * 0.08),
                                (max(brow_w * 0.055, 0.045), slit_h * 1.25, 0.11),
                                hull_mat))

    # Recessed side command slits on Tier 1 flanks (detail 3)
    if detail >= 3:
        for sign, stag in ((-1.0, 'port'), (1.0, 'stbd')):
            objs.append(_glow_box(
                glow, '%s.side-slit.%s' % (name, stag),
                (cx + sign * (width * 0.47), y0 + t1_h * 0.72, cz - length * 0.04),
                (0.06, max(t1_h * 0.12, 0.06), length * 0.34),
                glow_mat))

    # Stepped command cupola + twin communications masts (from concept art)
    if antennas and detail >= 2:
        top_y = brow_y + brow_h * 0.5
        cup_w = brow_w * 0.44
        cup_h = max(brow_h * 0.34, 0.14)
        cup_l = brow_l * 0.38
        objs.append(kit.chamfer_block(parts, name + '.cupola', kit.ROLE_ARMOUR,
                                      (cx, top_y + cup_h * 0.35, brow_z + brow_l * 0.08),
                                      (cup_w, cup_h, cup_l),
                                      hull_mat, chamfer=cup_w * 0.22,
                                      bevel=bev * 0.4))
        mast_h = max(height * 0.46, 0.45)
        mast_r = max(min(width, height) * 0.028, 0.025)
        c_v = _cyl_v(detail, 10, 8, 6)
        objs.append(kit.cyl(parts, name + '.mast.main', kit.ROLE_TRIM,
                            (cx - cup_w * 0.18, top_y + cup_h * 0.5 + mast_h * 0.45,
                             brow_z + brow_l * 0.08),
                            mast_r, mast_h, hull_mat, vertices=c_v))
        if detail >= 3:
            objs.append(kit.cyl(parts, name + '.mast.sec', kit.ROLE_HULL,
                                (cx + cup_w * 0.22, top_y + cup_h * 0.5 + mast_h * 0.32,
                                 brow_z + brow_l * 0.22),
                                mast_r * 0.85, mast_h * 0.72, hull_mat, vertices=c_v))
    return objs


def counting_house(parts, glow, name, loc, mat, glow_mat, size, detail):
    """Mobile counting-house command module with beveled armor & amber slits."""
    if detail < 1:
        return []
    lx, ly, lz = loc
    sx, sy, sz = size
    return armored_bridge(
        parts, glow, name,
        (lx, ly - sy * 0.5, lz),
        width=sx, height=sy, length=sz,
        hull_mat=mat, glow_mat=glow_mat, detail=detail,
        tiers=1, antennas=(detail >= 2))


# ===========================================================================
# 12. TRANSFER LOCK (CAGED PRISONER / CARGO LOCK)
# ===========================================================================
def transfer_lock(parts, glow, name, loc, mat, glow_mat, size, detail):
    """Caged prisoner/cargo transfer lock facing -Z."""
    if detail < 1:
        return []
    lx, ly, lz = loc
    sx, sy, sz = size
    c_verts = _cyl_v(detail, 16, 12, 8)
    objs = []

    bore_r = min(sx, sy) * 0.30
    cage_r = bore_r * 1.72

    # Armored transfer bore cylinder
    objs.append(kit.cyl(parts, name + '.bore', kit.ROLE_HULL,
                        (lx, ly, lz), bore_r, sz, mat,
                        rotation=_CYL_Z, vertices=c_verts))
    # Front & aft armored torus collar rings
    objs.append(kit.torus(parts, name + '.collar-f', kit.ROLE_ARMOUR,
                          (lx, ly, lz - sz * 0.44), bore_r * 1.12,
                          max(bore_r * 0.22, 0.035), mat, rotation=_CYL_Z))

    if detail >= 2:
        # Recessed dark hatch face on -Z entry
        objs.append(kit.cyl(parts, name + '.hatch', kit.ROLE_RECESS,
                            (lx, ly, lz - sz * 0.48), bore_r * 0.76, 0.08,
                            mat, rotation=_CYL_Z, vertices=c_verts))
        # Six longitudinal heavy cage bars anchored into front/aft rings
        bar_r = max(bore_r * 0.11, 0.028)
        objs.append(kit.torus(parts, name + '.cage-ring-f', kit.ROLE_ARMOUR,
                              (lx, ly, lz - sz * 0.42), cage_r, bar_r * 1.2,
                              mat, rotation=_CYL_Z))
        objs.append(kit.torus(parts, name + '.cage-ring-a', kit.ROLE_ARMOUR,
                              (lx, ly, lz + sz * 0.42), cage_r, bar_r * 1.2,
                              mat, rotation=_CYL_Z))
        for i in range(6):
            ang = 2.0 * math.pi * i / 6.0
            bx = lx + cage_r * math.cos(ang)
            by = ly + cage_r * math.sin(ang)
            bar = kit.strut(parts, '%s.bar.%02d' % (name, i), kit.ROLE_TRIM,
                            (bx, by, lz - sz * 0.44),
                            (bx, by, lz + sz * 0.44),
                            mat, bar_r, vertices=6)
            if bar:
                objs.append(bar)
        # Radial spokes tying outer cage ring solidly to inner bore
        for i in range(3):
            ang = 2.0 * math.pi * i / 3.0
            sx_e = lx + cage_r * math.cos(ang)
            sy_e = ly + cage_r * math.sin(ang)
            kit.strut(parts, '%s.spoke.%d' % (name, i), kit.ROLE_ARMOUR,
                      (lx, ly, lz), (sx_e, sy_e, lz), mat, bar_r * 1.1, vertices=6)

    if detail >= 3:
        objs.append(_glow_box(glow, name + '.lamp',
                              (lx, ly + cage_r - 0.02, lz - sz * 0.36),
                              (0.09, 0.08, 0.11), glow_mat))
    return objs


# ===========================================================================
# 13. REVERSE BLOCK (FORWARD-FACING BRAKING THRUSTERS)
# ===========================================================================
def reverse_block(parts, glow, name, loc, mat, glow_mat, size, detail):
    """Forward-facing reverse-thrust braking block with hollow -Z nozzles."""
    if detail < 1:
        return []
    lx, ly, lz = loc
    sx, sy, sz = size
    ch = min(sx, sy) * 0.26
    bev = min(sx, sy) * 0.08 if detail >= 2 else 0.015
    objs = []

    objs.append(kit.chamfer_block(parts, name + '.housing', kit.ROLE_HULL,
                                  loc, size, mat, chamfer=ch, bevel=bev))
    if detail >= 2:
        # Welded copper collar band around aft attachment end
        objs.append(kit.chamfer_block(parts, name + '.collar', kit.ROLE_ARMOUR,
                                      (lx, ly, lz + sz * 0.34),
                                      (sx * 1.08, sy * 1.08, sz * 0.24),
                                      mat, chamfer=ch * 1.05, bevel=bev * 0.6))
        # Hollow braking nozzles facing -Z (nose)
        n_noz = 2 if sx >= sy * 1.35 else 1
        noz_r = min((sx * 0.80) / float(n_noz) * 0.44, sy * 0.36)
        noz_d = max(sz * 0.18, 0.09)
        face_z = lz - sz * 0.5 + 0.02
        for i in range(n_noz):
            nx = lx + ((i - (n_noz - 1) * 0.5) * (sx * 0.46) if n_noz > 1 else 0.0)
            objs.extend(hollow_nozzle(parts, glow, '%s.noz.%d' % (name, i),
                                      (nx, ly, face_z), noz_r, noz_d,
                                      mat, glow_mat, detail,
                                      facing=-1.0, casing_role=kit.ROLE_ARMOUR,
                                      lip_role=kit.ROLE_TRIM,
                                      use_torus=(detail >= 3)))
    return objs


# ===========================================================================
# 14. RAM PROW (FIXED TAPERED BEVELED WEDGE WEAPON)
# ===========================================================================
def ram_prow(parts, name, z_tip, z_root, half_w, half_h, mat,
             courses=3, detail=1, y_offset=0.0):
    """Deep welded beveled iron wedge ram with properly tapered armor ribs.

    Fixes old Pass B defect where un-tapered plate_course boxes stuck out
    like a flat cardboard slab.
    """
    if detail < 1:
        return []
    objs = []
    prow_len = z_root - z_tip
    if prow_len <= 0.05:
        return []
    ctr_z = (z_tip + z_root) * 0.5
    bev = min(half_w, half_h) * 0.08 if detail >= 2 else 0.02

    # Main beveled dark-iron tapered ram core
    objs.append(kit.taper_block(
        parts, name + '.core', kit.ROLE_HULL,
        (0.0, y_offset, ctr_z),
        (half_w * 2.0, half_h * 2.0, prow_len),
        mat, front=(0.12, 0.16), back=(1.0, 1.0), bevel=bev))

    # Hardened copper/iron cutting prow blade running top-to-bottom along centreline
    objs.append(kit.taper_block(
        parts, name + '.blade', kit.ROLE_ARMOUR,
        (0.0, y_offset, ctr_z - prow_len * 0.04),
        (half_w * 0.42, half_h * 2.16, prow_len * 0.96),
        mat, front=(0.14, 0.34), back=(0.92, 0.96), bevel=bev * 0.6))

    if detail >= 2:
        # Properly tapered stepped cheek armor plates hugging the wedge slope
        n_steps = max(2, min(courses, 3))
        for si in range(n_steps):
            t0 = si / float(n_steps)
            t1 = (si + 1) / float(n_steps)
            s_z0 = z_tip + t0 * prow_len
            s_z1 = z_tip + t1 * prow_len
            s_len = (s_z1 - s_z0) * 0.90
            s_cz = (s_z0 + s_z1) * 0.5
            # Interpolate section width/height cleanly along the wedge taper
            w0 = half_w * (0.12 + 0.88 * t0)
            w1 = half_w * (0.12 + 0.88 * t1)
            h0 = half_h * (0.16 + 0.84 * t0)
            h1 = half_h * (0.16 + 0.84 * t1)
            role = kit.ROLE_ARMOUR if si == 0 else kit.ROLE_HULL
            objs.append(kit.taper_block(
                parts, '%s.strake.%d' % (name, si), role,
                (0.0, y_offset, s_cz),
                (w1 * 2.08, h1 * 1.42, s_len),
                mat, front=(max(w0 / max(w1, 0.05), 0.18),
                            max(h0 / max(h1, 0.05), 0.24)),
                back=(1.0, 1.0), bevel=bev * 0.45))

        # Horizontal cheek breaker ribs (copper trim)
        objs.append(kit.taper_block(
            parts, name + '.chin-rib', kit.ROLE_TRIM,
            (0.0, y_offset - half_h * 0.62, ctr_z + prow_len * 0.08),
            (half_w * 1.48, half_h * 0.36, prow_len * 0.78),
            mat, front=(0.20, 0.55), back=(1.0, 1.0), bevel=bev * 0.35))

    return objs


# ===========================================================================
# 15. RECESSED AMBER MECHANICAL GALLERY (FROM 04-RED-LEDGER-SHIP.PNG)
# ===========================================================================
def recessed_amber_gallery(parts, glow, name, x, y, z0, z1, height, face,
                           hull_mat, glow_mat, detail, bays=5, surf=None):
    """Longitudinal recessed mechanical bay with warm amber interior work lights.

    Directly reproduces the glowing under-deck and mid-flank industrial bays
    from docs/FactionExamples/04-red-ledger-ship.png.
    face -- 'x' (starboard) or '-x' (port).
    """
    if detail < 2 or z1 <= z0:
        return []
    sgn = 1.0 if face == 'x' else -1.0
    segs = _segs(detail)
    run = z1 - z0
    n_bays = max(2, bays if detail >= 3 else max(2, bays // 2))
    bay_len = run / float(n_bays)
    objs = []

    for i in range(n_bays):
        cz = z0 + (i + 0.5) * bay_len
        sx = surf(cz, y) if surf is not None else x
        if surf is not None and sx == 0.0:
            continue
        # Recessed dark bay cavity buried deeply into hull (outer face at sx + 0.04)
        objs.append(kit.box(parts, '%s.bay.%02d' % (name, i), kit.ROLE_RECESS,
                            (sx - sgn * 0.06, y, cz),
                            (0.20, height * 0.86, bay_len * 0.84),
                            hull_mat))
        # Upper & lower beveled armor brow rails framing the recessed slit (outer face sx + 0.12)
        for y_s, rtag in ((1.0, 'top'), (-1.0, 'bot')):
            objs.append(kit.box(parts, '%s.rail.%02d.%s' % (name, i, rtag),
                                kit.ROLE_ARMOUR,
                                (sx + sgn * 0.02, y + y_s * height * 0.44, cz),
                                (0.20, max(height * 0.22, 0.05), bay_len * 0.94),
                                hull_mat, bevel=0.015 if detail >= 3 else 0.0,
                                segments=segs))
        # Warm amber interior work-light slit proudly visible inside the dark recess
        objs.append(_glow_box(glow, '%s.glow.%02d' % (name, i),
                              (sx + sgn * 0.055, y, cz),
                              (0.045, max(height * 0.38, 0.06), bay_len * 0.68),
                              glow_mat))
    return objs


# ===========================================================================
# 16. LAMP RUN & BEVELED RADIATOR ARMOR WING & SEIZED CONTAINER RACK
# ===========================================================================
def lamp_run(parts, glow, name, x, y, z0, z1, glow_mat, mat, spacing, detail):
    """Amber work lamps mounted on a beveled copper mounting rail."""
    if detail < 1 or z1 <= z0:
        return []
    objs = []
    run_len = z1 - z0
    ctr_z = (z0 + z1) * 0.5
    objs.append(kit.box(parts, name + '.strip', kit.ROLE_TRIM,
                        (x, y, ctr_z), (0.09, 0.07, run_len),
                        mat, bevel=0.01 if detail >= 3 else 0.0, segments=1))
    if detail < 2:
        return objs
    count = max(1, int(run_len / spacing))
    if detail == 2:
        count = max(1, (count + 1) // 2)
    pitch = run_len / float(count)
    for i in range(count):
        lz = z0 + (i + 0.5) * pitch
        objs.append(_glow_box(glow, '%s.lamp.%02d' % (name, i),
                              (x, y + 0.04, lz), (0.10, 0.08, 0.09), glow_mat))
    return objs


def radiator_panel(parts, name, loc, mat, size, fins=0, detail=1):
    """Beveled armored Red Ledger thermal radiator wing (never a flat box)."""
    if detail < 1:
        return []
    lx, ly, lz = loc
    sx, sy, sz = size
    segs = _segs(detail)
    bev = min(sx, sy, sz) * 0.16 if detail >= 2 else 0.015
    objs = []

    # Main beveled dark-iron armor panel
    objs.append(kit.box(parts, name + '.panel', kit.ROLE_HULL,
                        loc, size, mat, bevel=bev, segments=segs))
    if detail >= 2:
        # Reinforced tarnished-copper spine root & leading/trailing edge frame
        objs.append(kit.box(parts, name + '.frame-f', kit.ROLE_ARMOUR,
                            (lx, ly, lz - sz * 0.44),
                            (sx * 1.18, sy * 1.04, max(sz * 0.12, 0.09)),
                            mat, bevel=bev * 0.5, segments=1))
        objs.append(kit.box(parts, name + '.frame-a', kit.ROLE_ARMOUR,
                            (lx, ly, lz + sz * 0.44),
                            (sx * 1.18, sy * 1.04, max(sz * 0.12, 0.09)),
                            mat, bevel=bev * 0.5, segments=1))
        # Recessed dark thermal channel across panel mid
        objs.append(kit.box(parts, name + '.core', kit.ROLE_RECESS,
                            loc, (sx * 1.08, sy * 0.62, sz * 0.68), mat))
    _ = fins
    return objs


def seized_container_rack(parts, glow, name, loc, size, hull_mat, glow_mat,
                          detail, count=4, accent_idx=1):
    """Modular seized cargo container cluster with armored clamp frames.

    Replaces giant flat freighter slabs with crisp, architectural beveled
    shipping pods held in heavy Red Ledger tie-down cradles.
    """
    if detail < 1:
        return []
    lx, ly, lz = loc
    sx, sy, sz = size
    segs = _segs(detail)
    bev = min(sx, sy) * 0.06 if detail >= 2 else 0.02
    objs = []

    # Heavy structural rack rail base buried into host spine
    objs.append(kit.box(parts, name + '.rail', kit.ROLE_ARMOUR,
                        (lx, ly - sy * 0.46, lz),
                        (sx * 1.04, sy * 0.22 + _BURY, sz * 1.02),
                        hull_mat, bevel=bev * 0.5, segments=1))

    n = max(1, count if detail >= 2 else max(1, count // 2))
    gap = sz * 0.04
    pod_z = (sz - gap * (n - 1)) / float(n)
    for i in range(n):
        pz = lz - sz * 0.5 + (i + 0.5) * pod_z + i * gap
        if i == accent_idx:
            role = kit.ROLE_ACCENT
        elif i % 2 == 1:
            role = kit.ROLE_ARMOUR
        else:
            role = kit.ROLE_HULL
        objs.append(kit.chamfer_block(
            parts, '%s.pod.%02d' % (name, i), role,
            (lx, ly + sy * 0.02, pz),
            (sx * 0.96, sy * 0.88, pod_z * 0.94),
            hull_mat, chamfer=min(sx, sy) * 0.16, bevel=bev))
        # Structural tie-down clamp strap over each container (detail 3)
        if detail >= 3:
            objs.append(kit.box(parts, '%s.clamp.%02d' % (name, i), kit.ROLE_TRIM,
                                (lx, ly + sy * 0.04, pz),
                                (sx * 1.04, sy * 0.94, pod_z * 0.16),
                                hull_mat, bevel=bev * 0.35, segments=1))
    _ = (glow, glow_mat, segs)
    return objs
