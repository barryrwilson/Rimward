#!/usr/bin/env python3
"""Build procedural seamless PNG texture sets for Rimward faction megastructures.

Usage:
    python scripts/build-station-textures.py                       # all 12 factions
    python scripts/build-station-textures.py veridian ferrous      # subset
    python scripts/build-station-textures.py --workers 6           # parallel build
"""

from __future__ import annotations

import argparse
import os
import sys
import time
from concurrent.futures import ProcessPoolExecutor, as_completed
from pathlib import Path
from typing import Dict, List, Tuple

ROOT = Path(__file__).resolve().parent.parent
SCRIPTS_DIR = ROOT / "scripts"
if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

from station_textures import FACTIONS, get_generator  # noqa: E402

OUT_ROOT = ROOT / "assets-source" / "stations" / "materials"


def _build_one(faction: str) -> Tuple[str, float, Dict[str, Dict[str, float]]]:
    t0 = time.perf_counter()
    gen = get_generator(faction)
    out_dir = OUT_ROOT / faction
    stats = gen(out_dir)
    elapsed = time.perf_counter() - t0
    return faction, elapsed, stats


def _format_summary(faction: str, elapsed: float, stats: Dict[str, Dict[str, float]]) -> str:
    alb = stats["hull_albedo"]
    orm = stats["hull_orm"]
    emi = stats["emissive"]
    glz = stats["glaze"]
    nrm = stats["hull_normal"]
    dnr = stats["detail_normal"]
    return (
        f"  {faction:13s} ({elapsed:4.2f}s) | "
        f"alb={alb['mean_luma']:.2f}[{alb['min']:.2f}..{alb['max']:.2f}] "
        f"orm=({orm['mean_r']:.2f},{orm['mean_g']:.2f},{orm['mean_b']:.2f}) "
        f"nrmZ={nrm['mean_b']:.2f}/{dnr['mean_b']:.2f} "
        f"emi={emi['mean_luma']:.2f} glz={glz['mean_luma']:.2f}"
    )


def main(argv: List[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Generate seamless Rimward station texture PNGs.")
    parser.add_argument(
        "factions",
        nargs="*",
        help=f"Optional subset of factions (default: all 12: {', '.join(FACTIONS)})",
    )
    parser.add_argument(
        "--workers",
        type=int,
        default=min(6, os.cpu_count() or 1),
        help="Parallel worker processes (1 = sequential; default: min(6, cpu_count))",
    )
    args = parser.parse_args(argv)

    targets = list(args.factions) if args.factions else list(FACTIONS)
    unknown = [f for f in targets if f not in FACTIONS]
    if unknown:
        print(f"Unknown faction(s): {', '.join(unknown)}", file=sys.stderr)
        print(f"Valid factions: {', '.join(FACTIONS)}", file=sys.stderr)
        return 1

    t_all = time.perf_counter()
    workers = max(1, min(int(args.workers), len(targets)))
    results: Dict[str, Tuple[float, Dict[str, Dict[str, float]]]] = {}

    if workers == 1 or len(targets) == 1:
        for faction in targets:
            f, dt, st = _build_one(faction)
            results[f] = (dt, st)
            print(_format_summary(f, dt, st), flush=True)
    else:
        with ProcessPoolExecutor(max_workers=workers) as pool:
            futs = {pool.submit(_build_one, f): f for f in targets}
            for fut in as_completed(futs):
                f, dt, st = fut.result()
                results[f] = (dt, st)
                print(_format_summary(f, dt, st), flush=True)

    total_dt = time.perf_counter() - t_all
    total_maps = len(results) * 6
    print(f"Built {total_maps} station PNG maps across {len(results)} faction(s) in {total_dt:.2f}s -> {OUT_ROOT.relative_to(ROOT)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
