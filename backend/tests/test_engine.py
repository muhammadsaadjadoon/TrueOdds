import subprocess
import sys

import numpy as np
import pandas as pd
import pytest
from scipy.optimize import minimize

from trueodds.config import SAMPLES
from trueodds.engine.calibrate import METHODS, fit, logit, sigmoid
from trueodds.engine.codegen import write_script
from trueodds.engine.data import DataError, describe, read_table, split, tidy
from trueodds.engine.measure import curve, decompose, ece, groups, holm, honest, measure, paired, paired_ece, promise, wilson
from trueodds.engine.study import run

sys.path.insert(0, str(SAMPLES.parents[1] / "scripts"))
from prepare_data import scores


def world(n=20_000, seed=0, a=2.0, b=0.4):
    """True chances, outcomes, and the chances of a model that exaggerates."""
    r = np.random.default_rng(seed)
    z = r.normal(-0.8, 1.1, n)
    true = sigmoid(z)
    return true, (r.random(n) < true).astype(np.int8), sigmoid(a * z + b)


@pytest.fixture(scope="module")
def done():
    return run(tidy(pd.read_parquet(SAMPLES / "scores.parquet")), {"target": "repaid_late", "yes": "Yes", "time": "day", "score": "score"})


def test_samples_are_what_the_script_makes():
    d, true = scores()
    assert pd.read_parquet(SAMPLES / "scores.parquet").equals(d) and len(true) == 30_000
    assert "duration" not in pd.read_parquet(SAMPLES / "deposits.parquet")


@pytest.mark.parametrize("method", [m for m in METHODS if m != "raw"])
def test_every_repair_finds_the_truth(method):
    true, y, p = world()
    _, _, new = world(seed=1, b=0.4)
    t2, _, p2 = world(seed=2)
    q = fit(method, p, y)(p2)
    assert np.abs(q - t2).mean() < (0.06 if method == "temperature" else 0.02) < np.abs(p2 - t2).mean()
    assert (np.diff(fit(method, p, y)(np.linspace(0, 1, 300))) >= -1e-12).all()


def test_platt_by_another_optimiser():
    _, y, p = world(3000)
    m = fit("platt", p, y)
    yes, no = y.sum(), len(y) - y.sum()
    t, z = np.where(y == 1, (yes + 1) / (yes + 2), 1 / (no + 2)), logit(p)
    best = minimize(lambda b: np.logaddexp(0, b[0] * z + b[1]).sum() - t @ (b[0] * z + b[1]), [1, 0], method="BFGS").x
    assert [m.a, m.b] == pytest.approx(best, abs=1e-3) and m.a == pytest.approx(0.5, abs=0.07)


def test_isotonic_equals_the_textbook_and_never_promises_certainty():
    p = np.array([0.1, 0.2, 0.3, 0.4, 0.5, 0.6])
    m = fit("isotonic", p, np.array([0, 1, 0, 1, 1, 1]))
    assert m(p) == pytest.approx([1 / 3, 0.5, 0.5, 0.8, 0.8, 0.8])  # the ends are held back: 1/(1+2) and 1-1/(3+2)
    assert 0 < m(np.array([0.0]))[0] and m(np.array([1.0]))[0] < 1


def test_beta_contains_platt_and_stays_rising():
    r = np.random.default_rng(3)
    p = r.random(4000)
    y = (r.random(4000) < 1 - p).astype(np.int8)  # a model that is exactly wrong
    assert (np.diff(fit("beta", p, y)(np.linspace(0.01, 0.99, 50))) >= -1e-9).all()


def test_ece_by_hand():
    p = np.repeat([0.2, 0.8], 50)
    y = np.r_[np.ones(20), np.zeros(30), np.ones(35), np.zeros(15)]
    assert ece(p, y) == pytest.approx((abs(0.2 - 0.4) + abs(0.8 - 0.7)) / 2)
    c = curve(p, y)
    assert [(x["said"], x["real"], x["n"]) for x in c] == [(pytest.approx(0.2), pytest.approx(0.4), 50), (pytest.approx(0.8), pytest.approx(0.7), 50)]


def test_groups_keep_equal_chances_together():
    p = np.r_[np.zeros(900), np.random.default_rng(0).random(100)]
    g = groups(p)
    assert len(set(g[:900])) == 1 and np.bincount(g).min() >= 0.3 * 1000 / 15


def test_murphy_identity():
    _, y, p = world(5000)
    p = np.round(p, 1)  # inside a group all chances are equal, so the three parts add up exactly
    d = decompose(p, y, 200)
    assert d["reliability"] - d["resolution"] + d["uncertainty"] == pytest.approx(((p - y) ** 2).mean(), abs=1e-3)


def test_honest_model_is_not_accused():
    bad = sum(honest(t, y)["p"] < 0.05 for t, y, _ in (world(3000, s) for s in range(40)))
    assert bad <= 6
    t, y, p = world(3000)
    assert honest(p, y)["p"] < 0.01 and honest(t, y)["floor"] == pytest.approx(ece(t, y), abs=0.02)


def test_slope_says_overconfident():
    _, y, p = world()
    m = measure(p, y)
    assert m["slope"] == pytest.approx(0.5, abs=0.04) and m["auc"] == pytest.approx(measure(fit("platt", p, y)(p), y)["auc"])


def test_ranges():
    t, y, p = world()
    g, e = paired(y, p, t), paired_ece(y, p, t)
    assert g["low"] < g["gain"] < g["high"] and g["low"] > 0 and e["low"] > 0
    assert paired(y, p, p) == {"gain": 0, "low": 0, "high": 0}
    assert wilson(5, 10) == pytest.approx((0.2366, 0.7634), abs=1e-3)
    assert holm(np.array([0.01, 0.04, 0.03])).tolist() == pytest.approx([0.03, 0.06, 0.06])
    assert abs(promise(t, y)["z"]) < 3 < abs(promise(p * 0.8, y)["z"])


def test_study_of_finished_scores(done):
    r, kept, tb = done
    rows = {x["method"]: x for x in r["rows"]}
    assert r["parts"][0]["name"] == "Calibrate" and len(rows) == 5 and r["pick"] in ("own-platt", "own-beta")
    assert rows["raw"]["ece"] > 0.08 and all(rows[m]["ece"] < 0.02 for m in ("platt", "isotonic", "beta"))
    true = scores()[1][tb.order][tb.part == 2]
    raw = kept.raw(pd.read_parquet(SAMPLES / "scores.parquet").loc[tb.order[tb.part == 2]])
    assert np.abs(kept.repair["platt"](raw) - true).mean() < 0.35 * np.abs(raw - true).mean()
    west = next(g for g in r["groups"] if g["value"] == "West")
    assert west["after"]["off"] and west["after"]["said"] > west["after"]["real"] + 0.04
    assert not any(g["after"]["off"] for g in r["groups"] if g["value"] != "West")
    n = r["need"]
    assert n["methods"]["isotonic"][0]["mid"] > n["methods"]["platt"][0]["mid"] and n["methods"]["isotonic"][-1]["mid"] < n["raw"]


def test_calibration_never_sees_the_test_cases():
    d = tidy(pd.read_parquet(SAMPLES / "scores.parquet"))
    s = {"target": "repaid_late", "yes": "Yes", "time": "day", "score": "score"}
    a = run(d, s)[1]
    e = d.copy()
    e.loc[20_000:, "repaid_late"] = np.where(np.arange(10_000) % 2, "Yes", "No")
    b = run(e, s)[1]
    x = np.linspace(0, 1, 99)
    assert all(np.array_equal(a.repair[m](x), b.repair[m](x)) for m in METHODS)


def small(n=1500, seed=0):
    r = np.random.default_rng(seed)
    a, c = r.normal(size=n), r.choice(["x", "y", "z"], n)
    return pd.DataFrame({"a": a.round(3), "c": c, "won": np.where(r.random(n) < sigmoid(a + (c == "x")), "yes", "no")})


def test_study_with_training_and_notes():
    d = tidy(small(3000).assign(row=lambda t: [f"id{i}" for i in range(len(t))]))
    r, kept, _ = run(d, {"target": "won", "yes": "yes"})
    assert len(r["rows"]) == 20 and any("row" in n for n in r["notes"]) and [p["name"] for p in r["parts"]] == ["Train", "Calibrate", "Test"]
    assert kept.raw(d.drop(columns="won").head()).shape == (5,)
    with pytest.raises(DataError, match="missing"):
        kept.raw(d[["c"]])


@pytest.mark.parametrize("model, method", [("logistic", "platt"), ("bayes", "isotonic"), ("forest", "beta"), ("boost", "temperature"), ("own", "raw"), ("own", "isotonic")])
def test_script_runs(tmp_path, model, method):
    d = small(3000) if model != "own" else pd.read_parquet(SAMPLES / "scores.parquet").head(4000)
    d.to_csv(tmp_path / "d.csv", index=False)
    r = {"pick": f"{model}-x", "target": d.columns[-1], "yes": "Yes" if model == "own" else "yes", "time": "day" if model == "own" else None, "score": "score" if model == "own" else None}
    (tmp_path / "repair.py").write_text(write_script(r, method, ["a"], ["c"], 1, "d.csv"), encoding="utf-8")
    out = subprocess.run([sys.executable, "repair.py", "d.csv"], cwd=tmp_path, capture_output=True, text=True)
    assert out.returncode == 0, out.stderr
    before, after = (float(x) for x in out.stdout.split("Calibration error")[1].split()[:2])
    assert after == before if method == "raw" else after < before + 0.02


@pytest.mark.parametrize(
    "change, setup, words",
    [
        ({}, {"target": "zz"}, "not in this file"),
        ({}, {"target": "c"}, "exactly two"),
        ({}, {"yes": "maybe"}, "No row"),
        ({}, {"score": "a"}, "does not hold chances"),
        ({"won": ["yes"] * 20 + ["no"] * 1480}, {}, "100 of each"),
    ],
)
def test_setup_problems_are_explained(change, setup, words):
    with pytest.raises(DataError, match=words):
        split(tidy(small().assign(**change)), **{"target": "won", "yes": "yes", "time": None, **setup})


def test_describe_finds_the_roles():
    g = describe(tidy(pd.read_parquet(SAMPLES / "scores.parquet")))["suggested"]
    assert g == {"target": "repaid_late", "yes": "Yes", "time": "day", "score": "score"}
    d = read_table("x.csv", b"when;prob_percent;result\n" + b"".join(b"2024-%02d-%02d;%d;%d\n" % (i % 12 + 1, i % 28 + 1, i % 101, i % 3 == 0) for i in range(700)))
    assert describe(d)["suggested"] == {"target": "result", "yes": "1", "time": "when", "score": "prob_percent"}
    for name, raw in (("a.csv", b""), ("a.pdf", b"x"), ("a.xlsx", b"no")):
        with pytest.raises(DataError):
            read_table(name, raw)


def test_percent_scores_work_under_any_name():
    d = read_table("x.csv", b"Risk %,answer,Gone?\n" + b"".join(b"%d.5,%d,%s\n" % (i % 100, i % 100, b"TRUE" if i % 3 == 0 else b"FALSE") for i in range(700)))
    found = describe(d)
    assert found["suggested"]["score"] == "Risk %"
    assert {c["name"]: c["score"] for c in found["columns"]} == {"Risk %": True, "answer": True, "Gone?": False}
