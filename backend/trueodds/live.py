"""New cases: give them honest chances, take in what really happened, and watch whether the promises still hold."""

from __future__ import annotations

import numpy as np
import pandas as pd
from sqlalchemy import func, insert, select, update
from sqlalchemy.orm import Session

from . import jobs
from .db import Batch, Notice, Prediction, Project
from .engine.data import DataError, show
from .engine.measure import wilson

MAX_ROWS = 20_000
MIN_KNOWN = 30  # outcomes before the monitor says anything


def _plain(v: object) -> object:
    if v is None or (isinstance(v, float) and not np.isfinite(v)) or pd.isna(v):
        return None
    if isinstance(v, pd.Timestamp):
        return str(v)[:19].removesuffix(" 00:00:00")
    return round(float(v), 6) if isinstance(v, (float, np.floating, int, np.integer)) else str(v)


def predict(db: Session, a: Project, d: pd.DataFrame, source: str, name: str, later: np.ndarray | None = None) -> tuple[Batch, np.ndarray, np.ndarray]:
    if not 0 < len(d) <= MAX_ROWS:
        raise DataError(f"Send between 1 and {MAX_ROWS:,} cases at a time.")
    kept, _ = jobs.kept(a.id)
    raw = kept.raw(d)
    p = np.clip(kept.repair[a.method](raw), 0, 1)
    b = Batch(project_id=a.id, source=source, name=name[:200], method=a.method, rows=len(d), mean_raw=float(raw.mean()), mean=float(p.mean()))
    db.add(b)
    db.flush()
    target = a.setup["target"]
    known = None
    if target in d and source != "example":  # the file already holds what happened
        known = d[target].map(lambda v: None if v is None or pd.isna(v) else show(v) == a.setup["yes"])
    rows = [{c: _plain(v) for c, v in r.items() if c != target} for r in d.to_dict("records")]
    db.execute(
        insert(Prediction),
        [
            {
                "project_id": a.id,
                "batch_id": b.id,
                "row": i + 1,
                "values": rows[i],
                "raw": float(raw[i]),
                "chance": float(p[i]),
                "outcome": None if known is None or known.iloc[i] is None else bool(known.iloc[i]),
                "later": None if later is None else bool(later[i]),
            }
            for i in range(len(d))
        ],
    )
    recount(db, a, b)
    db.commit()
    return b, raw, p


def recount(db: Session, a: Project, b: Batch) -> None:
    """Adds up everything that is known about a delivery, and raises an alarm when the promises stop fitting."""
    found = db.execute(select(Prediction.raw, Prediction.chance, Prediction.outcome).where(Prediction.batch_id == b.id, Prediction.outcome.is_not(None))).all()
    first = b.known == 0
    b.known, b.yes = len(found), sum(o for *_, o in found)
    b.said_raw, b.said, b.spread = (float(sum(v)) for v in ((r for r, *_ in found), (p for _, p, _ in found), (p * (1 - p) for _, p, _ in found)))
    db.flush()
    if first and found:
        w = verdict([b])
        if w["state"] in ("high", "low"):
            text = f"{b.name}: promised {w['said']:.0%}, really {w['real']:.0%}. The chances are too {w['state']}."
            db.add(Notice(user_id=a.user_id, project_id=a.id, kind="alarm", text=text))


def verdict(batches: list[Batch]) -> dict:
    """Promise against reality. An alarm needs a gap of two points that luck would make less than once in a hundred times."""
    n, yes, said, raw, spread = (sum(getattr(b, k) for b in batches) for k in ("known", "yes", "said", "said_raw", "spread"))
    out = {"known": n, "rows": sum(b.rows for b in batches), "said": said / n if n else None, "raw": raw / n if n else None, "real": yes / n if n else None}
    if n:
        out["low"], out["high"] = wilson(yes, n)
    if n < MIN_KNOWN:
        return {**out, "state": "waiting"}
    z = (yes - said) / max(spread, 1e-9) ** 0.5
    off = abs(z) > 2.576 and abs(yes - said) / n > 0.02
    return {**out, "z": z, "state": "fits" if not off else "low" if z > 0 else "high"}


def example(db: Session, a: Project, size: int = 500) -> Batch:
    """The next cases of the test part, in their real order. Their outcomes arrive on request."""
    _, test = jobs.kept(a.id)
    d = jobs.load(a.dataset_id)
    start = a.example_at % len(test)
    part = d.loc[test[start : start + size]].reset_index(drop=True)
    truth = part[a.setup["target"]].map(lambda v: show(v) == a.setup["yes"] if v is not None else False).to_numpy(bool)
    a.example_at = 0 if start + size >= len(test) else start + size
    return predict(db, a, part, "example", f"Example cases {start + 1:,} to {start + len(part):,}", truth)[0]


def arrive(db: Session, a: Project, b: Batch) -> None:
    db.execute(update(Prediction).where(Prediction.batch_id == b.id, Prediction.later.is_not(None)).values(outcome=Prediction.later))
    recount(db, a, b)
    db.commit()


def outcomes(db: Session, a: Project, b: Batch, d: pd.DataFrame) -> int:
    """A table with the prediction id and what happened."""
    target = a.setup["target"]
    what = target if target in d else "outcome"
    if "id" not in d or what not in d:
        raise DataError(f"The file needs the columns “id” and “{target}” (or “outcome”). Download the predictions to see the ids.")
    own = set(db.scalars(select(Prediction.id).where(Prediction.batch_id == b.id)))
    n = 0
    for i, v in zip(d["id"], d[what], strict=True):
        if v is None or pd.isna(v) or pd.isna(i) or not str(i).replace(".0", "").isdigit():
            continue
        i = int(float(i))
        if i in own:
            db.execute(update(Prediction).where(Prediction.id == i).values(outcome=show(v) == a.setup["yes"]))
            n += 1
    if not n:
        raise DataError("No id in this file belongs to this delivery.")
    recount(db, a, b)
    db.commit()
    return n


def watch(db: Session, a: Project) -> dict:
    """All deliveries with outcomes, and the reliability of everything that is known."""
    found = list(db.scalars(select(Batch).where(Batch.project_id == a.id).order_by(Batch.id)))
    known = [b for b in found if b.known]
    rows = np.array(db.execute(select(Prediction.raw, Prediction.chance, Prediction.outcome).where(Prediction.project_id == a.id, Prediction.outcome.is_not(None))).all(), float).reshape(-1, 3)
    from .engine.measure import curve, ece

    bins = max(3, min(10, len(rows) // 60)) if len(rows) else 0
    lines = {k: curve(rows[:, i], rows[:, 2], bins) for i, k in enumerate(("raw", "chance"))} if len(rows) >= MIN_KNOWN else None
    errors = {k: ece(rows[:, i], rows[:, 2], bins) for i, k in enumerate(("raw", "chance"))} if lines else None
    return {
        "all": verdict(known),
        "recent": verdict(known[-3:]),
        "series": [{"id": b.id, "name": b.name, "created": b.created.isoformat() + "Z", **verdict([b])} for b in known][-30:],
        "curves": lines,
        "errors": errors,
    }


def numbers(db: Session, projects: list[Project]) -> dict[str, dict]:
    ids = [a.id for a in projects]
    out = {i: {"predictions": 0, "known": 0, "batches": 0, "state": "waiting"} for i in ids}
    if not ids:
        return out
    for i, n, k, c in db.execute(select(Batch.project_id, func.sum(Batch.rows), func.sum(Batch.known), func.count()).where(Batch.project_id.in_(ids)).group_by(Batch.project_id)):
        out[i] |= {"predictions": int(n), "known": int(k), "batches": int(c)}
    for i in ids:
        if out[i]["known"]:
            last = list(db.scalars(select(Batch).where(Batch.project_id == i, Batch.known > 0).order_by(Batch.id.desc()).limit(3)))
            out[i]["state"] = verdict(last)["state"]
    return out


def form(a: Project) -> list[dict]:
    kept, _ = jobs.kept(a.id)
    if kept.score:
        return [{"name": kept.score, "kind": "number", "value": round(0.5 * kept.scale, 2), "options": []}]
    e = kept.encoder
    out = [{"name": c, "kind": "number", "value": round(m, 4), "options": []} for c, m, *_ in e.numbers]
    return out + [{"name": c, "kind": "text", "value": e.typical[c], "options": [v for v in lv if v not in ("(other)", "(missing)")]} for c, lv in e.texts]
