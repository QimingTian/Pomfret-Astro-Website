from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

from pan_frame_eval.grader import RollingGrader
from pan_frame_eval.session_grader import grade_session_folder


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Grade light FITS in a folder (fixture copy only).")
    parser.add_argument("folder", type=Path, help="Directory of .fit/.fits files")
    parser.add_argument("--limit", type=int, default=0, help="Max files to process (0 = all)")
    parser.add_argument(
        "--session",
        action="store_true",
        help="End-of-night batch: compare each frame to whole-folder medians/MAD",
    )
    args = parser.parse_args(argv)

    if args.session:
        return _run_session(args.folder)

    folder = args.folder.expanduser().resolve()
    if not folder.is_dir():
        print(f"Not a directory: {folder}", file=sys.stderr)
        return 1

    files = sorted(
        p
        for p in folder.iterdir()
        if p.is_file() and p.suffix.lower() in {".fit", ".fits"} and not p.name.startswith("._")
    )
    if args.limit > 0:
        files = files[: args.limit]

    if not files:
        print(f"No FITS in {folder}", file=sys.stderr)
        return 1

    grader = RollingGrader()
    grader.set_planned_total(len(files))

    for path in files:
        grade = grader.grade_path(path)
        row = {
            "file": path.name,
            "accepted": grade.accepted,
            "reasons": grade.reasons,
            "star_count": grade.metrics.star_count,
            "median_hfr": round(grade.metrics.median_hfr, 3),
            "eccentricity": round(grade.metrics.median_eccentricity, 3),
            "valid": grader.valid,
            "acquired": grader.acquired,
        }
        print(json.dumps(row))

    print(
        f"# summary valid={grader.valid}/{grader.acquired}",
        file=sys.stderr,
    )
    return 0


def _run_session(folder: Path) -> int:
    folder = folder.expanduser().resolve()
    if not folder.is_dir():
        print(f"Not a directory: {folder}", file=sys.stderr)
        return 1
    verdicts = grade_session_folder(folder)
    if not verdicts:
        print(f"No FITS in {folder}", file=sys.stderr)
        return 1
    rejected = [v for v in verdicts if v.rejected]
    suspect = [v for v in verdicts if v.suspect]
    valid = len(verdicts) - len(rejected)
    for v in verdicts:
        if not v.rejected and not v.suspect:
            continue
        row = {
            "file": v.path.name,
            "rejected": v.rejected,
            "suspect": v.suspect,
            "reasons": v.reasons,
            "median_hfr": round(v.metrics.median_hfr, 3),
            "star_count": v.metrics.star_count,
            "background": round(v.metrics.background_median, 1),
            "eccentricity": round(v.metrics.median_eccentricity, 3),
        }
        print(json.dumps(row))
    print(
        f"# session summary total={len(verdicts)} valid={valid} rejected={len(rejected)} suspect={len(suspect)}",
        file=sys.stderr,
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())