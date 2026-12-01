"""Registry of Blender 5.2 faction jump gate builders (all 12 factions)."""

from . import (
    veridian,
    freehold,
    ferrous,
    redledger,
    gilded,
    assembly,
    congregation,
    lamplighter,
    beautiful,
    unknowables,
    independent,
    hollow,
)

ALL_FACTIONS = (
    'veridian',
    'freehold',
    'ferrous',
    'redledger',
    'gilded',
    'assembly',
    'congregation',
    'lamplighter',
    'beautiful',
    'unknowables',
    'independent',
    'hollow',
)

GATE_BUILDERS = {
    'veridian': veridian,
    'freehold': freehold,
    'ferrous': ferrous,
    'redledger': redledger,
    'gilded': gilded,
    'assembly': assembly,
    'congregation': congregation,
    'lamplighter': lamplighter,
    'beautiful': beautiful,
    'unknowables': unknowables,
    'independent': independent,
    'hollow': hollow,
}
