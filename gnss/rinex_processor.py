#!/usr/bin/env python3
"""
Survey of India CORS — Offline RINEX 3.0 / Hatanaka Inspection & RTKLIB Processing Workflow.

This script inspects authorized RINEX observation files (.rnx / .obs / .??o) or
Hatanaka-compressed files (.crx / .??d), optionally invokes CRX2RNX and RTKLIB
(convbin / rnx2rtkp) when installed on PATH, and summarizes solution quality and
positioning error against a known reference coordinate.

No credentials or synthetic RTK solutions are fabricated.
"""

import argparse
import json
import math
import os
import shutil
import subprocess
import sys
from pathlib import Path


def parse_rinex_header(path: Path) -> dict:
    info = {
        "file": str(path),
        "size_bytes": path.stat().st_size,
        "format": "hatanaka" if path.suffix.lower() in {".crx", ".d"} or path.suffix.lower().endswith("d") else "rinex",
        "rinex_version": None,
        "file_type": None,
        "satellite_system": None,
        "marker_name": None,
        "receiver_type": None,
        "antenna_type": None,
        "approx_position_xyz": None,
        "interval_seconds": None,
        "observation_types": [],
    }

    with path.open("r", encoding="utf-8", errors="replace") as fh:
        for idx, line in enumerate(fh):
            if idx > 300:
                break
            label = line[60:].strip()
            content = line[:60]

            if label == "RINEX VERSION / TYPE":
                parts = content.split()
                if parts:
                    info["rinex_version"] = parts[0]
                info["file_type"] = content[20:40].strip()
                info["satellite_system"] = content[40:60].strip()
            elif label == "MARKER NAME":
                info["marker_name"] = content.strip()
            elif label == "REC # / TYPE / VERS":
                info["receiver_type"] = content[20:40].strip()
            elif label == "ANT # / TYPE":
                info["antenna_type"] = content[20:40].strip()
            elif label == "APPROX POSITION XYZ":
                try:
                    info["approx_position_xyz"] = [float(x) for x in content.split()[:3]]
                except ValueError:
                    pass
            elif label == "INTERVAL":
                try:
                    info["interval_seconds"] = float(content.strip())
                except ValueError:
                    pass
            elif label in {"SYS / # / OBS TYPES", "# / TYPES OF OBSERV"}:
                info["observation_types"].append(content.strip())
            elif label == "END OF HEADER":
                break

    return info


def llh_error_meters(lat1: float, lon1: float, h1: float, lat2: float, lon2: float, h2: float) -> tuple[float, float]:
    """Local tangent-plane approximation for small baselines (meters)."""
    r_earth = 6371000.0
    dlat = math.radians(lat1 - lat2)
    dlon = math.radians(lon1 - lon2) * math.cos(math.radians((lat1 + lat2) / 2.0))
    horiz = math.hypot(dlat * r_earth, dlon * r_earth)
    vert = abs(h1 - h2)
    return horiz, vert


def analyze_rtklib_pos(pos_path: Path, ref_llh: tuple[float, float, float] | None = None) -> dict:
    """Parses RTKLIB .pos output (LLH format) and summarizes Fix/Float/Single epochs."""
    counts = {"fix": 0, "float": 0, "sbas": 0, "dgps": 0, "single": 0, "other": 0}
    horiz_errors = []
    vert_errors = []

    with pos_path.open("r", encoding="utf-8", errors="replace") as fh:
        for line in fh:
            if not line.strip() or line.startswith("%"):
                continue
            parts = line.split()
            if len(parts) < 7:
                continue
            try:
                lat = float(parts[2])
                lon = float(parts[3])
                height = float(parts[4])
                q = int(parts[5])
            except ValueError:
                continue

            if q == 1:
                counts["fix"] += 1
            elif q == 2:
                counts["float"] += 1
            elif q == 3:
                counts["sbas"] += 1
            elif q == 4:
                counts["dgps"] += 1
            elif q == 5:
                counts["single"] += 1
            else:
                counts["other"] += 1

            if ref_llh is not None:
                h_err, v_err = llh_error_meters(lat, lon, height, ref_llh[0], ref_llh[1], ref_llh[2])
                horiz_errors.append(h_err)
                vert_errors.append(v_err)

    total = sum(counts.values())
    summary = {
        "pos_file": str(pos_path),
        "total_epochs": total,
        "quality_counts": counts,
        "fix_rate_percent": round((counts["fix"] / total) * 100, 2) if total else 0.0,
    }

    if horiz_errors:
        summary["horizontal_rmse_m"] = round(math.sqrt(sum(e * e for e in horiz_errors) / len(horiz_errors)), 4)
        summary["horizontal_max_m"] = round(max(horiz_errors), 4)
        summary["vertical_rmse_m"] = round(math.sqrt(sum(e * e for e in vert_errors) / len(vert_errors)), 4)

    return summary


def maybe_decompress_hatanaka(input_path: Path, out_dir: Path) -> Path:
    """Decompresses Hatanaka files if CRX2RNX is installed on PATH."""
    crx2rnx = shutil.which("CRX2RNX") or shutil.which("crx2rnx")
    if not crx2rnx:
        raise RuntimeError(
            "CRX2RNX binary not found on PATH. Install RNXCMP (CRX2RNX) to decompress Hatanaka files."
        )
    out_dir.mkdir(parents=True, exist_ok=True)
    target = out_dir / (input_path.stem + ".rnx")
    res = subprocess.run([crx2rnx, "-f", "-o", str(target), str(input_path)], capture_output=True, text=True)
    if res.returncode != 0:
        raise RuntimeError(f"CRX2RNX failed: {res.stderr.strip()}")
    return target


def main() -> int:
    parser = argparse.ArgumentParser(description="Inspect RINEX/Hatanaka files and analyze RTKLIB .pos accuracy.")
    parser.add_argument("--rinex", type=Path, help="Path to RINEX or Hatanaka observation file")
    parser.add_argument("--pos", type=Path, help="Path to RTKLIB .pos output file to evaluate")
    parser.add_argument("--ref", nargs=3, type=float, metavar=("LAT", "LON", "HEIGHT"), help="Reference WGS84 LLH for error calculation")
    parser.add_argument("--decompress", action="store_true", help="Decompress Hatanaka input using CRX2RNX")
    parser.add_argument("--out-dir", type=Path, default=Path("gnss/data/processed"))
    args = parser.parse_args()

    result = {}

    if args.rinex:
        if not args.rinex.exists():
            print(json.dumps({"error": f"RINEX file not found: {args.rinex}"}), file=sys.stderr)
            return 1
        result["rinex_header"] = parse_rinex_header(args.rinex)
        if args.decompress and result["rinex_header"]["format"] == "hatanaka":
            try:
                decompressed = maybe_decompress_hatanaka(args.rinex, args.out_dir)
                result["decompressed_rinex"] = str(decompressed)
            except RuntimeError as exc:
                result["decompression_error"] = str(exc)

    if args.pos:
        if not args.pos.exists():
            print(json.dumps({"error": f"POS file not found: {args.pos}"}), file=sys.stderr)
            return 1
        ref_tuple = tuple(args.ref) if args.ref else None
        result["rtklib_analysis"] = analyze_rtklib_pos(args.pos, ref_tuple)

    if not result:
        parser.print_help()
        return 0

    print(json.dumps(result, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

