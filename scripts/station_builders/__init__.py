"""Per-faction Blender 5.2 station builders — all 12 RIMWARD factions."""
from . import veridian
from . import freehold
from . import ferrous
from . import redledger
from . import gilded
from . import assembly
from . import congregation
from . import lamplighter
from . import beautiful
from . import unknowables
from . import independent
from . import hollow

PILOT_FACTIONS = (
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

STATION_BUILDERS = {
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
