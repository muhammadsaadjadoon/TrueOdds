import io
import time

import pandas as pd
import pytest
from fastapi.testclient import TestClient

from trueodds.api import app
from trueodds.config import SAMPLES

H = {"X-TrueOdds": "1"}
PASSWORD = "a-long-test-password"


@pytest.fixture()
def client():
    with TestClient(app, headers=H) as c:
        yield c


def project(c, sample="scores", name="Scores"):
    d = c.post(f"/api/datasets/sample/{sample}").json()
    s = d["suggested"]
    r = c.post("/api/projects", json={"dataset_id": d["id"], "name": f" {name} ", "target": s["target"], "yes": s["yes"], "time": s["time"], "score": s["score"]})
    assert r.status_code == 201, r.text
    p = r.json()
    for _ in range(900):
        p = c.get(f"/api/projects/{p['id']}").json()
        if p["status"] != "running":
            return p
        time.sleep(0.1)
    raise AssertionError("not finished")


@pytest.fixture(scope="module")
def ready():
    with TestClient(app, headers=H) as c:
        c.post("/api/auth/guest")
        p = project(c)
        assert p["status"] == "done" and p["name"] == "Scores", p["step"]
        yield c, p


def account(c, email):
    r = c.post("/api/auth/register", json={"name": "Test", "email": email, "password": PASSWORD})
    assert r.status_code == 201, r.text


def test_accounts(client):
    account(client, "A@Example.com")
    assert client.post("/api/auth/register", json={"name": "B", "email": "a@example.com", "password": PASSWORD}).status_code == 409
    client.post("/api/auth/logout")
    assert client.get("/api/me").json()["user"] is None and client.get("/api/overview").status_code == 401
    assert client.post("/api/auth/login", json={"email": "a@example.com", "password": "wrong"}).status_code == 401
    assert client.post("/api/auth/login", json={"email": "a@example.com", "password": PASSWORD}).status_code == 200
    assert client.post("/api/me/password", json={"current": PASSWORD, "new": PASSWORD + "2"}).status_code == 204
    assert client.patch("/api/me", json={"name": " Saad "}).json()["user"]["name"] == "Saad"
    assert client.post("/api/me/delete", json={"password": "no"}).status_code == 422
    assert client.post("/api/me/delete", json={"password": PASSWORD + "2"}).status_code == 204


def test_sign_in_is_slowed_down(client):
    codes = [client.post("/api/auth/login", json={"email": "x@example.com", "password": "n"}).status_code for _ in range(10)]
    assert codes[:8] == [401] * 8 and codes[-1] == 429


def test_other_websites_cannot_send_changes(client):
    assert client.post("/api/auth/guest", headers={"X-TrueOdds": ""}).status_code == 403


def test_bad_setup_is_refused_at_once(client):
    client.post("/api/auth/guest")
    d = client.post("/api/datasets/sample/scores").json()
    for change in ({"target": "region"}, {"yes": "x"}, {"score": "region"}):
        assert client.post("/api/projects", json={"dataset_id": d["id"], "name": "x", "target": "repaid_late", "yes": "Yes", "score": "score", **change}).status_code == 422
    assert client.get("/api/projects").json() == []


def test_result_and_notice(ready):
    c, p = ready
    s = p["summary"]
    assert s["after"] < 0.02 < s["before"] and len(s["curve_after"]) > 8 and p["method"] == s["pick"].split("-")[1]
    n = c.get("/api/notices").json()
    assert n[-1]["kind"] == "done" and not n[-1]["seen"]
    c.post("/api/notices/seen")
    assert all(x["seen"] for x in c.get("/api/notices").json())


def test_predictions_outcomes_and_monitor(ready):
    c, p = ready
    c.patch(f"/api/projects/{p['id']}", json={"method": "raw"})
    bad = c.post(f"/api/projects/{p['id']}/example").json()
    assert bad["known"] == 0 and bad["state"] == "waiting" and bad["rows"] == 500
    shown = c.get(f"/api/batches/{bad['id']}").json()
    assert shown["can_arrive"] and shown["rows_shown"][0]["outcome"] is None and "repaid_late" not in shown["rows_shown"][0]["values"]
    c.patch(f"/api/projects/{p['id']}", json={"method": "platt"})
    good = c.post(f"/api/projects/{p['id']}/example").json()
    after = c.post(f"/api/batches/{good['id']}/arrive").json()
    assert after["known"] == 500 and after["state"] == "fits" and after["said"] == pytest.approx(after["real"], abs=0.06)
    c.post(f"/api/batches/{bad['id']}/arrive")
    w = c.get(f"/api/projects/{p['id']}/watch").json()
    assert w["all"]["known"] == 1000 and len(w["series"]) == 2 and w["errors"]["chance"] < w["errors"]["raw"] and len(w["curves"]["raw"]) >= 5
    top = c.get(f"/api/batches/{good['id']}", params={"sort": "high", "take": 5}).json()["rows_shown"]
    assert [x["chance"] for x in top] == sorted((x["chance"] for x in top), reverse=True)


def test_wrong_promises_raise_an_alarm(ready):
    c, p = ready
    d = pd.DataFrame({"score": [0.5] * 400, "region": "North", "repaid_late": ["Yes"] * 380 + ["No"] * 20})
    b = c.post(f"/api/projects/{p['id']}/predict", files={"file": ("odd.csv", io.BytesIO(d.to_csv(index=False).encode()))}).json()
    assert b["known"] == 400 and b["state"] == "low"
    assert any(n["kind"] == "alarm" and "too low" in n["text"] for n in c.get("/api/notices").json())
    assert c.get("/api/overview").json()["alarms"] == 1
    assert c.delete(f"/api/batches/{b['id']}").status_code == 204


def test_outcomes_by_file(ready):
    c, p = ready
    d = pd.read_parquet(SAMPLES / "scores.parquet").head(50)
    b = c.post(f"/api/projects/{p['id']}/predict", files={"file": ("new.csv", io.BytesIO(d.drop(columns="repaid_late").to_csv(index=False).encode()))}).json()
    assert b["known"] == 0
    t = pd.read_csv(io.StringIO(c.get(f"/api/batches/{b['id']}/predictions.csv").text))
    assert len(t) == 50 and t.repaid_late.isna().all()
    t["repaid_late"] = d.repaid_late.to_numpy()
    up = lambda t: c.post(f"/api/batches/{b['id']}/outcomes", files={"file": ("o.csv", io.BytesIO(t.to_csv(index=False).encode()))})  # noqa: E731
    r = up(t[["id", "repaid_late"]])
    assert r.json()["added"] == 50 and r.json()["real"] == pytest.approx((d.repaid_late == "Yes").mean())
    assert up(t[["id", "repaid_late"]].assign(id=999999)).status_code == 422 and up(t[["repaid_late"]]).status_code == 422
    bad = d.assign(score=7.0)
    assert c.post(f"/api/projects/{p['id']}/predict", files={"file": ("x.csv", io.BytesIO(bad.to_csv(index=False).encode()))}).status_code == 422


def test_form_and_program(ready):
    c, p = ready
    assert [f["name"] for f in c.get(f"/api/projects/{p['id']}/form").json()] == ["score"]
    one = c.post(f"/api/projects/{p['id']}/one", json={"values": {"score": 0.95}}).json()
    assert one["raw"] == 0.95 and one["chance"] < 0.85 and set(one["all"]) == {"raw", "platt", "isotonic", "beta", "temperature"}
    key = c.post("/api/me/key").json()["key"]
    url = f"/api/v1/projects/{p['id']}/predict"
    with TestClient(app) as program:
        assert program.post(url, json={"cases": [{"score": 0.5}]}).status_code == 401
        r = program.post(url, json={"cases": [{"score": 0.5}, {"score": 0.9}]}, headers={"Authorization": f"Bearer {key}"}).json()
        assert [x["raw"] for x in r["results"]] == [0.5, 0.9] and r["results"][0]["chance"] < r["results"][1]["chance"]
        c.delete("/api/me/key")
        assert program.post(url, json={"cases": [{"score": 0.5}]}, headers={"Authorization": f"Bearer {key}"}).status_code == 401


def test_training_project_end_to_end(client):
    client.post("/api/auth/guest")
    p = project(client, "deposits", "Deposits")
    assert p["status"] == "done" and len(p["result"]["rows"]) == 20
    form = client.get(f"/api/projects/{p['id']}/form").json()
    r = client.post(f"/api/projects/{p['id']}/one", json={"values": {f["name"]: f["value"] for f in form}}).json()
    assert 0 <= r["chance"] <= 1
    compile(client.get(f"/api/projects/{p['id']}/repair.py").text, "repair.py", "exec")
    assert client.get(f"/api/projects/{p['id']}/data.csv").status_code == 200
    account(client, "keep@example.com")
    assert len(client.get("/api/projects").json()) == 1
    assert client.delete(f"/api/projects/{p['id']}").status_code == 204 and client.get("/api/projects").json() == []


def test_people_only_see_their_own_work(ready, client):
    c, p = ready
    b = c.post(f"/api/projects/{p['id']}/example").json()["id"]
    client.post("/api/auth/guest")
    for path in ("", "/watch", "/form", "/repair.py", "/data.csv"):
        assert client.get(f"/api/projects/{p['id']}{path}").status_code == 404
    assert client.get(f"/api/batches/{b}").status_code == 404 and client.get(f"/api/batches/{b}/predictions.csv").status_code == 404
    assert client.post(f"/api/batches/{b}/arrive").status_code == 404 and client.delete(f"/api/batches/{b}").status_code == 404
    assert client.get("/api/batches").json() == [] and client.get("/api/notices").json() == [] and client.get("/api/nothing").status_code == 404
