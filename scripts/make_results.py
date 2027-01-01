"""Runs the study on the three samples and saves the numbers of docs/REPORT.md.

cd backend && python ../scripts/make_results.py
"""

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))

import pandas as pd
from trueodds.engine.data import tidy
from trueodds.engine.study import run

SETUPS = {
    "refunds": {"target": "money_back", "yes": "Yes", "time": "received"},
    "deposits": {"target": "subscribed", "yes": "yes"},
    "scores": {"target": "repaid_late", "yes": "Yes", "time": "day", "score": "score"},
}

if __name__ == "__main__":
    out = {}
    for name, setup in SETUPS.items():
        d = tidy(pd.read_parquet(ROOT / "backend" / "samples" / f"{name}.parquet"))
        out[name] = run(d, {"leave": [], "time": None, "score": None, **setup})[0]
        pick = next(r for r in out[name]["rows"] if r["id"] == out[name]["pick"])
        print(f"{name}: {pick['id']}, calibration error {pick['ece'] * 100:.1f} points, Brier score {pick['brier']:.4f}")
    (ROOT / "docs" / "results.json").write_text(json.dumps(out, separators=(",", ":")), encoding="utf-8")
