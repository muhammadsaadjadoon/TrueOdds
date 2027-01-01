"""Studies run in the background. Files stay in the storage folder and are removed with their project."""

from __future__ import annotations

import datetime as dt
import logging
import secrets
from concurrent.futures import ThreadPoolExecutor
from functools import lru_cache
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
from sqlalchemy import delete, select, update

from .config import GUEST_DAYS, STORAGE
from .db import Dataset, Login, Notice, Project, SessionLocal, User, now
from .engine.data import DataError, tidy
from .engine.study import Kept, run

log = logging.getLogger("trueodds")
FILES = STORAGE / "files"
FILES.mkdir(parents=True, exist_ok=True)
_pool: ThreadPoolExecutor | None = None


class Stopped(Exception):
    """The project was deleted while it was running."""


def open_pool() -> None:
    global _pool
    _pool = ThreadPoolExecutor(max_workers=1, thread_name_prefix="study")


def close_pool() -> None:
    if _pool:
        _pool.shutdown(wait=False, cancel_futures=True)


def new_id() -> str:
    return secrets.token_hex(8)


def file_of(dataset_id: str) -> Path:
    return FILES / f"{dataset_id}.parquet"


def model_of(project_id: str) -> Path:
    return FILES / f"{project_id}.model"


def load(dataset_id: str) -> pd.DataFrame:
    f = file_of(dataset_id)
    if not f.exists():
        raise DataError("The file behind this project is gone. Upload it again.")
    return tidy(pd.read_parquet(f))


@lru_cache(maxsize=4)
def _kept(path: str, stamp: float) -> tuple[Kept, np.ndarray]:
    return joblib.load(path)  # only files that this app wrote itself


def kept(project_id: str) -> tuple[Kept, np.ndarray]:
    """The model in use, and the rows of the test part in their order."""
    f = model_of(project_id)
    if not f.exists():
        raise DataError("The model of this project is gone. Run the study again.")
    try:
        return _kept(str(f), f.stat().st_mtime)
    except Exception as e:  # made by another version of scikit-learn
        raise DataError("The stored model does not fit the installed packages. Run the study again.") from e


def start(project_id: str) -> None:
    assert _pool, "the server has not started"
    _pool.submit(_run, project_id)


def _run(project_id: str) -> None:
    def save(**values) -> None:
        with SessionLocal() as db:
            if not db.execute(update(Project).where(Project.id == project_id).values(**values)).rowcount:
                raise Stopped
            db.commit()

    try:
        with SessionLocal() as db:
            a = db.get(Project, project_id)
            if not a:
                return
            dataset_id, s = a.dataset_id, a.setup
        r, k, tb = run(load(dataset_id), s, lambda p, text: save(progress=p, step=text))
        joblib.dump((k, tb.order[tb.part == 2]), model_of(project_id), compress=3)
        pick = next(x for x in r["rows"] if x["id"] == r["pick"])
        raw = next(x for x in r["rows"] if x["id"] == f"{pick['model']}-raw")
        summary = {
            "rows": int(len(tb.y)), "base": r["base"], "target": r["target"], "yes": r["yes"], "pick": r["pick"], "before": raw["ece"], "after": pick["ece"], "floor": pick["honest"]["floor"],
            "brier_before": raw["brier"], "brier_after": pick["brier"], "curve_before": [[c["said"], c["real"]] for c in raw["curve"]], "curve_after": [[c["said"], c["real"]] for c in pick["curve"]],
        }  # fmt: skip
        save(status="done", progress=100, step="Finished", result=r, summary=summary, method=pick["method"])
        tell(project_id, "done", f"The calibration error went from {raw['ece'] * 100:.1f} to {pick['ece'] * 100:.1f} points.")
    except Stopped:
        model_of(project_id).unlink(missing_ok=True)
    except DataError as e:
        _fail(project_id, str(e)[:300])
    except Exception:
        log.exception("Project %s failed", project_id)
        _fail(project_id, "Something in this file could not be processed. Check the outcome and time columns, then run it again.")


def tell(project_id: str, kind: str, text: str) -> None:
    with SessionLocal() as db:
        a = db.get(Project, project_id)
        if a:
            db.add(Notice(user_id=a.user_id, project_id=a.id, kind=kind, text=text[:300]))
            db.commit()


def _fail(project_id: str, text: str) -> None:
    with SessionLocal() as db:
        db.execute(update(Project).where(Project.id == project_id).values(status="failed", step=text))
        db.commit()
    tell(project_id, "failed", text)


def drop_dataset(dataset_id: str) -> None:
    file_of(dataset_id).unlink(missing_ok=True)


def drop_model(project_id: str) -> None:
    model_of(project_id).unlink(missing_ok=True)


def tidy_up() -> None:
    """On start: close interrupted runs, remove old guests, expired logins and unused files."""
    with SessionLocal() as db:
        db.execute(update(Project).where(Project.status == "running").values(status="failed", step="The server stopped during this run. Start it again."))
        db.execute(delete(Login).where(Login.expires < now()))
        db.execute(delete(User).where(User.is_guest, User.created < now() - dt.timedelta(days=GUEST_DAYS)))
        db.execute(delete(Dataset).where(Dataset.id.not_in(select(Project.dataset_id)), Dataset.created < now() - dt.timedelta(days=1)))
        db.commit()
        known = {*(f"{i}.parquet" for i in db.scalars(select(Dataset.id))), *(f"{i}.model" for i in db.scalars(select(Project.id)))}
    for f in FILES.iterdir():
        if f.suffix in {".parquet", ".model"} and f.name not in known:
            f.unlink(missing_ok=True)
