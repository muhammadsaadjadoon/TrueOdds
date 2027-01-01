"""Builds the three sample files in backend/samples.

python scripts/prepare_data.py complaints.parquet bank-additional-full.csv
"""

import sys
from pathlib import Path

import numpy as np
import pandas as pd

OUT = Path(__file__).resolve().parents[1] / "backend" / "samples"


def refunds(path: str) -> pd.DataFrame:
    """Complaints about banks. Everything here is known on the day the complaint is received."""
    d = pd.read_parquet(path).sample(80_000, random_state=5).sort_values("date_received", kind="stable")
    return pd.DataFrame(
        {
            "received": pd.to_datetime(d.date_received).dt.strftime("%Y-%m-%d"),
            "product": d.product_group.astype(str),
            "sub_product": d.sub_product.astype(object),
            "issue": d.issue.astype(object),
            "company": d.company.astype(str),
            "submitted_via": d.submitted_via.astype(str),
            "state": d.state.astype(object),
            "company_cases_30d": d.company_complaints_30d.astype(int),
            "company_refund_rate": d.company_payout_rate.round(4),
            "older_american": np.where(d.is_older_american, "Yes", "No"),
            "servicemember": np.where(d.is_servicemember, "Yes", "No"),
            "money_back": d.got_money_back.astype(str),
        }
    )


def deposits(path: str) -> pd.DataFrame:
    """Calls of a bank. The length of the call is left out, because it is only known when the call is over."""
    d = pd.read_csv(path, sep=";").drop(columns="duration")
    d.columns = [c.replace(".", "_") for c in d.columns]
    return d.rename(columns={"y": "subscribed"})


def scores(n: int = 30_000, seed: int = 21) -> tuple[pd.DataFrame, np.ndarray]:
    """Invented scores of an overconfident model. The true chance of every row is known."""
    r = np.random.default_rng(seed)
    region = r.choice(["North", "South", "East", "West"], n, p=[0.4, 0.3, 0.2, 0.1])
    z = r.normal(-0.9, 1.15, n)
    true = 1 / (1 + np.exp(-z))
    # too extreme everywhere, a little too high, and much too high in the West
    said = 1 / (1 + np.exp(-(2.1 * z + 0.45 + 1.1 * (region == "West") + r.normal(0, 0.15, n))))
    day = pd.Timestamp("2025-01-01") + pd.to_timedelta(np.sort(r.integers(0, 540, n)), unit="D")
    d = pd.DataFrame({"day": day.strftime("%Y-%m-%d"), "region": region, "channel": r.choice(["App", "Branch", "Phone"], n, p=[0.6, 0.25, 0.15]), "score": said.round(4)})
    d["repaid_late"] = np.where(r.random(n) < true, "Yes", "No")
    return d, true


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    for name, t in (("refunds", refunds(sys.argv[1])), ("deposits", deposits(sys.argv[2])), ("scores", scores()[0])):
        t.to_parquet(OUT / f"{name}.parquet", index=False, compression="zstd", compression_level=19)
        print(name, t.shape, f"{t.iloc[:, -1].str.lower().eq('yes').mean():.2%}", f"{(OUT / f'{name}.parquet').stat().st_size / 1e6:.2f} MB")
