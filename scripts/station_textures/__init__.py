"""Rimward procedural station texture synthesis package.

Exports `FACTIONS`, `MAP_SPECS`, `get_generator(faction)`, and
`list_available_factions()` with lazy module loading so individual factions can
be built independently.
"""

from __future__ import annotations

import importlib
from pathlib import Path
from typing import Callable, Dict, List

from .core import FACTIONS, MAP_SPECS

_PKG_DIR = Path(__file__).resolve().parent


def list_available_factions() -> List[str]:
    """Return faction names whose generator module currently exists."""
    return [f for f in FACTIONS if (_PKG_DIR / f"{f}.py").is_file()]


def get_generator(faction: str) -> Callable[[Path], Dict[str, Dict[str, float]]]:
    """Import and return `generate(out_dir)` for a faction."""
    if faction not in FACTIONS:
        raise ValueError(f"Unknown station faction '{faction}'. Valid: {', '.join(FACTIONS)}")
    mod = importlib.import_module(f".{faction}", __name__)
    gen = getattr(mod, "generate", None)
    if not callable(gen):
        raise AttributeError(f"Module station_textures.{faction} must export callable generate(out_dir)")
    return gen


__all__ = ["FACTIONS", "MAP_SPECS", "get_generator", "list_available_factions"]
