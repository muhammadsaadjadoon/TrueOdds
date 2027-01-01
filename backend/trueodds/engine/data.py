"""Reading the user's table, splitting it, and turning it into numbers without looking ahead."""

from __future__ import annotations

import io
import re
import warnings
from dataclasses import dataclass, field
from pathlib import Path

import numpy as np
import pandas as pd

from ..config import MAX_COLUMNS, MAX_ROWS

POSITIVE = re.compile(r"^(1|yes|true|y|t|positive|fraud|default|churn|late|won|win|success|failed|failure|subscribed)$", re.I)
LEVELS = 40  # most frequent values of a text column that get their own input


class DataError(ValueError):
    """A problem the user can fix. The message is shown as it is."""


def read_table(name: str, raw: bytes) -> pd.DataFrame:
    if not raw.strip():
        raise DataError("The file is empty.")
    ext = Path(name).suffix.lower()
    try:
        if ext in {".parquet", ".pq"}:
            d = pd.read_parquet(io.BytesIO(raw))
        elif ext in {".xlsx", ".xlsm"}:
            d = pd.read_excel(io.BytesIO(raw))
        elif ext in {".csv", ".tsv", ".txt", ""}:
            d = _read_text(raw)
        else:
            raise DataError(f"Files of type {ext} are not supported. Use CSV, Excel (.xlsx) or Parquet.")
    except DataError:
        raise
    except Exception as e:
        raise DataError("This file could not be read as a table. Open it, save it again as CSV with one header row, and retry.") from e
    return tidy(d)


def _read_text(raw: bytes) -> pd.DataFrame:
    if b"\x00" in raw[:4096]:
        raise DataError("This does not look like a CSV file. Export your table as CSV and try again.")
    try:
        text = raw.decode("utf-8-sig")
    except UnicodeDecodeError:
        text = raw.decode("cp1252", errors="replace")
    head = re.sub(r'"[^"]*"', "", text.split("\n", 1)[0])
    return pd.read_csv(io.StringIO(text), sep=max(",;\t|", key=head.count), low_memory=False)


def tidy(d: pd.DataFrame, least: int = 1) -> pd.DataFrame:
    d = d.copy()
    d.columns = [str(c).strip() or f"column_{i + 1}" for i, c in enumerate(d.columns)]
    twice = d.columns[d.columns.duplicated()]
    if len(twice):
        raise DataError(f"Two columns have the same name: {twice[0]}. Rename one of them.")
    d = d.dropna(axis=0, how="all").reset_index(drop=True)
    if d.shape[1] > MAX_COLUMNS:
        raise DataError(f"The file has {d.shape[1]} columns. The limit is {MAX_COLUMNS}.")
    if len(d) > MAX_ROWS:
        raise DataError(f"The file has {len(d):,} rows. The limit is {MAX_ROWS:,}. Keep the newest rows.")
    if len(d) < least:
        raise DataError("The file has no rows.")
    for c in d.columns:
        s = d[c]
        if isinstance(s.dtype, pd.DatetimeTZDtype):
            d[c] = s.dt.tz_convert("UTC").dt.tz_localize(None)
        elif pd.api.types.is_datetime64_any_dtype(s):
            pass
        elif pd.api.types.is_bool_dtype(s):
            d[c] = s.astype(object).map(lambda v: None if pd.isna(v) else str(v))
        elif pd.api.types.is_numeric_dtype(s):
            d[c] = s.astype("float64").replace([np.inf, -np.inf], np.nan)
        else:
            d[c] = s.astype(object).map(lambda v: None if pd.isna(v) else str(v).strip())
    return d


def is_text(s: pd.Series) -> bool:
    return not (pd.api.types.is_numeric_dtype(s) or pd.api.types.is_datetime64_any_dtype(s))


def to_time(s: pd.Series) -> pd.Series:
    if pd.api.types.is_datetime64_any_dtype(s):
        return s
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        return pd.to_datetime(s, errors="coerce", format="mixed", utc=True).dt.tz_localize(None)


def looks_like_time(s: pd.Series) -> bool:
    if pd.api.types.is_datetime64_any_dtype(s):
        return True
    if not is_text(s) or s.nunique() < 10:
        return False
    head = s.dropna().head(200).astype(str)
    return bool(head.str.contains(r"\d{1,4}[-/.]\d{1,2}[-/.]\d{1,4}").mean() > 0.9 and to_time(head).notna().mean() > 0.95)


def show(v: object) -> str:
    return str(int(v)) if isinstance(v, float) and v.is_integer() else str(v)


SCORE_NAME = re.compile(r"score|prob|chance|pred|conf|risk|likelihood|percent|%", re.I)


def score_scale(s: pd.Series) -> float | None:
    """1 for numbers from 0 to 1, 100 for numbers from 0 to 100, nothing for other columns. The person decides if it is a chance."""
    if is_text(s) or pd.api.types.is_datetime64_any_dtype(s) or s.nunique() < 20:
        return None
    a, b = float(s.min()), float(s.max())
    return None if a < 0 or b > 100 else 1.0 if b <= 1 else 100.0


def describe(d: pd.DataFrame) -> dict:
    """What the setup page needs: columns, likely roles, and the first rows."""
    cols, n = [], len(d)
    for c in d.columns:
        s = d[c]
        u = int(s.nunique())
        kind = "date" if looks_like_time(s) else "text" if is_text(s) else "number"
        values = []
        if u == 2 and kind != "date":
            vc = s.value_counts()
            values = [{"value": show(k), "count": int(v), "share": v / max(1, int(vc.sum()))} for k, v in vc.items()]
        cols.append({"name": c, "kind": kind, "unique": u, "missing": float(s.isna().mean()), "values": values, "score": score_scale(s) is not None})
    words = re.compile(r"target|label|^y$|outcome|result|money_back|subscri|default|churn|fraud|late|won", re.I)
    two = [c for c in cols if c["values"]]
    best = sorted(two, key=lambda c: (not words.search(c["name"]), -cols.index(c)))
    target = best[0]["name"] if best else None
    yes = None
    if best:
        v = best[0]["values"]
        yes = next((x["value"] for x in v if POSITIVE.match(x["value"])), min(v, key=lambda x: x["share"])["value"])
    named = [c["name"] for c in cols if c["score"] and SCORE_NAME.search(c["name"])]
    preview = [[None if pd.isna(v) else (v.strftime("%Y-%m-%d") if isinstance(v, pd.Timestamp) else show(v)) for v in row] for row in d.head(6).itertuples(index=False)]
    return {
        "rows": n,
        "columns": cols,
        "preview": preview,
        "suggested": {"target": target, "yes": yes, "time": next((c["name"] for c in cols if c["kind"] == "date"), None), "score": named[0] if named else None},
    }


@dataclass
class Table:
    """The rows in their final order, with the three parts marked."""

    X: pd.DataFrame
    y: np.ndarray
    part: np.ndarray  # 0 train, 1 calibrate, 2 test
    order: np.ndarray  # position of every row in the user's file
    notes: list[str] = field(default_factory=list)
    by_time: bool = False


def split(d: pd.DataFrame, target: str, yes: str, time: str | None, leave: list[str] = (), score: str | None = None) -> Table:
    """50% train, 20% calibrate, 30% test. With finished scores nothing is trained: 50% calibrate, 50% test."""
    if target not in d:
        raise DataError("The outcome column is not in this file.")
    notes = []
    label = d[target].map(lambda v: None if pd.isna(v) else show(v))
    known = label.notna()
    if score is not None:
        if score not in d or score_scale(d[score]) is None:
            raise DataError(f"“{score}” does not hold chances. Scores must be numbers from 0 to 1, or from 0 to 100.")
        if score == target:
            raise DataError("The score and the outcome must be two different columns.")
        known &= d[score].notna()
    if (~known).any():
        notes.append(f"{int((~known).sum()):,} rows without an outcome or a score were left out.")
        d, label = d[known], label[known]
    if label.nunique() != 2:
        raise DataError(f"“{target}” has {label.nunique()} different values. The outcome needs exactly two, for example Yes and No.")
    y = (label == yes).to_numpy().astype(np.int8)
    if not y.any():
        raise DataError(f"No row has the value “{yes}” in “{target}”.")
    if min(y.sum(), (1 - y).sum()) < 100 or len(y) < 600:
        raise DataError(f"The table has {len(y):,} rows, and {int(min(y.sum(), (1 - y).sum()))} in the smaller class. At least 600 rows and 100 of each outcome are needed.")
    order, by_time, n = d.index.to_numpy(), False, len(d)
    a, b = (0, 0.5) if score else (0.5, 0.7)
    if time and time in d:
        t = d[time] if pd.api.types.is_numeric_dtype(d[time]) else to_time(d[time])
        if t.isna().mean() > 0.02:
            raise DataError(f"{t.isna().mean():.0%} of “{time}” cannot be read as a date. Choose another time column, or none.")
        sort = np.argsort(t.fillna(t.min()).to_numpy(), kind="stable")
        d, y, order, by_time = d.iloc[sort], y[sort], order[sort], True
        part = np.zeros(n, np.int8)
        part[int(a * n) :] = 1
        part[int(b * n) :] = 2
        if min(min(y[part == k].sum(), (part == k).sum() - y[part == k].sum()) for k in np.unique(part)) < 25:
            by_time = False
            notes.append("In time order, one part would hold almost no cases of one outcome. The rows were split at random instead.")
    if not by_time:
        rng, part = np.random.default_rng(0), np.zeros(n, np.int8)
        for k in (0, 1):
            at = rng.permutation(np.flatnonzero(y == k))
            part[at[int(a * len(at)) :]] = 1
            part[at[int(b * len(at)) :]] = 2
    X = d.drop(columns=[c for c in {target, *leave, *([time] if time else []), *([score] if score else [])} if c in d]).reset_index(drop=True)
    return Table(X, y, part, order, notes, by_time)


class Encoder:
    """Numbers are scaled, missing values filled and marked, and frequent text values become yes/no inputs."""

    def fit(self, X: pd.DataFrame) -> Encoder:
        self.numbers, self.texts, self.dropped = [], [], []
        for c in X.columns:
            s = X[c]
            if looks_like_time(s):
                self.dropped.append((c, "a second date column"))
                continue
            if s.nunique() < 2:
                self.dropped.append((c, "only one value"))
                continue
            if is_text(s):
                count = s.value_counts()
                if s.nunique() > 0.5 * len(s) and s.nunique() > 50:
                    self.dropped.append((c, "almost every row has its own text"))
                    continue
                keep = count[count >= max(10, 0.0005 * len(s))].index[:LEVELS].tolist()
                if not keep:
                    self.dropped.append((c, "no value is frequent enough"))
                    continue
                has_rest = len(keep) < len(count)
                levels = [*keep, *(["(other)"] if has_rest else []), *(["(missing)"] if s.isna().any() else [])]
                self.texts.append((c, {v: i for i, v in enumerate(levels)}))
            else:
                v = s.to_numpy(float)
                if s.nunique() == len(s) and np.allclose(np.diff(np.sort(v)), 1) and len(s) > 100:
                    self.dropped.append((c, "a row number"))
                    continue
                mid = float(np.nanmedian(v))
                v = self._squash(v)
                centre, spread = float(np.nanmean(v)), float(np.nanstd(v)) or 1.0
                gap = bool(np.isnan(v).mean() > 0.005)
                self.numbers.append((c, mid, centre, spread, gap))
        if not self.numbers and not self.texts:
            raise DataError("No usable input columns are left.")
        # numbers come first, then one block of yes/no inputs per text column
        shift, blocks = sum(2 if n[4] else 1 for n in self.numbers), []
        for _, levels in self.texts:
            blocks.append((shift, shift + len(levels)))
            shift += len(levels)
        self.blocks = blocks
        self.names = [x for c, *_, g in self.numbers for x in ([c, f"{c} is missing"] if g else [c])] + [f"{c} is {v}" for c, lv in self.texts for v in lv]
        self.home = [c for c, *_, g in self.numbers for _ in range(2 if g else 1)] + [c for c, lv in self.texts for _ in lv]
        self.columns = [n[0] for n in self.numbers] + [t[0] for t in self.texts]
        self.typical = {c: m for c, m, *_ in self.numbers} | {c: next(iter(lv)) for c, lv in self.texts}
        return self

    @staticmethod
    def _squash(v: np.ndarray) -> np.ndarray:
        """Long tails (amounts, counts) are pulled in. Order and sign stay the same."""
        return np.sign(v) * np.log1p(np.abs(v))

    def transform(self, X: pd.DataFrame) -> np.ndarray:
        missing = [c for c in self.columns if c not in X]
        if missing:
            raise DataError(f"The column “{missing[0]}” is missing. The file needs the same columns as the training data.")
        n = len(X)
        out = np.zeros((n, len(self.names)), np.float32)
        at = 0
        for c, mid, centre, spread, gap in self.numbers:
            v = pd.to_numeric(X[c], errors="coerce").to_numpy(float)
            empty = ~np.isfinite(v)
            out[:, at] = np.clip((self._squash(np.where(empty, mid, v)) - centre) / spread, -12, 12)
            at += 1
            if gap:
                out[:, at] = empty
                at += 1
        for (c, levels), (a, _) in zip(self.texts, self.blocks, strict=True):
            rest, none = levels.get("(other)", -1), levels.get("(missing)", -1)
            code = X[c].map(lambda v, lv=levels, r=rest, m=none: m if v is None or v != v else lv.get(show(v), r)).to_numpy(int)
            hit = code >= 0
            out[np.flatnonzero(hit), a + code[hit]] = 1
        return out
