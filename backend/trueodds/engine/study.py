"""One complete study: train models or take finished scores, repair them in four ways, and report on untouched cases."""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass

import numpy as np
import pandas as pd

from .calibrate import METHODS, fit
from .data import DataError, Encoder, split
from .measure import curve, holm, honest, measure, paired, paired_ece, promise

MODELS = {"logistic": "Logistic regression", "bayes": "Naive Bayes", "forest": "Random forest", "boost": "Boosted trees", "own": "Your model"}
TRAINED = ("logistic", "bayes", "forest", "boost")
FOLDS = 5


@dataclass
class Kept:
    """What is needed to score new cases."""

    encoder: Encoder | None
    model: object
    score: str | None
    scale: float
    repair: dict  # every method, fitted

    def raw(self, X: pd.DataFrame) -> np.ndarray:
        if self.score is not None:
            if self.score not in X:
                raise DataError(f"The column “{self.score}” with the score is missing.")
            v = pd.to_numeric(X[self.score], errors="coerce").to_numpy(float) / self.scale
            if np.isnan(v).any() or v.min() < 0 or v.max() > 1:
                raise DataError(f"“{self.score}” must hold numbers from 0 to {self.scale:g} in every row.")
            return v
        return self.model.predict_proba(self.encoder.transform(X))[:, 1].astype(float)


def train(name: str, X: np.ndarray, y: np.ndarray):
    """Four models. The boosted trees run without early stopping, so they exaggerate. Their chances fail in different ways, and that is the point."""
    from sklearn.ensemble import HistGradientBoostingClassifier, RandomForestClassifier
    from sklearn.linear_model import LogisticRegression
    from sklearn.naive_bayes import GaussianNB

    if name == "logistic":
        return LogisticRegression(max_iter=500, tol=1e-3).fit(X, y)
    if name == "bayes":
        return GaussianNB(var_smoothing=1e-3).fit(X, y)
    if name == "forest":
        return RandomForestClassifier(n_estimators=150, min_samples_leaf=2, max_features="sqrt", n_jobs=2, random_state=0).fit(X, y)
    return HistGradientBoostingClassifier(max_iter=300, learning_rate=0.15, max_leaf_nodes=31, early_stopping=False, random_state=0).fit(X, y)


def cross(method: str, p: np.ndarray, y: np.ndarray) -> float:
    """Brier score of a method inside the calibration cases, on folds it did not learn from."""
    fold = np.random.default_rng(0).permutation(len(y)) % FOLDS
    out = np.empty(len(y))
    for k in range(FOLDS):
        out[fold == k] = fit(method, p[fold != k], y[fold != k])(p[fold == k])
    return float(((out - y) ** 2).mean())


def need(p: np.ndarray, y: np.ndarray, pt: np.ndarray, yt: np.ndarray, tell: Callable[[float], None], repeats: int = 30) -> dict:
    """How many calibration cases does each method need? Small random parts, repaired, measured on the test cases."""
    sizes = [n for n in (30, 60, 125, 250, 500, 1000, 2000, 4000, 8000) if n <= 0.8 * len(y)]
    rng = np.random.default_rng(0)
    out = {m: [] for m in METHODS if m != "raw"}
    for i, n in enumerate(sizes):
        got = {m: [] for m in out}
        for _ in range(repeats if n <= 1000 else 12):
            at = rng.choice(len(y), n, replace=False)
            if 0 < y[at].sum() < n:
                for m in out:
                    got[m].append(float(((fit(m, p[at], y[at])(pt) - yt) ** 2).mean()))
        for m in out:
            v = np.array(got[m])
            out[m].append({"mid": float(v.mean()), "low": float(np.quantile(v, 0.1)), "high": float(np.quantile(v, 0.9))})
        tell((i + 1) / len(sizes))
    return {"sizes": sizes, "raw": float(((pt - yt) ** 2).mean()), "methods": out}


def by_group(X: pd.DataFrame, y: np.ndarray, before: np.ndarray, after: np.ndarray, most: int = 60) -> list[dict]:
    """Chances can be right on average and wrong for a part of the cases."""
    rows = []
    for c in X.columns:
        s = X[c]
        if pd.api.types.is_numeric_dtype(s):
            if s.nunique() < 5:
                key = s.map(lambda v: None if pd.isna(v) else f"{v:g}")
            else:
                cut = np.unique(np.nanquantile(s, [0, 0.25, 0.5, 0.75, 1]))
                if len(cut) < 3:
                    continue
                key = pd.cut(s, cut, include_lowest=True).map(lambda i: f"{i.left:.4g} to {i.right:.4g}" if pd.notna(i) else None, na_action="ignore")
        else:
            key = s
        count = key.value_counts()
        for v in count[count >= max(150, 0.01 * len(s))].index[:12]:
            at = (key == v).to_numpy()
            if at.sum() < 0.97 * len(s):
                rows.append({"column": c, "value": str(v), "n": int(at.sum()), "before": promise(before[at], y[at]), "after": promise(after[at], y[at])})
    if not rows:
        return []
    for k in ("before", "after"):
        for r, p in zip(rows, holm(np.array([r[k]["p"] for r in rows])), strict=True):
            r[k]["p_holm"] = float(p)
            r[k]["off"] = bool(p < 0.01 and abs(r[k]["said"] - r[k]["real"]) > 0.01)
    rows.sort(key=lambda r: -abs(r["after"]["z"]))
    return rows[:most]


def run(d: pd.DataFrame, s: dict, tell: Callable[[int, str], None] = lambda p, t: None) -> tuple[dict, Kept, object]:
    tell(2, "Splitting the cases")
    score = s.get("score")
    tb = split(d, s["target"], s["yes"], s.get("time"), s.get("leave", []), score)
    tr, ca, te = (tb.part == k for k in range(3))
    y, yc, yt = tb.y, tb.y[ca], tb.y[te]
    notes = list(tb.notes)
    enc, raw, models = None, {}, {}
    scale = 1.0
    if score:
        from .data import score_scale

        scale = score_scale(d[score])
        raw["own"] = d[score].to_numpy(float)[np.searchsorted(d.index, tb.order)] / scale
    else:
        enc = Encoder().fit(tb.X[tr])
        notes += [f"“{c}” is not used: {why}." for c, why in enc.dropped]
        Z = enc.transform(tb.X)
        for i, m in enumerate(TRAINED):
            tell(5 + 13 * i, f"Training: {MODELS[m]}")
            models[m] = train(m, Z[tr], y[tr])
            raw[m] = np.full(len(y), np.nan)
            raw[m][~tr] = models[m].predict_proba(Z[~tr])[:, 1]
    rows, done, fixed = [], 0, {}
    for m, p in raw.items():
        tell(58 + round(14 * done / len(raw)), f"Repairing: {MODELS[m]}")
        pc, pt = p[ca], p[te]
        fixed[m] = {k: fit(k, pc, yc) for k in METHODS}
        for k in METHODS:
            q = fixed[m][k](pt)
            grid = np.concatenate([[0.0], np.linspace(0.01, 0.99, 99), [1.0]])
            rows.append({
                "id": f"{m}-{k}", "model": m, "method": k, **measure(q, yt), "honest": honest(q, yt), "curve": curve(q, yt), "cross": cross(k, pc, yc),
                "against": paired(yt, pt, q), "against_ece": paired_ece(yt, pt, q), "words": fixed[m][k].words(), "map": fixed[m][k](grid).round(6).tolist(), "hist": np.histogram(q, np.linspace(0, 1, 41))[0].tolist(),
            })  # fmt: skip
        done += 1
    # the choice is made inside the calibration cases; the test cases only report
    best = min(rows, key=lambda r: r["cross"])
    simple = {"raw": 0, "temperature": 1, "platt": 2, "beta": 3, "isotonic": 4}
    tied = [r for r in rows if r["model"] == best["model"] and r["cross"] <= best["cross"] * 1.001]
    pick = min(tied, key=lambda r: simple[r["method"]])
    m = pick["model"]
    tell(74, "Measuring how many cases a repair needs")
    curve_ = need(raw[m][ca], yc, raw[m][te], yt, lambda x: tell(74 + round(18 * x), "Measuring how many cases a repair needs"))
    tell(94, "Looking for groups with wrong chances")
    parts = [{"name": n, "rows": int(a.sum()), "yes": int(y[a].sum())} for n, a in (("Train", tr), ("Calibrate", ca), ("Test", te)) if a.any()]
    if tb.by_time and s.get("time"):
        t = d.loc[tb.order, s["time"]]
        for q, a in zip(parts, [x for x in (tr, ca, te) if x.any()], strict=True):
            q["from"], q["to"] = (str(t[a].iloc[i])[:10] for i in (0, -1))
    result = {
        "target": s["target"], "yes": s["yes"], "time": s.get("time") if tb.by_time else None, "by_time": tb.by_time, "score": score, "base": float(y.mean()), "test_base": float(yt.mean()), "cal_base": float(yc.mean()),
        "parts": parts, "rows": rows, "pick": pick["id"], "need": curve_, "groups": by_group(tb.X[te].reset_index(drop=True), yt, raw[m][te], fixed[m][pick["method"]](raw[m][te])),
        "inputs": len(enc.columns) if enc else 1, "notes": notes,
    }  # fmt: skip
    tell(98, "Saving")
    return result, Kept(enc, models.get(m), score, scale, fixed[m]), tb
