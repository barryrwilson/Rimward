"""Veridian Combine Ace — PATENT DEMONSTRATOR (Pass C hero resculpt).

Bible §4.1 Ace: A proprietary, unusually seamless test craft built around
an oversized emerald sensor aperture and high-output drive. Fewer visible
seams than the rest of the fleet and one unmistakable split-tail profile.

Pass C design matching veridian/frigate and 01-veridian-combine-ship.png:
  - Seamless sculpted 9-station chamfered aerospace chassis (~8.0 u long,
    ht/len ~0.24) with continuous pale-sage upper carapace wrapping smoothly
    over a dark-graphite ventral core (zero chunky zone collars)
  - Oversized bow emerald sensor aperture: deep machined chamfered nose cowl
    framing a huge concentric double-ring torus bezel and recessed glowing
    emerald optical lens eye, flanked by twin razor emerald slit intakes
  - Flush low-profile dark canopy with wrap-around emerald telemetry visor
    and aerodynamic dorsal spine fairing
  - Unmistakable split-tail profile: twin swept chamfered engine booms
    spanning the stern around an open central throat, braced by a machined
    mid-aft structural yoke and swept outer stabilizer blades
  - High-output twin oversized hollow emerald ion drives (large concentric
    kit.torus trim bezels + deep recessed bells + bright proud emerald cores
    + flanking vernier micro-nozzles)
  - Recessed seamless cheek beam ports tucked flush into the forward hull

All parts overlap their host by >= 0.12 u and keep thickness >= 0.10 u so
probe-ship-islands sees ONE 26-connected body at every LOD.
"""
import math
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
import ship_kit as kit

from . import surface as sf


_CYL_Z = (math.pi * 0.5, 0.0, 0.0)


def _glow(obj):
    if obj:
        obj['skin_role'] = 'glow'
    return obj


def _ace_stations():
    """Seamless sculpted prototype fuselage loft (nose -3.95, yoke aft +1.65)."""
    return [
        sf.fair(-3.95, 0.88, 0.50,  0.04, k=0.34),  # oversized sensor aperture cowl
        sf.fair(-3.25, 1.08, 0.62,  0.06, k=0.32),  # forward nose flare
        sf.fair(-2.20, 1.18, 0.68,  0.08, k=0.30),  # seamless cheek cowling
        sf.fair(-1.00, 1.24, 0.72,  0.08, k=0.30),  # cockpit / reactor core
        sf.fair( 0.20, 1.28, 0.68,  0.06, k=0.30),  # wide split-tail shoulder
        sf.fair( 1.05, 1.20, 0.58,  0.04, k=0.30),  # aft yoke root
        sf.fair( 1.65, 0.92, 0.44,  0.02, k=0.30),  # central split-tail notch face
    ]


def _add_tail_boom(parts, glow, name, side, hull_mat, glow_mat, detail):
    """One arm of the Ace's unmistakable split-tail boom + high-output drive."""
    bev = 0.065 if detail >= 2 else 0.03
    segs = 2 if detail >= 3 else 1
    bx = side * 1.08

    # Forward yoke shoulder anchoring the boom solidly into the core hull
    kit.box(parts, name + '.shoulder', kit.ROLE_ARMOUR,
            (side * 0.92, 0.06, 0.72),
            (0.92, 0.96, 1.85), hull_mat, bevel=bev, segments=segs)
    # Main sculpted split-tail boom nacelle spanning z = 0.85 .. 3.65
    kit.box(parts, name + '.boom.upper', kit.ROLE_ARMOUR,
            (bx, 0.14, 2.25),
            (0.84, 0.64, 2.85), hull_mat, bevel=0.09, segments=segs)
    kit.box(parts, name + '.boom.lower', kit.ROLE_HULL,
            (bx, -0.18, 2.20),
            (0.76, 0.52, 2.75), hull_mat, bevel=0.07, segments=segs)

    # Swept aerodynamic outer stabilizer blade extending beam to x ≈ ±2.10
    kit.box(parts, name + '.fin.blade', kit.ROLE_ARMOUR,
            (side * 1.66, -0.02, 2.15),
            (0.88, 0.16, 2.10), hull_mat, bevel=0.035, segments=segs)
    kit.box(parts, name + '.fin.tip', kit.ROLE_HULL,
            (side * 2.04, -0.02, 2.40),
            (0.24, 0.24, 1.55), hull_mat, bevel=0.03, segments=segs)
    if detail >= 2:
        kit.box(parts, name + '.fin.accent', kit.ROLE_ACCENT,
                (side * 2.13, -0.02, 2.40),
                (0.10, 0.10, 1.15), hull_mat)
        # Sleek swept upper tail dorsal strake fin on each boom
        kit.taper_block(parts, name + '.strake', kit.ROLE_ARMOUR,
                        (bx + side * 0.14, 0.56, 2.50),
                        (0.16, 0.42, 1.72), hull_mat,
                        front=(0.80, 0.42), back=(1.00, 1.00), bevel=0.025)
        # Outboard recessed emerald telemetry strip along the nacelle flank
        kit.box(parts, name + '.recess', kit.ROLE_RECESS,
                (bx + side * 0.39, 0.12, 1.95),
                (0.12, 0.18, 1.15), hull_mat)
        st = kit.box(glow, name + '.strip', kit.ROLE_RECESS,
                     (bx + side * 0.43, 0.12, 1.95),
                     (0.10, 0.10, 0.78), glow_mat)
        _glow(st)

    # High-output oversized hollow emerald ion drive nozzle at z ≈ 3.65..4.02
    z_nozzle = 3.62
    kit.box(parts, name + '.shroud', kit.ROLE_HULL,
            (bx, 0.00, z_nozzle - 0.14),
            (0.82, 0.86, 0.56), hull_mat, bevel=0.05, segments=segs)
    # Deep recessed exhaust bell spanning [z_nozzle + 0.02, z_nozzle + 0.34]
    kit.cyl(parts, name + '.bell', kit.ROLE_RECESS,
            (bx, 0.00, z_nozzle + 0.18),
            0.31, 0.32, hull_mat, rotation=_CYL_Z,
            vertices=16 if detail >= 3 else 10)
    # Outer high-output trim torus lip at z_nozzle + 0.36
    kit.torus(parts, name + '.lip.outer', kit.ROLE_TRIM,
              (bx, 0.00, z_nozzle + 0.36),
              0.30, 0.062, hull_mat, rotation=_CYL_Z)
    if detail >= 2:
        # Secondary concentric stator ring inside the main nozzle lip
        kit.torus(parts, name + '.lip.inner', kit.ROLE_ARMOUR,
                  (bx, 0.00, z_nozzle + 0.32),
                  0.21, 0.032, hull_mat, rotation=_CYL_Z)
    # Bright proud emerald ion core spanning [z_nozzle + 0.28, z_nozzle + 0.42]
    ex = kit.cyl(glow, name + '.glow', kit.ROLE_RECESS,
                 (bx, 0.00, z_nozzle + 0.35),
                 0.23, 0.14, glow_mat, rotation=_CYL_Z,
                 vertices=14 if detail >= 3 else 8)
    _glow(ex)


def build_ace(parts, glow, l, b, h, hull_mat, glow_mat, detail):
    """Build the Pass C Veridian Combine Patent Demonstrator Ace."""
    _ = (l, b, h)
    stations = _ace_stations()
    segs = 2 if detail >= 3 else 1

    # ── 1. Seamless sculpted fuselage + continuous upper carapace (detail 0+) ─
    kit.hull_loft(parts, 'ace.hull', kit.ROLE_HULL, stations, hull_mat)

    # One long, unusually seamless pale-sage dorsal aerodynamic carapace
    # Top sits at y = 0.85, cleanly enveloping the inner loft peak (y = 0.80)
    kit.box(parts, 'ace.carapace.main', kit.ROLE_ARMOUR,
            (0.0, 0.56, -1.25),
            (2.08, 0.58, 4.95), hull_mat, bevel=0.16, segments=segs)
    # Smooth tapered forward cowl fairing seamlessly meeting the aperture
    kit.taper_block(parts, 'ace.carapace.nose', kit.ROLE_ARMOUR,
                    (0.0, 0.42, -3.15),
                    (1.96, 0.56, 1.65), hull_mat,
                    front=(0.86, 0.80), back=(1.04, 1.00), bevel=0.08)
    # Deep dark-graphite ventral aero-keel & radiator scoop
    kit.box(parts, 'ace.keel.ventral', kit.ROLE_HULL,
            (0.0, -0.46, -1.15),
            (1.48, 0.58, 4.75), hull_mat, bevel=0.10, segments=segs)
    kit.taper_block(parts, 'ace.keel.chin', kit.ROLE_HULL,
                    (0.0, -0.58, -2.95),
                    (1.36, 0.38, 1.55), hull_mat,
                    front=(0.76, 0.68), back=(1.02, 1.00), bevel=0.06)

    # ── 2. Oversized bow emerald sensor aperture (detail 0+) ────────────────
    z_nose = -3.88
    # Machined chamfered nose surround hood
    kit.box(parts, 'ace.survey-head.hood', kit.ROLE_ARMOUR,
            (0.0, 0.08, z_nose + 0.24),
            (1.78, 1.06, 0.72), hull_mat, bevel=0.12, segments=segs)
    # Deep dark aperture housing recess (front face at z_nose - 0.10)
    kit.cyl(parts, 'ace.survey-head.bore', kit.ROLE_RECESS,
            (0.0, 0.08, z_nose + 0.06),
            0.44, 0.32, hull_mat, rotation=_CYL_Z,
            vertices=18 if detail >= 3 else 12)
    # Oversized outer machined torus bezel framing the signature emerald eye
    kit.torus(parts, 'ace.survey-head.bezel.outer', kit.ROLE_TRIM,
              (0.0, 0.08, z_nose - 0.16),
              0.44, 0.072, hull_mat, rotation=_CYL_Z)
    if detail >= 2:
        kit.torus(parts, 'ace.survey-head.bezel.inner', kit.ROLE_ARMOUR,
                  (0.0, 0.08, z_nose - 0.19),
                  0.33, 0.036, hull_mat, rotation=_CYL_Z)
    # Huge proud glowing emerald primary sensor optic eye (spans [z_nose - 0.21, z_nose - 0.05])
    eye = kit.cyl(glow, 'ace.survey-head.eye', kit.ROLE_RECESS,
                  (0.0, 0.08, z_nose - 0.13),
                  0.31, 0.16, glow_mat, rotation=_CYL_Z,
                  vertices=16 if detail >= 3 else 10)
    _glow(eye)
    # Flanking emerald aperture accent slits on the nose cheeks
    for side, tag in ((-1.0, 'port'), (1.0, 'stbd')):
        kit.box(parts, f'ace.survey-head.cheek.{tag}', kit.ROLE_RECESS,
                (side * 0.72, 0.08, z_nose - 0.02),
                (0.32, 0.34, 0.28), hull_mat)
        sl = kit.box(glow, f'ace.survey-head.slit.{tag}', kit.ROLE_RECESS,
                     (side * 0.72, 0.08, z_nose - 0.14),
                     (0.22, 0.18, 0.10), glow_mat)
        _glow(sl)
    # Subtle emerald recognition bar beneath the oversized aperture
    kit.box(parts, 'ace.survey-head.accent', kit.ROLE_ACCENT,
            (0.0, -0.44, z_nose + 0.04),
            (1.48, 0.10, 0.20), hull_mat)

    # ── 3. Unmistakable split-tail yoke & twin high-output booms (detail 0+) ─
    # Strong structural mid-aft bridge yoke uniting both booms across the notch
    kit.box(parts, 'ace.yoke.core', kit.ROLE_HULL,
            (0.0, 0.00, 1.05),
            (2.24, 0.62, 1.15), hull_mat, bevel=0.07, segments=segs)
    kit.box(parts, 'ace.yoke.cap', kit.ROLE_ARMOUR,
            (0.0, 0.36, 0.92),
            (2.08, 0.28, 0.92), hull_mat, bevel=0.06, segments=segs)
    # Recessed dark cooling plenum inside the open central split-tail notch
    kit.box(parts, 'ace.notch.vent', kit.ROLE_RECESS,
            (0.0, 0.00, 1.62),
            (1.06, 0.44, 0.28), hull_mat)
    if detail >= 2:
        ng = kit.box(glow, 'ace.notch.glow', kit.ROLE_RECESS,
                     (0.0, 0.00, 1.72),
                     (0.68, 0.16, 0.12), glow_mat)
        _glow(ng)

    for side, tag in ((-1.0, 'port'), (1.0, 'stbd')):
        _add_tail_boom(parts, glow, f'ace.tail.{tag}', side,
                       hull_mat, glow_mat, detail)

    if detail < 1:
        return

    # ── 4. Flush aerodynamic cockpit fairing & seamless dorsal spine ────────
    kit.taper_block(parts, 'ace.canopy.frame', kit.ROLE_HULL,
                    (0.0, 0.94, -1.25),
                    (1.16, 0.36, 2.35), hull_mat,
                    front=(0.68, 0.65), back=(0.82, 0.72), bevel=0.05)
    # Sleek dorsal spine fairing running aft cleanly into the yoke
    kit.box(parts, 'ace.spine.ridge', kit.ROLE_ARMOUR,
            (0.0, 0.84, 0.25),
            (0.68, 0.32, 2.05), hull_mat, bevel=0.06, segments=segs)
    if detail >= 2:
        kit.box(parts, 'ace.spine.accent', kit.ROLE_ACCENT,
                (0.0, 0.98, 0.25),
                (0.22, 0.10, 1.65), hull_mat)
        # Flush wrap-around emerald cockpit visor slits
        cv = kit.box(glow, 'ace.canopy.visor.c', kit.ROLE_RECESS,
                     (0.0, 0.94, -2.36),
                     (0.58, 0.12, 0.14), glow_mat)
        _glow(cv)
        for side, tag in ((-1.0, 'port'), (1.0, 'stbd')):
            sv = kit.box(glow, f'ace.canopy.visor.{tag}', kit.ROLE_RECESS,
                         (side * 0.48, 0.94, -1.85),
                         (0.12, 0.11, 0.68), glow_mat)
            _glow(sv)

    # ── 5. Sleek forward aero strakes & recessed cheek beam emitters ────────
    for side, tag in ((-1.0, 'port'), (1.0, 'stbd')):
        # Forward blended cheek strake hugging the seamless fuselage
        kit.box(parts, f'ace.cheek.fairing.{tag}', kit.ROLE_ARMOUR,
                (side * 1.24, -0.04, -1.45),
                (0.48, 0.44, 3.05), hull_mat, bevel=0.07, segments=segs)
        # Recessed precision beam emitter barrel tucked cleanly in the cheek
        kit.box(parts, f'ace.emitter.bay.{tag}', kit.ROLE_RECESS,
                (side * 1.26, -0.04, -2.92),
                (0.28, 0.26, 0.34), hull_mat)
        if detail >= 2:
            kit.cyl(parts, f'ace.emitter.barrel.{tag}', kit.ROLE_TRIM,
                    (side * 1.26, -0.04, -3.18),
                    0.065, 0.56, hull_mat, rotation=_CYL_Z,
                    vertices=10 if detail >= 3 else 8)
            # Swept mid-body winglet root blending fuselage into the split-tail
            kit.box(parts, f'ace.chines.{tag}', kit.ROLE_HULL,
                    (side * 1.48, -0.06, 0.25),
                    (0.58, 0.22, 1.95), hull_mat, bevel=0.04, segments=segs)
            nav = kit.box(glow, f'ace.navigation-light.{tag}', kit.ROLE_RECESS,
                          (side * 1.46, 0.12, -2.55),
                          (0.10, 0.10, 0.16), glow_mat)
            _glow(nav)
