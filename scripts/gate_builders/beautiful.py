"""The Beautiful Ones Jump Gate — xenobiology pearl-ivory & iridescent indigo
living manta/petal sculpture cradling a bioluminescent turquoise-violet bore,
with graceful slender calcareous bone ribs, razor-swept wings, and coral plumes.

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
    """Graceful slender sculpted organic manta/petal wing sweeping from the collar."""
    n_st = 11 if detail >= 2 else 6
    stations = []
    for i in range(n_st):
        t = i / float(n_st - 1)
        x = side * (30.4 + span_x * (t ** 0.86))
        y = y_off + sweep_y * math.sin(t * math.pi * 0.74) + (t * t) * (sweep_y * 0.38)
        z = z_off + arch_z * math.sin(t * math.pi)
        env = math.sin(max(0.04, min(0.96, t)) * math.pi)
        w = max(0.18, root_w * (1.0 - t * 0.88) + tip_w * env)
        tk = max(0.14, root_t * (1.0 - t * 0.82))
        stations.append(((x, y, z), (0.0, w, 0.0), (0.0, 0.0, tk)))
    gk.organic_ribbon(parts, name, stations, mat, color=col,
                      cross_segs=10 if detail >= 2 else 6)


def _petal_arch(parts, name, r_start, th0, th1, r_lift, z_bow, w_mid, t_mid,
                mat, col, detail=3):
    """Slender curved organic bone-petal arch sweeping around the bore perimeter."""
    n_st = 13 if detail >= 2 else 7
    stations = []
    for i in range(n_st):
        t = i / float(n_st - 1)
        th = th0 + (th1 - th0) * t
        env = math.sin(t * math.pi)
        r = r_start + r_lift * env
        z = z_bow * env
        c, s = math.cos(th), math.sin(th)
        rad_w = max(0.18, w_mid * (0.22 + 0.78 * env))
        tk = max(0.15, t_mid * (0.24 + 0.76 * env))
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

    segs = 56 if detail >= 3 else (36 if detail >= 2 else 20)

    # =========================================================================
    # 1. SLENDER ORGANIC-SCULPTED CALCAREOUS BORE COLLAR (graceful bone rings!)
    # =========================================================================
    # Slender pearl-ivory primary organic ring torus cradling the bore (r >= 29.5)
    gk.energy_torus(hull, 'pearl-collar-main', 31.3, 1.65, hmat, color=PEARL, role='hull',
                    major_segs=segs, minor_segs=14 if detail >= 2 else 8)
    # Delicate recessed deep-indigo inner membrane lips
    gk.energy_torus(hull, 'indigo-lip-f', 30.1, 0.72, hmat, color=INDIGO, role='hull',
                    loc=(0, 0, 1.45), major_segs=segs, minor_segs=10 if detail >= 2 else 6)
    gk.energy_torus(hull, 'indigo-lip-b', 30.1, 0.72, hmat, color=INDIGO, role='hull',
                    loc=(0, 0, -1.45), major_segs=segs, minor_segs=10 if detail >= 2 else 6)
    # Thin outer nacreous sculpted rib sheath (creates crisp double-rib organic profile!)
    gk.energy_torus(hull, 'nacre-sheath', 33.8, 0.92, hmat, color=NACRE, role='hull',
                    major_segs=segs, minor_segs=12 if detail >= 2 else 6)
    # Fine sculpted organic bone-bridges connecting inner collar to outer sheath
    n_bridges = 16 if detail >= 2 else 8
    for i in range(n_bridges):
        th = (2.0 * math.pi) * (i / float(n_bridges))
        c, s = math.cos(th), math.sin(th)
        gk.strut(hull, f'bone-bridge-{i}',
                 (31.2 * c, 31.2 * s, 0.0), (33.9 * c, 33.9 * s, 0.0),
                 0.42, hmat, color=PEARL if i % 2 == 0 else INDIGO, sides=6)

    # =========================================================================
    # 2. SWEEPING KNIFE-EDGED HORIZONTAL MANTA / PETAL WINGS (wide 55u span!)
    # =========================================================================
    for side in (-1, 1):
        tag = 'port' if side < 0 else 'stbd'
        # Primary graceful pearl manta wing sweeping dramatically to |x| = 55.5!
        _wing_ribbon(hull, f'manta-main-{tag}', side, -1.5, 0.0,
                     25.0, -5.5, 1.8, 5.8, 2.4, 1.15, hmat, PEARL, detail=detail)
        # Upper sweeping iridescent indigo dorsal wing fin
        _wing_ribbon(hull, f'manta-upper-{tag}', side, 8.5, 1.1,
                     22.5, 12.5, -1.5, 3.6, 1.5, 0.82, hmat, INDIGO, detail=detail)
        # Lower cradling ventral nacre wing rib
        _wing_ribbon(hull, f'manta-lower-{tag}', side, -11.5, -0.9,
                     20.5, -9.5, 1.5, 3.2, 1.3, 0.78, hmat, NACRE, detail=detail)
        # Whisper-thin translucent coral fin membrane nestled between main & upper wing
        _wing_ribbon(glaze, f'fin-membrane-{tag}', side, 4.5, 0.3,
                     18.5, 6.8, 0.7, 2.6, 1.1, 0.32, zmat, CORAL, detail=detail)
        # Hairline bioluminescent mint & turquoise veins along the main wing spine
        _wing_ribbon(glow, f'vein-glow-{tag}', side, -1.0, 1.25,
                     22.0, -4.5, 1.4, 0.32, 0.14, 0.18, gmat, MINT_GL, detail=detail)
        _wing_ribbon(glow, f'vein-glow-b-{tag}', side, -1.0, -1.25,
                     22.0, -4.5, -1.4, 0.32, 0.14, 0.18, gmat, TURQ_GL, detail=detail)

    # =========================================================================
    # 3. GRACEFUL SLENDER DORSAL & VENTRAL PETAL ARCHES + CORAL PLUMES
    # =========================================================================
    # Sweeping slender crown bone-petals arcing overhead (reaching y ~ 48)
    _petal_arch(hull, 'crown-petal-c', 33.4, math.pi * 0.16, math.pi * 0.84,
                13.5, 1.8, 2.0, 0.95, hmat, PEARL, detail=detail)
    _petal_arch(hull, 'crown-petal-in', 32.4, math.pi * 0.24, math.pi * 0.76,
                8.5, -1.9, 1.4, 0.72, hmat, INDIGO, detail=detail)
    # Ventral cradle keel bone-petals underneath the bore
    _petal_arch(hull, 'keel-petal-c', 33.4, -math.pi * 0.84, -math.pi * 0.16,
                11.2, 1.6, 1.9, 0.90, hmat, NACRE, detail=detail)
    _petal_arch(hull, 'keel-petal-in', 32.4, -math.pi * 0.74, -math.pi * 0.26,
                7.5, -1.8, 1.3, 0.70, hmat, VIOLET_DK, detail=detail)

    # 7 delicate tapering upper dorsal orchid/coral plumes (graceful crown flare!)
    for idx, ang_deg in enumerate((44, 60, 76, 90, 104, 120, 136)):
        th = math.radians(ang_deg)
        c, s = math.cos(th), math.sin(th)
        dist_mid = abs(ang_deg - 90)
        plume_len = 16.5 if dist_mid == 0 else (14.0 if dist_mid < 20 else (11.5 if dist_mid < 35 else 9.0))
        st = []
        for k in range(6):
            t = k / 5.0
            r = 33.8 + plume_len * t
            z = math.sin(t * math.pi) * (1.8 if idx % 2 == 0 else -1.6)
            w = max(0.08, (1.05 - t * 0.92) * (1.15 if dist_mid == 0 else 0.85))
            st.append(((r * c, r * s, z), (-s * w, c * w, 0.0), (0.0, 0.0, max(0.08, w * 0.50))))
        gk.organic_ribbon(hull, f'dorsal-plume-{idx}', st, hmat,
                          color=PEARL if idx % 2 == 0 else CORAL, cross_segs=8 if detail >= 2 else 5)

    # Fine bioluminescent pearl/mint nodules nestled along the rib hollows
    if detail >= 2:
        for i in range(18):
            th = (2.0 * math.pi) * (i / 18.0) + 0.10
            r = 34.2 + (1.2 if i % 2 == 0 else 0.2)
            z = 1.4 if i % 2 == 0 else -1.4
            col = MINT_GL if i % 3 == 0 else (VIOLET_GL if i % 3 == 1 else GOLD_GL)
            gk.sphere(glow, f'bio-nodule-{i}', (r * math.cos(th), r * math.sin(th), z),
                      0.52 if i % 2 == 0 else 0.36, gmat, color=col, role='emissive',
                      u_segs=8, v_rings=5)

    # =========================================================================
    # 4. DELICATE ROTATING CILIA SHUTTER & HAIRLINE BIOLUMINESCENT BORE RIM
    # =========================================================================
    n_cilia = 16 if detail >= 2 else 8
    gk.energy_torus(sh_hull, 'bio-shutter-ring', 29.0, 0.36, hmat, color=VIOLET_DK, role='hull',
                    loc=(0, 0, -0.5), major_segs=segs, minor_segs=6)
    for i in range(n_cilia):
        th = (2.0 * math.pi) * (i / float(n_cilia))
        c, s = math.cos(th), math.sin(th)
        gk.sphere(sh_glow, f'bio-cilia-gl-{i}', (28.6 * c, 28.6 * s, 0.2),
                  0.42, gmat, color=MINT_GL if i % 2 == 0 else TURQ_GL, role='emissive',
                  u_segs=8, v_rings=5, scale=(1.6, 0.65, 0.65))

    # Hairline luminous violet-blue & turquoise concentric organic field filaments
    gk.energy_torus(field, 'bio-field-outer', 28.6, 0.28, fmat, color=VIOLET_GL,
                    loc=(0, 0, 0.9), major_segs=segs, minor_segs=8)
    gk.energy_torus(field, 'bio-field-inner', 27.9, 0.22, fmat, color=TURQ_GL,
                    loc=(0, 0, -1.1), major_segs=segs, minor_segs=8)

    return {'beacon_pos': (0.0, 51.5, 0.0)}
