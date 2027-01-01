"""How far chances are from reality, and how much of that is only luck."""

from __future__ import annotations

import numpy as np
from scipy import stats
from sklearn.metrics import roc_auc_score

from .calibrate import clip, logit, newton


def groups(p: np.ndarray, bins: int = 15) -> np.ndarray:
    """Group of every case, with about the same number of cases in each. Equal chances always stay together."""
    order = np.argsort(p, kind="stable")
    s = p[order]
    rank = np.searchsorted(s, p, "left") + (np.searchsorted(s, p, "right") - np.searchsorted(s, p, "left") - 1) / 2
    g = np.minimum((rank / len(p) * bins).astype(int), bins - 1)
    g = np.unique(g, return_inverse=True)[1]
    n = np.bincount(g)
    for k in range(len(n)):  # many equal chances can leave a tiny group behind: it joins a neighbour
        if 0 < n[k] < 0.3 * len(p) / bins and (n > 0).sum() > 1:
            other = np.flatnonzero((n > 0) & (np.arange(len(n)) != k))
            to = other[np.abs(other - k).argmin()]
            g[g == k] = to
            n[to] += n[k]
            n[k] = 0
    return np.unique(g, return_inverse=True)[1]


def ece(p: np.ndarray, y: np.ndarray, bins: int = 15) -> float:
    """Expected calibration error: the average distance between the promised and the real share, over groups of equal size."""
    g = groups(p, bins)
    return float(np.abs(np.bincount(g, p - y)).sum() / len(p))


def wilson(k: float, n: float) -> tuple[float, float]:
    z = 1.959964
    p, d = k / n, 1 + z * z / n
    c, s = p + z * z / (2 * n), z * np.sqrt(p * (1 - p) / n + z * z / (4 * n * n))
    return float(max(0, (c - s) / d)), float(min(1, (c + s) / d))


def curve(p: np.ndarray, y: np.ndarray, bins: int = 15) -> list[dict]:
    """The reliability diagram: promised share, real share with its 95% range, and the number of cases."""
    g = groups(p, bins)
    out = []
    for k in range(g.max() + 1):
        at = g == k
        n, yes = int(at.sum()), float(y[at].sum())
        low, high = wilson(yes, n)
        out.append({"said": float(p[at].mean()), "real": yes / n, "low": low, "high": high, "n": n})
    return out


def decompose(p: np.ndarray, y: np.ndarray, bins: int = 15) -> dict:
    """Murphy (1973): Brier score = miscalibration - sharpness + uncertainty (within the groups)."""
    g = groups(p, bins)
    n = np.bincount(g)
    said, real, base = np.bincount(g, p) / n, np.bincount(g, y) / n, y.mean()
    return {"reliability": float((n * (said - real) ** 2).sum() / len(y)), "resolution": float((n * (real - base) ** 2).sum() / len(y)), "uncertainty": float(base * (1 - base))}


def measure(p: np.ndarray, y: np.ndarray) -> dict:
    q = clip(p)
    b, a = newton(np.column_stack([logit(q), np.ones(len(y))]), y.astype(float), np.array([1.0, 0.0]))
    return {
        "brier": float(((p - y) ** 2).mean()),
        "logloss": float(-(y * np.log(q) + (1 - y) * np.log(1 - q)).mean()),
        "ece": ece(p, y),
        "worst": float(max((abs(c["said"] - c["real"]) for c in curve(p, y)), default=0)),
        "auc": float(roc_auc_score(y, p)),
        "mean": float(p.mean()),
        "slope": float(b),
        "shift": float(a),
        **decompose(p, y),
    }


def luck(p: np.ndarray, rounds: int = 500, seed: int = 0) -> np.ndarray:
    """The error that a perfectly honest model would show on this many cases, drawn many times."""
    rng = np.random.default_rng(seed)
    g = groups(p)
    out = np.empty(rounds)
    for i in range(rounds):
        out[i] = np.abs(np.bincount(g, p - (rng.random(len(p)) < p))).sum() / len(p)
    return out


def honest(p: np.ndarray, y: np.ndarray) -> dict:
    """Is the distance to reality larger than luck allows? ``floor`` is the usual error of an honest model."""
    e, draws = ece(p, y), luck(p)
    return {"floor": float(draws.mean()), "top": float(np.quantile(draws, 0.95)), "p": float((1 + (draws >= e).sum()) / (1 + len(draws)))}


def paired(y: np.ndarray, a: np.ndarray, b: np.ndarray, rounds: int = 1000, seed: int = 0) -> dict:
    """How much smaller the Brier score of ``b`` is than that of ``a``, with a 95% bootstrap range."""
    d = (a - y) ** 2 - (b - y) ** 2
    rng, n = np.random.default_rng(seed), len(d)
    if n > 4000:  # the mean of this many cases is normal; drawing it is the same and much faster
        m = d.mean() + rng.standard_normal(rounds) * d.std(ddof=1) / np.sqrt(n)
    else:
        m = np.array([d[rng.integers(0, n, n)].mean() for _ in range(rounds)])
    return {"gain": float(d.mean()), "low": float(np.quantile(m, 0.025)), "high": float(np.quantile(m, 0.975))}


def paired_ece(y: np.ndarray, a: np.ndarray, b: np.ndarray, rounds: int = 400, seed: int = 0) -> dict:
    """The same for the calibration error. The groups stay fixed, the cases are drawn again."""
    rng, ga, gb = np.random.default_rng(seed), groups(a), groups(b)
    da, db, out = a - y, b - y, np.empty(rounds)
    for i in range(rounds):
        w = rng.poisson(1.0, len(y))
        out[i] = (np.abs(np.bincount(ga, w * da)).sum() - np.abs(np.bincount(gb, w * db)).sum()) / w.sum()
    return {"gain": ece(a, y) - ece(b, y), "low": float(np.quantile(out, 0.025)), "high": float(np.quantile(out, 0.975))}


def holm(p: np.ndarray) -> np.ndarray:
    order = np.argsort(p)
    out, top = np.empty(len(p)), 0.0
    for i, k in enumerate(order):
        top = max(top, min(1.0, (len(p) - i) * p[k]))
        out[k] = top
    return out


def promise(p: np.ndarray, y: np.ndarray) -> dict:
    """Expected and real number of yes, and whether the difference is more than luck."""
    said, real, sd = float(p.sum()), float(y.sum()), float(np.sqrt((p * (1 - p)).sum()))
    z = (real - said) / sd if sd > 0 else 0.0
    return {"said": said / len(p), "real": real / len(p), "n": len(p), "z": z, "p": float(2 * stats.norm.sf(abs(z)))}
