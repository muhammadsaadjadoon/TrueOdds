"""Writes a Python script that repairs the same model outside TrueOdds, with scikit-learn only."""

from __future__ import annotations

from .data import show

MODELS = {
    "logistic": ("from sklearn.linear_model import LogisticRegression", "LogisticRegression(max_iter=1000)"),
    "bayes": ("from sklearn.naive_bayes import GaussianNB", "GaussianNB(var_smoothing=1e-3)"),
    "forest": ("from sklearn.ensemble import RandomForestClassifier", "RandomForestClassifier(n_estimators=150, min_samples_leaf=2, n_jobs=-1, random_state=0)"),
    "boost": ("from sklearn.ensemble import HistGradientBoostingClassifier", "HistGradientBoostingClassifier(max_iter=300, learning_rate=0.15, early_stopping=False, random_state=0)"),
}
LINE = '''class Repair:
    """{name}: a logistic regression on {what}."""

    def features(self, p):
        p = np.clip(p, 1e-6, 1 - 1e-6)
        return {features}

    def fit(self, p, y):
        self.m = LogisticRegression(C=1e6, max_iter=1000{extra}).fit(self.features(p), y)
        return self

    def __call__(self, p):
        return self.m.predict_proba(self.features(p))[:, 1]
'''
REPAIRS = {
    "raw": 'class Repair:\n    """Nothing is changed."""\n\n    def fit(self, p, y):\n        return self\n\n    def __call__(self, p):\n        return p\n',
    "platt": LINE.format(name="Platt scaling", what="the log-odds", features="np.log(p / (1 - p))[:, None]", extra=""),
    "temperature": LINE.format(name="Temperature scaling", what="the log-odds, without a shift", features="np.log(p / (1 - p))[:, None]", extra=", fit_intercept=False"),
    "beta": LINE.format(name="Beta calibration", what="both ends of the scale", features="np.column_stack([np.log(p), -np.log(1 - p)])", extra=""),
    "isotonic": 'class Repair:\n    """Isotonic regression: the best rising staircase."""\n\n    def fit(self, p, y):\n        self.m = IsotonicRegression(y_min=0, y_max=1, out_of_bounds="clip").fit(p, y)\n        return self\n\n    def __call__(self, p):\n        return self.m.predict(p)\n',
}


def write_script(r: dict, method: str, numbers: list[str], texts: list[str], scale: float, file: str) -> str:
    model = r["pick"].split("-")[0]
    own = model == "own"
    imports = ["from sklearn.metrics import brier_score_loss"]
    if method == "isotonic":
        imports.append("from sklearn.isotonic import IsotonicRegression")
    elif method != "raw":
        imports.append("from sklearn.linear_model import LogisticRegression")
    if not own:
        imports += [
            MODELS[model][0],
            "from sklearn.compose import make_column_transformer",
            "from sklearn.impute import SimpleImputer",
            "from sklearn.pipeline import make_pipeline",
            "from sklearn.preprocessing import OneHotEncoder, StandardScaler",
        ]
    if own:
        body = f"""a, b = 0, int(0.5 * len(d))  # repair with the first half, test on the second
chance = d[{r["score"]!r}].to_numpy(float) / {scale:g}"""
    else:
        body = f"""a, b = int(0.5 * len(d)), int(0.7 * len(d))  # train on 50%, repair with 20%, test on 30%
prepare = make_column_transformer(
    (make_pipeline(SimpleImputer(strategy="median"), StandardScaler()), {numbers!r}),
    (OneHotEncoder(handle_unknown="infrequent_if_exist", min_frequency=20, max_categories=40, sparse_output=False), {texts!r}),
)
X = np.concatenate([prepare.fit_transform(d.iloc[:a]), prepare.transform(d.iloc[a:])])
model = {MODELS[model][1]}.fit(X[:a], y[:a])
chance = model.predict_proba(X)[:, 1]"""
    known = " & d[" + repr(r["score"]) + "].notna()" if own else ""
    return f'''"""Repairs the chances of a model with the method chosen in TrueOdds.

Needs: pip install numpy pandas scikit-learn
Use:   python repair.py {file if file.endswith(".csv") else "data.csv"}
"""

import sys

import numpy as np
import pandas as pd
{chr(10).join(sorted(set(imports)))}

TARGET, YES, TIME = {r["target"]!r}, {show(r["yes"])!r}, {r["time"]!r}


{REPAIRS[method]}

def calibration_error(p, y, groups=15):
    """Average distance between the promised and the real share, over groups of equal size."""
    order = np.argsort(p, kind="stable")
    return sum(abs((p[i] - y[i]).sum()) for i in np.array_split(order, groups)) / len(p)


d = pd.read_csv(sys.argv[1])
d = d[d[TARGET].notna(){known}]
d = d.sort_values(TIME, kind="stable") if TIME else d.sample(frac=1, random_state=0)
y = (d[TARGET].map(lambda v: str(int(v)) if isinstance(v, float) and v.is_integer() else str(v)) == YES).to_numpy().astype(int)
{body}

repair = Repair().fit(chance[a:b], y[a:b])
before, after, truth = chance[b:], repair(chance[b:]), y[b:]
print(f"{{'':<20}}{{'before':>10}}{{'after':>10}}")
print(f"{{'Calibration error':<20}}{{calibration_error(before, truth):>10.4f}}{{calibration_error(after, truth):>10.4f}}")
print(f"{{'Brier score':<20}}{{brier_score_loss(truth, before):>10.4f}}{{brier_score_loss(truth, after):>10.4f}}")
'''
