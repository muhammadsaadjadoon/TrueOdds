"""Four ways to repair the chances of a model. Each one learns from cases that the model has not seen.

Platt scaling (Platt 1999), isotonic regression (Zadrozny and Elkan 2002), beta calibration (Kull, Silva Filho and
Flach 2017) and temperature scaling (Guo and others 2017).
"""

from __future__ import annotations

import numpy as np

METHODS = {"raw": "Raw", "platt": "Platt scaling", "isotonic": "Isotonic regression", "beta": "Beta calibration", "temperature": "Temperature scaling"}
EPS = 1e-6


def clip(p: np.ndarray, eps: float = EPS) -> np.ndarray:
    return np.clip(np.asarray(p, float), eps, 1 - eps)


def logit(p: np.ndarray) -> np.ndarray:
    p = clip(p)
    return np.log(p / (1 - p))


def sigmoid(z: np.ndarray) -> np.ndarray:
    return 1 / (1 + np.exp(-np.clip(z, -35, 35)))


def newton(X: np.ndarray, t: np.ndarray, start: np.ndarray, ridge: float = 1e-6, rounds: int = 60) -> np.ndarray:
    """Logistic regression for a few inputs and targets between 0 and 1, by Newton's method with halved steps."""
    b = start.astype(float)
    loss = lambda b: float(np.logaddexp(0, X @ b).sum() - t @ (X @ b) + 0.5 * ridge * (b @ b))  # noqa: E731
    now = loss(b)
    for _ in range(rounds):
        p = sigmoid(X @ b)
        g = X.T @ (p - t) + ridge * b
        H = (X * (p * (1 - p))[:, None]).T @ X + (ridge + 1e-9) * np.eye(len(b))
        step = np.linalg.solve(H, g)
        size = 1.0
        while size > 1e-6 and loss(b - size * step) > now:
            size /= 2
        b = b - size * step
        new = loss(b)
        if now - new < 1e-9 * max(1.0, abs(now)):
            break
        now = new
    return b


class Raw:
    def fit(self, p, y):
        return self

    def __call__(self, p):
        return np.asarray(p, float)

    def words(self) -> str:
        return "Nothing is changed."


class Platt:
    """A straight line on the log-odds: two numbers. The targets are smoothed a little, as Platt proposed."""

    def fit(self, p, y):
        yes, no = float(y.sum()), float(len(y) - y.sum())
        t = np.where(y == 1, (yes + 1) / (yes + 2), 1 / (no + 2))
        self.a, self.b = newton(np.column_stack([logit(p), np.ones(len(y))]), t, np.array([1.0, 0.0]))
        return self

    def __call__(self, p):
        return sigmoid(self.a * logit(p) + self.b)

    def words(self) -> str:
        return f"log-odds × {self.a:.2f} {'+' if self.b >= 0 else '−'} {abs(self.b):.2f}"


class Temperature:
    """Only the strength of the opinion changes: one number."""

    def fit(self, p, y):
        self.a = float(newton(logit(p)[:, None], y.astype(float), np.array([1.0]))[0])
        return self

    def __call__(self, p):
        return sigmoid(self.a * logit(p))

    def words(self) -> str:
        return f"log-odds × {self.a:.2f}"


class Beta:
    """Three numbers, so that the low and the high end can be bent differently."""

    def fit(self, p, y):
        p = clip(p)
        X = np.column_stack([np.log(p), -np.log(1 - p), np.ones(len(p))])
        y = y.astype(float)
        b = newton(X, y, np.array([1.0, 1.0, 0.0]))
        if min(b[0], b[1]) < 0:  # the curve must not go down: drop the side that would do that
            keep = 1 if b[0] < b[1] else 0
            c = newton(X[:, [keep, 2]], y, np.array([1.0, 0.0]))
            b = np.array([0.0, 0.0, c[1]])
            b[keep] = max(c[0], 0.0)
        self.c = b
        return self

    def __call__(self, p):
        p = clip(p)
        return sigmoid(self.c[0] * np.log(p) - self.c[1] * np.log(1 - p) + self.c[2])

    def words(self) -> str:
        return f"low end × {self.c[0]:.2f}, high end × {self.c[1]:.2f}, shift {self.c[2]:+.2f}"


class Isotonic:
    """Any rising staircase. Very flexible, so it needs many cases.

    A step of pure yes or pure no would promise 100% or 0%. Each end is held back to what its number of cases allows.
    """

    def fit(self, p, y):
        from sklearn.isotonic import IsotonicRegression

        p = np.asarray(p, float)
        m = IsotonicRegression(y_min=0, y_max=1, out_of_bounds="clip").fit(p, y)
        self.x, self.v = m.X_thresholds_.astype(float), m.y_thresholds_.astype(float)
        fitted = m.predict(p)
        none, sure = int((fitted <= 0).sum()), int((fitted >= 1).sum())
        self.low, self.high = 1 / (none + 2) if none else 0.0, 1 - 1 / (sure + 2) if sure else 1.0
        first, last = (self.v[self.v > 0].min() if (self.v > 0).any() else 0.5), (self.v[self.v < 1].max() if (self.v < 1).any() else 0.5)
        self.v = np.clip(self.v, min(self.low, first), max(self.high, last))
        self.steps = int(len(np.unique(np.round(self.v, 12))))
        return self

    def __call__(self, p):
        return np.interp(np.asarray(p, float), self.x, self.v)

    def words(self) -> str:
        return f"a staircase with {self.steps} levels"


MAKE = {"raw": Raw, "platt": Platt, "isotonic": Isotonic, "beta": Beta, "temperature": Temperature}


def fit(method: str, p: np.ndarray, y: np.ndarray):
    return MAKE[method]().fit(np.asarray(p, float), np.asarray(y))
