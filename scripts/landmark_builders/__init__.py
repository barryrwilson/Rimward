"""Per-hero Blender 5.2 landmark builders registry.

Wave 3 issues (#439 & #440) register all 12 authored hero builders here,
mapping each canonical landmark ID to a module exposing
`build(buckets, mats, detail) -> meta`.
"""
from . import (
    fh_shepherd,
    vd_hulk_row,
    rm_tithe_stone,
    hr_quiet_beacon,
    hr_first_wreck,
    th_lanes_end,
    th_first_garden,
    th_veil,
    vg_choir_stones,
    vg_unfinished,
    convergence,
    deepening,
)

HERO_LANDMARK_IDS = (
    'fh_shepherd',
    'vd_hulk_row',
    'rm_tithe_stone',
    'hr_quiet_beacon',
    'hr_first_wreck',
    'th_lanes_end',
    'th_first_garden',
    'th_veil',
    'vg_choir_stones',
    'vg_unfinished',
    'convergence',
    'deepening',
)

LANDMARK_BUILDERS = {
    'fh_shepherd': fh_shepherd,
    'vd_hulk_row': vd_hulk_row,
    'rm_tithe_stone': rm_tithe_stone,
    'hr_quiet_beacon': hr_quiet_beacon,
    'hr_first_wreck': hr_first_wreck,
    'th_lanes_end': th_lanes_end,
    'th_first_garden': th_first_garden,
    'th_veil': th_veil,
    'vg_choir_stones': vg_choir_stones,
    'vg_unfinished': vg_unfinished,
    'convergence': convergence,
    'deepening': deepening,
}


def register_builder(hero_id, builder):
    """Register a hero landmark builder module or callable."""
    LANDMARK_BUILDERS[str(hero_id)] = builder
    return builder


def list_builders():
    """Return sorted list of currently registered hero landmark builder IDs."""
    return sorted(LANDMARK_BUILDERS.keys())
