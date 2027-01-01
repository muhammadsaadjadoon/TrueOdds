"""HTTP API and hosting for the web app."""

from __future__ import annotations

import base64
import binascii
import csv
import io
import re
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Annotated, Literal

import pandas as pd
from fastapi import Depends, FastAPI, File, HTTPException, Request, Response, UploadFile
from fastapi.responses import FileResponse, JSONResponse, PlainTextResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, EmailStr, Field, field_validator
from sqlalchemy import func, select, update

from . import __version__, jobs, live
from .config import FRONTEND_DIST, MAX_UPLOAD_MB, SAMPLES
from .db import Batch, Dataset, Login, Notice, Prediction, Project, User
from .engine.codegen import write_script
from .engine.data import DataError, describe, read_table, split, tidy
from .security import Db, KeyUser, Me, check_password, cleared, failed, hash_password, new_key, optional_user, same_site, sign_in, sign_out, slow_down

SAMPLE_INFO = {
    "refunds": {
        "title": "Refund chances",
        "about": "Will the bank give money back?",
        "text": "Four models are trained on real complaints and checked on newer ones.",
        "rows": 80_000,
        "source": "Real, Consumer Financial Protection Bureau",
        "mode": "table",
    },
    "deposits": {
        "title": "Deposit campaign",
        "about": "Will the customer open a deposit?",
        "text": "Real calls of a bank in Portugal. Some models need a repair, some do not.",
        "rows": 41_188,
        "source": "Real, UCI Machine Learning Repository",
        "mode": "table",
    },
    "scores": {
        "title": "Overconfident scores",
        "about": "Will the loan be repaid late?",
        "text": "Finished scores of a model that exaggerates. One region hides a second problem.",
        "rows": 30_000,
        "source": "Invented, so the truth is known",
        "mode": "scores",
    },
}


@asynccontextmanager
async def lifespan(_: FastAPI):
    jobs.tidy_up()
    jobs.open_pool()
    yield
    jobs.close_pool()


app = FastAPI(title="TrueOdds API", version=__version__, lifespan=lifespan, dependencies=[Depends(same_site)])


@app.exception_handler(DataError)
def data_error(_: Request, e: DataError) -> JSONResponse:
    return JSONResponse({"detail": str(e)}, 422)


# Accounts ------------------------------------------------------------------

Name = Annotated[str, Field(min_length=1, max_length=80)]
Password = Annotated[str, Field(min_length=8, max_length=200)]


class Clean(BaseModel):
    @field_validator("name", "role", mode="before", check_fields=False)
    @classmethod
    def trim(cls, v: object) -> object:
        return v.strip() if isinstance(v, str) else v


class Register(Clean):
    name: Name
    email: EmailStr
    password: Password


class SignIn(BaseModel):
    email: Annotated[str, Field(max_length=254)]
    password: Annotated[str, Field(max_length=200)]


class ProfileChange(Clean):
    name: Name | None = None
    role: Annotated[str, Field(max_length=80)] | None = None
    avatar: Annotated[str, Field(max_length=700_000)] | None = None


class PasswordChange(BaseModel):
    current: Annotated[str, Field(max_length=200)]
    new: Password


class Confirm(BaseModel):
    password: Annotated[str, Field(max_length=200)] = ""


def me_view(u: User) -> dict:
    return {"id": u.id, "name": u.name, "email": u.email, "role": u.role, "avatar": u.avatar, "guest": u.is_guest, "key": u.key_end, "since": u.created.isoformat() + "Z"}


@app.get("/api/me")
def me(user: Annotated[User | None, Depends(optional_user)]) -> dict:
    return {"user": me_view(user) if user else None}


@app.post("/api/auth/register", status_code=201)
def register(body: Register, response: Response, db: Db, user: Annotated[User | None, Depends(optional_user)]) -> dict:
    """Create an account. A guest keeps their work: the guest becomes the account."""
    email = body.email.lower()
    if db.scalar(select(User.id).where(User.email == email)):
        raise HTTPException(409, "An account with this email already exists. Sign in instead.")
    if user and user.is_guest:
        user.name, user.email, user.password, user.is_guest = body.name, email, hash_password(body.password), False
        db.commit()
        return {"user": me_view(user)}
    user = User(name=body.name, email=email, password=hash_password(body.password))
    db.add(user)
    db.commit()
    sign_in(db, user, response)
    return {"user": me_view(user)}


@app.post("/api/auth/login")
def login(body: SignIn, response: Response, db: Db) -> dict:
    email = body.email.strip().lower()
    slow_down(email)
    user = db.scalar(select(User).where(User.email == email))
    if not check_password(body.password, user.password if user else None):
        failed(email)
        raise HTTPException(401, "Email or password is not correct.")
    cleared(email)
    sign_in(db, user, response)
    return {"user": me_view(user)}


@app.post("/api/auth/guest", status_code=201)
def guest(response: Response, db: Db) -> dict:
    user = User(name="Guest", is_guest=True)
    db.add(user)
    db.commit()
    sign_in(db, user, response)
    return {"user": me_view(user)}


@app.post("/api/auth/logout", status_code=204)
def logout(request: Request, response: Response, db: Db) -> None:
    sign_out(db, request, response)


@app.patch("/api/me")
def change_profile(body: ProfileChange, user: Me, db: Db) -> dict:
    if body.name is not None:
        user.name = body.name
    if body.role is not None:
        user.role = body.role
    if body.avatar is not None:
        user.avatar = _picture(body.avatar) if body.avatar else None
    db.commit()
    return {"user": me_view(user)}


def _picture(url: str) -> str:
    m = re.fullmatch(r"data:image/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)", url)
    try:
        raw = base64.b64decode(m[2], validate=True) if m else b""
    except binascii.Error:
        raw = b""
    start = {b"\x89PNG": "png", b"\xff\xd8\xff": "jpeg", b"RIFF": "webp"}
    if not m or not any(raw.startswith(k) and v == m[1] for k, v in start.items()):
        raise HTTPException(422, "Choose a PNG, JPG or WebP picture.")
    return url


@app.post("/api/me/password", status_code=204)
def change_password(body: PasswordChange, user: Me, db: Db, request: Request, response: Response) -> None:
    """Change the password and sign out every other device."""
    key = f"password:{user.id}"
    slow_down(key)
    if not check_password(body.current, user.password):
        failed(key)
        raise HTTPException(422, "The current password is not correct.")
    user.password = hash_password(body.new)
    db.query(Login).filter(Login.user_id == user.id).delete()
    db.commit()
    sign_in(db, user, response)


@app.post("/api/me/delete", status_code=204)
def delete_account(body: Confirm, user: Me, db: Db, response: Response) -> None:
    key = f"password:{user.id}"
    slow_down(key)
    if not user.is_guest and not check_password(body.password, user.password):
        failed(key)
        raise HTTPException(422, "The password is not correct.")
    for d in db.scalars(select(Dataset.id).where(Dataset.user_id == user.id)):
        jobs.drop_dataset(d)
    for p in db.scalars(select(Project.id).where(Project.user_id == user.id)):
        jobs.drop_model(p)
    db.delete(user)
    db.commit()
    response.delete_cookie("trueodds_session", path="/")


@app.post("/api/me/key")
def make_key(user: Me, db: Db) -> dict:
    """The key is shown once. Only its hash is stored, and an older key stops working."""
    key, user.key_hash = new_key()
    user.key_end = key[-4:]
    db.commit()
    return {"key": key, "user": me_view(user)}


@app.delete("/api/me/key")
def drop_key(user: Me, db: Db) -> dict:
    user.key_hash = user.key_end = None
    db.commit()
    return {"user": me_view(user)}


# Data ----------------------------------------------------------------------


def _upload(file: UploadFile) -> tuple[str, bytes]:
    raw = file.file.read(MAX_UPLOAD_MB * 1024 * 1024 + 1)
    if len(raw) > MAX_UPLOAD_MB * 1024 * 1024:
        raise HTTPException(413, f"The file is larger than {MAX_UPLOAD_MB} MB. Keep the newest rows.")
    return Path(file.filename or "data.csv").name[:200], raw


def _store(db: Db, user: User, name: str, d: pd.DataFrame) -> dict:
    if len(d) < 600:
        raise DataError(f"The file has {len(d)} rows. At least 600 are needed.")
    info = describe(d)
    row = Dataset(id=jobs.new_id(), user_id=user.id, name=name, rows=len(d), info=info)
    d.to_parquet(jobs.file_of(row.id), index=False)
    db.add(row)
    db.commit()
    return {"id": row.id, "name": row.name, **info}


@app.get("/api/samples")
def samples() -> list[dict]:
    return [{"id": k, **v} for k, v in SAMPLE_INFO.items()]


@app.post("/api/datasets/sample/{name}", status_code=201)
def use_sample(name: Literal["refunds", "deposits", "scores"], user: Me, db: Db) -> dict:
    return _store(db, user, f"{name}.parquet", tidy(pd.read_parquet(SAMPLES / f"{name}.parquet")))


@app.post("/api/datasets", status_code=201)
def upload(file: Annotated[UploadFile, File()], user: Me, db: Db) -> dict:
    name, raw = _upload(file)
    return _store(db, user, name, read_table(name, raw))


# Projects ------------------------------------------------------------------


class NewProject(Clean):
    dataset_id: str
    name: Annotated[str, Field(min_length=1, max_length=120)]
    target: str
    yes: str
    time: str | None = None
    score: str | None = None
    leave: Annotated[list[str], Field(max_length=200)] = []


class ProjectChange(Clean):
    name: Annotated[str, Field(min_length=1, max_length=120)] | None = None
    method: Literal["raw", "platt", "isotonic", "beta", "temperature"] | None = None


def _own(db: Db, user: User, project_id: str) -> Project:
    a = db.get(Project, project_id)
    if not a or a.user_id != user.id:
        raise HTTPException(404, "This project does not exist.")
    return a


def _done(db: Db, user: User, project_id: str) -> Project:
    a = _own(db, user, project_id)
    if a.status != "done":
        raise HTTPException(409, "The study of this project is not finished.")
    return a


def _card(a: Project, file: str, n: dict) -> dict:
    return {
        "id": a.id,
        "name": a.name,
        "file": file,
        "status": a.status,
        "progress": a.progress,
        "step": a.step,
        "summary": a.summary,
        "method": a.method,
        "live": n,
        "created": a.created.isoformat() + "Z",
    }


def _one(db: Db, a: Project) -> dict:
    return _card(a, db.get(Dataset, a.dataset_id).name, live.numbers(db, [a])[a.id])


@app.post("/api/projects", status_code=201)
def new_project(body: NewProject, user: Me, db: Db) -> dict:
    d = db.get(Dataset, body.dataset_id)
    if not d or d.user_id != user.id:
        raise HTTPException(404, "Upload the file again. It is no longer here.")
    setup = {"target": body.target, "yes": body.yes, "time": body.time or None, "score": body.score or None, "leave": body.leave}
    split(jobs.load(d.id), **setup)  # problems in the setup are reported at once, before the long run starts
    a = Project(id=jobs.new_id(), user_id=user.id, dataset_id=d.id, name=body.name, setup=setup)
    db.add(a)
    db.commit()
    jobs.start(a.id)
    return _one(db, a)


def _all(db: Db, user: User) -> list[dict]:
    found = db.execute(select(Project, Dataset.name).join(Dataset, Dataset.id == Project.dataset_id).where(Project.user_id == user.id).order_by(Project.created.desc())).all()
    n = live.numbers(db, [a for a, _ in found])
    return [_card(a, f, n[a.id]) for a, f in found]


@app.get("/api/projects")
def projects(user: Me, db: Db) -> list[dict]:
    return _all(db, user)


@app.get("/api/projects/{project_id}")
def project(project_id: str, user: Me, db: Db) -> dict:
    a = _own(db, user, project_id)
    return {**_one(db, a), "setup": a.setup, "result": a.result if a.status == "done" else None}


@app.patch("/api/projects/{project_id}")
def change_project(project_id: str, body: ProjectChange, user: Me, db: Db) -> dict:
    a = _own(db, user, project_id)
    if body.name is not None:
        a.name = body.name
    if body.method is not None:
        a = _done(db, user, project_id)
        a.method = body.method
    db.commit()
    return _one(db, a)


@app.post("/api/projects/{project_id}/rerun")
def rerun(project_id: str, user: Me, db: Db) -> dict:
    a = _own(db, user, project_id)
    if a.status == "running":
        raise HTTPException(409, "This study is already running.")
    a.status, a.progress, a.step = "running", 0, "Waiting to start"
    db.commit()
    jobs.start(a.id)
    return _one(db, a)


@app.delete("/api/projects/{project_id}", status_code=204)
def delete_project(project_id: str, user: Me, db: Db) -> None:
    a = _own(db, user, project_id)
    dataset_id = a.dataset_id
    db.delete(a)
    db.flush()
    jobs.drop_model(project_id)
    if not db.scalar(select(func.count()).select_from(Project).where(Project.dataset_id == dataset_id)):
        db.delete(db.get(Dataset, dataset_id))
        jobs.drop_dataset(dataset_id)
    db.commit()


def _file(text: str, name: str, kind: str) -> PlainTextResponse:
    safe = re.sub(r"[^A-Za-z0-9_.-]+", "_", name).strip("_") or "file"
    return PlainTextResponse(text, media_type=kind, headers={"Content-Disposition": f'attachment; filename="{safe}"'})


@app.get("/api/projects/{project_id}/repair.py")
def script(project_id: str, user: Me, db: Db) -> PlainTextResponse:
    a = _done(db, user, project_id)
    k, _ = jobs.kept(a.id)
    e = k.encoder
    text = write_script(a.result, a.method, [n[0] for n in e.numbers] if e else [], [t[0] for t in e.texts] if e else [], k.scale, db.get(Dataset, a.dataset_id).name)
    return _file(text, "repair.py", "text/x-python; charset=utf-8")


@app.get("/api/projects/{project_id}/data.csv")
def data_csv(project_id: str, user: Me, db: Db) -> PlainTextResponse:
    a = _own(db, user, project_id)
    return _file(jobs.load(a.dataset_id).to_csv(index=False), f"{a.name}.csv", "text/csv; charset=utf-8")


# New cases -----------------------------------------------------------------


def _batch(b: Batch, project: str = "") -> dict:
    v = live.verdict([b])
    return {
        "id": b.id, "project_id": b.project_id, "project": project, "source": b.source, "name": b.name, "method": b.method, "rows": b.rows, "mean_raw": b.mean_raw, "mean": b.mean,
        "known": b.known, "real": v["real"], "said": v["said"], "state": v["state"], "created": b.created.isoformat() + "Z",
    }  # fmt: skip


def _own_batch(db: Db, user: User, batch_id: int) -> tuple[Batch, Project]:
    b = db.get(Batch, batch_id)
    if not b:
        raise HTTPException(404, "This delivery does not exist.")
    return b, _own(db, user, b.project_id)


@app.get("/api/batches")
def batches(user: Me, db: Db, project: str | None = None, take: int = 50) -> list[dict]:
    q = select(Batch, Project.name).join(Project, Project.id == Batch.project_id).where(Project.user_id == user.id)
    if project:
        q = q.where(Batch.project_id == project)
    return [_batch(b, n) for b, n in db.execute(q.order_by(Batch.id.desc()).limit(min(max(1, take), 200)))]


@app.get("/api/batches/{batch_id}")
def batch(batch_id: int, user: Me, db: Db, skip: int = 0, take: int = 50, sort: Literal["row", "high", "low"] = "row") -> dict:
    b, a = _own_batch(db, user, batch_id)
    order = {"row": Prediction.row, "high": Prediction.chance.desc(), "low": Prediction.chance}[sort]
    found = db.scalars(select(Prediction).where(Prediction.batch_id == b.id).order_by(order, Prediction.id).offset(max(0, skip)).limit(min(max(1, take), 200)))
    waiting = db.scalar(select(func.count()).select_from(Prediction).where(Prediction.batch_id == b.id, Prediction.outcome.is_(None), Prediction.later.is_not(None)))
    return {
        **_batch(b, a.name),
        "can_arrive": bool(waiting),
        "target": a.setup["target"],
        "rows_shown": [{"id": p.id, "row": p.row, "values": p.values, "raw": p.raw, "chance": p.chance, "outcome": p.outcome} for p in found],
    }


@app.delete("/api/batches/{batch_id}", status_code=204)
def delete_batch(batch_id: int, user: Me, db: Db) -> None:
    b, _ = _own_batch(db, user, batch_id)
    db.delete(b)
    db.commit()


@app.post("/api/projects/{project_id}/predict", status_code=201)
def predict_file(project_id: str, file: Annotated[UploadFile, File()], user: Me, db: Db) -> dict:
    a = _done(db, user, project_id)
    name, raw = _upload(file)
    return _batch(live.predict(db, a, read_table(name, raw), "file", name)[0], a.name)


@app.post("/api/projects/{project_id}/example", status_code=201)
def predict_example(project_id: str, user: Me, db: Db) -> dict:
    a = _done(db, user, project_id)
    return _batch(live.example(db, a), a.name)


@app.get("/api/projects/{project_id}/form")
def form(project_id: str, user: Me, db: Db) -> list[dict]:
    return live.form(_done(db, user, project_id))


class OneCase(BaseModel):
    values: Annotated[dict[str, str | float | None], Field(max_length=200)]


@app.post("/api/projects/{project_id}/one")
def predict_one(project_id: str, body: OneCase, user: Me, db: Db) -> dict:
    """One case from the form. Nothing is stored."""
    a = _done(db, user, project_id)
    k, _ = jobs.kept(a.id)
    d = tidy(pd.DataFrame([body.values]))
    for c in k.encoder.columns if k.encoder else []:
        if c not in d:
            d[c] = None
    raw = k.raw(d)
    return {"raw": float(raw[0]), "chance": float(k.repair[a.method](raw)[0]), "all": {m: float(r(raw)[0]) for m, r in k.repair.items()}}


class Cases(BaseModel):
    cases: Annotated[list[dict[str, str | float | bool | None]], Field(min_length=1, max_length=5000)]


@app.post("/api/v1/projects/{project_id}/predict")
def predict_api(project_id: str, body: Cases, user: KeyUser, db: Db) -> dict:
    """For other programs: send cases, get honest chances back. They also enter the log."""
    a = _done(db, user, project_id)
    b, raw, p = live.predict(db, a, tidy(pd.DataFrame(body.cases)), "api", "From the API")
    ids = list(db.scalars(select(Prediction.id).where(Prediction.batch_id == b.id).order_by(Prediction.row)))
    return {"batch": b.id, "method": a.method, "results": [{"id": i, "raw": round(float(r), 6), "chance": round(float(c), 6)} for i, r, c in zip(ids, raw, p)]}


@app.post("/api/batches/{batch_id}/arrive")
def arrive(batch_id: int, user: Me, db: Db) -> dict:
    """The outcomes of example cases arrive."""
    b, a = _own_batch(db, user, batch_id)
    live.arrive(db, a, b)
    return _batch(b, a.name)


@app.post("/api/batches/{batch_id}/outcomes")
def add_outcomes(batch_id: int, file: Annotated[UploadFile, File()], user: Me, db: Db) -> dict:
    b, a = _own_batch(db, user, batch_id)
    n = live.outcomes(db, a, b, read_table(*_upload(file)))
    return {**_batch(b, a.name), "added": n}


def _safe_cell(v: object) -> object:
    """Text that starts like a formula would be run by Excel."""
    return "'" + v if isinstance(v, str) and v[:1] in "=+-@" else v


@app.get("/api/batches/{batch_id}/predictions.csv")
def predictions_csv(batch_id: int, user: Me, db: Db) -> PlainTextResponse:
    b, a = _own_batch(db, user, batch_id)
    found = list(db.scalars(select(Prediction).where(Prediction.batch_id == b.id).order_by(Prediction.row)))
    columns = [c for c in found[0].values if c not in ("id", "raw_score", "chance", a.setup["target"])] if found else []
    out = io.StringIO()
    w = csv.writer(out, lineterminator="\n")
    w.writerow(["id", *columns, "raw_score", "chance", a.setup["target"]])
    other = "No" if a.setup["yes"] != "No" else "Yes"
    for p in found:
        w.writerow([p.id, *(_safe_cell(p.values.get(c)) for c in columns), round(p.raw, 6), round(p.chance, 6), "" if p.outcome is None else a.setup["yes"] if p.outcome else other])
    return _file(out.getvalue(), f"{a.name}_{b.id}.csv", "text/csv; charset=utf-8")


@app.get("/api/projects/{project_id}/watch")
def watch(project_id: str, user: Me, db: Db) -> dict:
    return live.watch(db, _done(db, user, project_id))


# Dashboard and notices -----------------------------------------------------


@app.get("/api/overview")
def overview(user: Me, db: Db) -> dict:
    cards = _all(db, user)
    ready = [p for p in cards if p["status"] == "done"]
    mean = lambda k: sum(p["summary"][k] for p in ready) / len(ready) if ready else None  # noqa: E731
    return {
        "projects": cards, "before": mean("before"), "after": mean("after"), "predictions": sum(p["live"]["predictions"] for p in cards), "known": sum(p["live"]["known"] for p in cards),
        "alarms": sum(p["live"]["state"] in ("high", "low") for p in cards), "batches": batches(user, db, take=6),
    }  # fmt: skip


@app.get("/api/notices")
def notices(user: Me, db: Db) -> list[dict]:
    q = select(Notice, Project.name).outerjoin(Project, Project.id == Notice.project_id).where(Notice.user_id == user.id).order_by(Notice.id.desc()).limit(30)
    return [{"id": n.id, "project_id": n.project_id, "project": name, "kind": n.kind, "text": n.text, "seen": n.seen, "created": n.created.isoformat() + "Z"} for n, name in db.execute(q)]


@app.post("/api/notices/seen", status_code=204)
def seen(user: Me, db: Db) -> None:
    db.execute(update(Notice).where(Notice.user_id == user.id).values(seen=True))
    db.commit()


@app.get("/api/health")
def health() -> dict:
    return {"status": "ok", "version": __version__}


@app.api_route("/api/{path:path}", methods=["GET", "POST", "PUT", "PATCH", "DELETE"], include_in_schema=False)
def no_such_api(path: str) -> None:
    raise HTTPException(404, "Not found")


if FRONTEND_DIST.exists():
    app.mount("/assets", StaticFiles(directory=FRONTEND_DIST / "assets"), name="assets")

    @app.get("/{path:path}", include_in_schema=False)
    def web_app(path: str) -> FileResponse:
        """Unknown paths open the app, so page links work."""
        f = (FRONTEND_DIST / path).resolve()
        inside = f.is_file() and FRONTEND_DIST.resolve() in f.parents
        return FileResponse(f if inside else FRONTEND_DIST / "index.html")
