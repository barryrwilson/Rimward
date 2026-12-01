"""The Beautiful Ones Jump Gate — xenobiology pearl-ivory & iridescent indigo
living manta/petal sculpture cradling a bioluminescent turquoise-violet bore,
with sculpted organic bone ribs, sweeping lateral wings, and coral fin crests.

Reference: docs/FactionExamples/06-beautiful-ones-jump-gate.png (+ #425 ship DNA)
"""
import math
import gate_kit as gk

PEARL      = '#E8E3DC'
NACRE      = '#CFC8DA'
INDIGO     = '#484073'
VIOLET_DK  = '#2F2852'
CORAL      = '#D8829E'
MINT_GL    = '#82F5CF'
VIOLET_GL  = '#B88CFF'
TURQ_GL    = '#78E8FF'
GOLD_GL    = '#FFE4A3'


def _wing_ribbon(parts, name, side, y_off, z_off, span_x, sweep_y, arch_z,
                 root_w, tip_w, root_t, mat, col, detail=3):
    """Sweeping sculpted organic manta/petal wing extending smoothly from the bore collar."""
    n_st = 9 if detail >= 2 else 6
    stations = []
    for i in range(n_st):
        t = i / float(n_st - 1)
        x = side * (31.0 + span_x * (t ** 0.88))
        y = y_off + sweep_y * math.sin(t * math.pi * 0.72) + (t * t) * (sweep_y * 0.35)
        z = z_off + arch_z * math.sin(t * math.pi)
        # Broad belly near root/mid, graceful tapering tip
        env = math.sin(max(0.05, min(0.95, t)) * math.pi)
        w = max(0.35, root_w * (1.0 - t * 0.85) + tip_w * env)
        tk = max(0.28, root_t * (1.0 - t * 0.78))
        stations.append(((x, y, z), (0.0, w, 0.0), (0.0, 0.0, tk)))
    gk.organic_ribbon(parts, name, stations, mat, color=col,
                      cross_segs=10 if detail >= 2 else 6)


def _petal_arch(parts, name, r_start, th0, th1, r_lift, z_bow, w_mid, t_mid,
                mat, col, detail=3):
    """Sculpted curved organic bone-petal arch sweeping around the bore perimeter."""
    n_st = 11 if detail >= 2 else 7
    stations = []
    for i in range(n_st):
        t = i / float(n_st - 1)
        th = th0 + (th1 - th0) * t
        env = math.sin(t * math.pi)
        r = r_start + r_lift * env
        z = z_bow * env
        c, s = math.cos(th), math.sin(th)
        rad_w = max(0.35, w_mid * (0.28 + 0.72 * env))
        tk = max(0.30, t_mid * (0.30 + 0.70 * env))
        stations.append(((r * c, r * s, z), (c * rad_w, s * rad_w, 0.0), (0.0, 0.0, tk)))
    gk.organic_ribbon(parts, name, stations, mat, color=col,
                      cross_segs=10 if detail >= 2 else 6)


def build(buckets, mats, detail=3):
    hull = buckets['hull']
    glow = buckets['emissive']
    glaze = buckets['glaze']
    field = buckets['field']
    sh_hull = buckets['shutter_hull']
    sh_glow = buckets['shutter_emissive']
    hmat, gmat, zmat, fmat = mats['hull'], mats['emissive'], mats['glaze'], mats['field']

    segs = 48 if detail >= 3 else (32 if detail >= 2 else 20)

    # =========================================================================
    # 1. BURIED ORGANIC-WRAPPED CALCAREOUS BORE COLLAR (smooth sculpted ring!)
    # =========================================================================
    # Smooth pearl-ivory primary organic ring torus cradling the bore (r >= 28.0)
    gk.energy_torus(hull, 'pearl-collar-main', 32.8, 4.4, hmat, color=PEARL, role='hull',
                    major_segs=segs, minor_segs=14 if detail >= 2 else 8)
    # Recessed deep indigo inner muscle/membrane lip
    gk.energy_torus(hull, 'indigo-lip-f', 30.2, 2.0, hmat, color=INDIGO, role='hull',
                    loc=(0, 0, 3.4), major_segs=segs, minor_segs=10 if detail >= 2 else 6)
    gk.energy_torus(hull, 'indigo-lip-b', 30.2, 2.0, hmat, color=INDIGO, role='hull',
                    loc=(0, 0, -3.4), major_segs=segs, minor_segs=10 if detail >= 2 else 6)
    # Outer nacreous sculpted sheath ring
    gk.energy_torus(hull, 'nacre-sheath', 36.2, 2.8, hmat, color=NACRE, role='hull',
                    major_segs=segs, minor_segs=12 if detail >= 2 else 6)

    # =========================================================================
    # 2. SWEEPING HORIZONTAL MANTA / PETAL WINGS (signature Beautiful Ones spread!)
    # =========================================================================
    for side in (-1, 1):
        tag = 'port' if side < 0 else 'stbd'
        # Primary broad pearl manta wing sweeping dramatically to |x| = 55!
        _wing_ribbon(hull, f'manta-main-{tag}', side, -2.0, 0.0,
                     24.0, -5.0, 2.5, 9.5, 4.2, 3.4, hmat, PEARL, detail=detail)
        # Upper sweeping iridescent indigo dorsal wing crest
        _wing_ribbon(hull, f'manta-upper-{tag}', side, 9.5, 2.0,
                     21.0, 12.0, -2.0, 6.2, 2.8, 2.4, hmat, INDIGO, detail=detail)
        # Lower cradling ventral wing rib
        _wing_ribbon(hull, f'manta-lower-{tag}', side, -13.0, -1.5,
                     19.0, -9.5, 2.2, 5.4, 2.4, 2.2, hmat, NACRE, detail=detail)
        # Translucent coral/bioluminescent fin membrane nestled between main & upper wing
        _wing_ribbon(glaze, f'fin-membrane-{tag}', side, 5.0, 0.5,
                     17.0, 6.5, 1.0, 3.6, 1.8, 1.0, zmat, CORAL, detail=detail)
        # Bioluminescent mint vein running along the main manta wing spine
        _wing_ribbon(glow, f'vein-glow-{tag}', side, -1.0, 3.2,
                     20.0, -3.8, 1.8, 0.85, 0.35, 0.55, gmat, MINT_GL, detail=detail)
        _wing_ribbon(glow, f'vein-glow-b-{tag}', side, -1.0, -3.2,
                     20.0, -3.8, -1.8, 0.85, 0.35, 0.55, gmat, TURQ_GL, detail=detail)

    # =========================================================================
    # 3. SCULPTED DORSAL & VENTRAL PETAL ARCHES + CORAL ANEMONE CRESTS
    # =========================================================================
    # Sweeping crown petals arcing overhead (reaching y ~ 50)
    _petal_arch(hull, 'crown-petal-c', 36.0, math.pi * 0.22, math.pi * 0.78,
                12.5, 3.2, 4.2, 2.6, hmat, PEARL, detail=detail)
    _petal_arch(hull, 'crown-petal-in', 34.0, math.pi * 0.28, math.pi * 0.72,
                8.0, -3.5, 3.0, 2.0, hmat, INDIGO, detail=detail)
    # Ventral cradle keel petals underneath the bore
    _petal_arch(hull, 'keel-petal-c', 36.0, -math.pi * 0.78, -math.pi * 0.22,
                10.5, 2.8, 4.0, 2.5, hmat, NACRE, detail=detail)
    _petal_arch(hull, 'keel-petal-in', 34.0, -math.pi * 0.70, -math.pi * 0.30,
                7.2, -3.2, 2.8, 1.9, hmat, VIOLET_DK, detail=detail)

    # Delicate radiating upper dorsal petal plumes (organic crown flares in plate!)
    for idx, ang_deg in enumerate((52, 74, 90, 106, 128)):
        th = math.radians(ang_deg)
        c, s = math.cos(th), math.sin(th)
        plume_len = 14.5 if ang_deg == 90 else (12.0 if abs(ang_deg - 90) < 25 else 9.5)
        st = []
        for k in range(5):
            t = k / 4.0
            r = 35.5 + plume_len * t
            z = math.sin(t * math.pi) * (2.6 if idx % 2 == 0 else -2.2)
            w = (1.9 - t * 1.45) * (1.2 if ang_deg == 90 else 0.9)
            st.append(((r * c, r * s, z), (-s * w, c * w, 0.0), (0.0, 0.0, max(0.3, w * 0.65))))
        gk.organic_ribbon(hull, f'dorsal-plume-{idx}', st, hmat,
                          color=PEARL if idx % 2 == 0 else CORAL, cross_segs=8 if detail >= 2 else 5)

    # Bioluminescent coral/pearl nodules nestled in the organic hollows
    if detail >= 2:
        for i in range(12):
            th = (2.0 * math.pi) * (i / 12.0) + 0.14
            r = 36.8 + (2.5 if i % 2 == 0 else 0.5)
            z = 3.2 if i % 2 == 0 else -3.2
            col = MINT_GL if i % 3 == 0 else (VIOLET_GL if i % 3 == 1 else GOLD_GL)
            gk.sphere(glow, f'bio-nodule-{i}', (r * math.cos(th), r * math.sin(th), z),
                      1.15 if i % 2 == 0 else 0.85, gmat, color=col, role='emissive',
                      u_segs=10, v_rings=6)

    # =========================================================================
    # 4. ROTATING ORGANIC CILIA SHUTTER & BIOLUMINESCENT VIOLET-TURQUOISE BORE
    # =========================================================================
    # Rotating sculpted indigo-and-mint organic inner tendrils (shutter group!)
    n_cilia = 12 if detail >= 2 else 6
    gk.energy_torus(sh_hull, 'bio-shutter-ring', 29.0, 1.0, hmat, color=VIOLET_DK, role='hull',
                    loc=(0, 0, -1.0), major_segs=segs, minor_segs=6)
    for i in range(n_cilia):
        th = (2.0 * math.pi) * (i / float(n_cilia))
        c, s = math.cos(th), math.sin(th)
        gk.sphere(sh_glow, f'bio-cilia-gl-{i}', (28.5 * c, 28.5 * s, 0.4),
                  0.95, gmat, color=MINT_GL if i % 2 == 0 else TURQ_GL, role='emissive',
                  u_segs=8, v_rings=5, scale=(1.4, 0.8, 0.8))

    # Luminous violet-blue & turquoise-gold concentric organic field rings inside bore
    gk.energy_torus(field, 'bio-field-outer', 28.2, 0.95, fmat, color=VIOLET_GL,
                    loc=(0, 0, 1.8), major_segs=segs, minor_segs=8)
    gk.energy_torus(field, 'bio-field-inner', 27.2, 0.75, fmat, color=TURQ_GL,
                    loc=(0, 0, -2.0), major_segs=segs, minor_segs=8)

    return {'beacon_pos': (0.0, 51.5, 0.0)}
