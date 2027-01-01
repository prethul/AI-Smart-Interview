import os
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from uuid import uuid4

import psycopg
import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient
from pydantic import ValidationError

# Use a unique disposable database on the loopback demo cluster.
name = "test_" + uuid4().hex
root = "postgresql://mate@127.0.0.1:55439/"
os.environ.update(
    LOCAL_DEMO="true", DATABASE_URL=root + name, DAILY_INTERVIEW_LIMIT="10"
)
from app import account, ai, fixtures, reports, sessions, worker
from app.core import db
from app.main import app

client = TestClient(app)


@pytest.fixture(scope="module", autouse=True)
def setup():
    with psycopg.connect(root + "postgres", autocommit=True) as c:
        c.execute("create database " + name)
    try:
        with psycopg.connect(root + name, autocommit=True) as c:
            c.execute(Path("../database/migrations/001.sql").read_text())
        import runpy

        runpy.run_path("../database/seed/bank.py", run_name="__main__")
        yield
    finally:
        with psycopg.connect(root + "postgres", autocommit=True) as c:
            c.execute("drop database " + name)


def user(n):
    return account.account({"id": str(uuid4()), "email": str(n) + "@example.test"})


def setup_data(**kw):
    return sessions.Setup(
        request_id=uuid4(),
        job_role="Frontend Developer",
        experience_level="Junior",
        interview_type="Technical",
        difficulty="Mixed",
        language="English",
        personality="Friendly",
        consent=True,
        **kw,
    )


def begin(u):
    return sessions.create(setup_data(), u)


def parallel(fn, items):
    with ThreadPoolExecutor(max_workers=8) as pool:
        return list(pool.map(fn, items))


def test_verified():
    assert client.get("/api/me").status_code == 401
    for _ in range(2):
        r = client.get("/api/me", headers={"Authorization": "Bearer demo-1"})
        assert r.json()["wallet"]["balance"] == 200
    assert client.get("/openapi.json").status_code == 200


def test_capacity():
    users = [user(n) for n in range(6)]
    rows = parallel(begin, users[:5])
    assert all(r["status"] == "ready" for r in rows)
    active = parallel(lambda p: sessions.start(p[0]["id"], p[1]), zip(rows, users))
    assert all(r["status"] == "active" for r in active)
    q = begin(users[5])
    assert q["position"] == 1
    assert account.credits(users[5])["reserved_credits"] == 0
    for u, r in zip(users, active):
        sessions.complete(r["id"], u)
    for _ in range(5):
        assert worker.work(fixtures.generate)
    assert sessions.status(q["id"], users[5])["status"] == "ready"
    sessions.cancel(q["id"], users[5])
    with db() as d:
        assert d.val("select count(*) from api_usage_logs") == 5


def test_billing_reports():
    u = user(10)
    for n in range(4):
        s = setup_data()
        ids = parallel(lambda _: sessions.create(s, u)["id"], range(4))
        assert len(set(ids)) == 1
        i = ids[0]
        starts = parallel(lambda _: sessions.start(i, u), range(4))
        assert len(set(x["expires_at"] for x in starts)) == 1
        r = starts[0]
        for _ in range(5):
            r = sessions.answer(
                i,
                sessions.Answer(
                    question_id=r["question"]["id"], answer_text="বাংলা ভাষায় সাক্ষাৎকার"
                ),
                u,
            )
        assert worker.work()
        assert account.credits(u)["balance"] == 150 - n * 50
    with pytest.raises(HTTPException):
        begin(u)
    with pytest.raises(HTTPException):
        reports.report(i, user(11))
    with db() as d:
        before = d.val("select count(*) from api_usage_logs")
    for _ in range(2):
        assert reports.download(i, u).body.startswith(b"%PDF")
    with db() as d:
        assert before == d.val("select count(*) from api_usage_logs")
    for mode in ("expired", "revoked"):
        token = reports.share(i, reports.Share(days=1), u)["token"]
        assert reports.shared(token)["questions"] == []
        with db() as d:
            id = d.val(
                "select id from report_shares where token_hash=%s",
                reports.digest(token),
            )
        if mode == "expired":
            with db() as d:
                d.run("update report_shares set expires_at=now() where id=%s", id)
        else:
            reports.revoke(id, u)
        with pytest.raises(HTTPException):
            reports.shared(token)


def test_failure():
    u = user(12)

    def broken(*args):
        raise ValueError()

    i = sessions.create(setup_data(context="resume skills"), u)["id"]
    worker.work(broken)
    assert account.credits(u)["available"] == 200
    i = sessions.create(setup_data(context="resume skills"), u)["id"]
    worker.work()
    sessions.start(i, u)
    sessions.complete(i, u)
    worker.work(broken)
    with db() as d:
        sessions.fail(d, d.one("select * from interviews where id=%s", i))
        assert (
            d.val("select count(*) from api_usage_logs where interview_id=%s", i) == 2
        )
    assert account.credits(u)["balance"] == 200


def test_quota(monkeypatch):
    u = user(13)
    i = begin(u)["id"]
    r = sessions.start(i, u)
    sessions.answer(
        i, sessions.Answer(question_id=r["question"]["id"], answer_text="keep"), u
    )
    sessions.complete(i, u)
    with monkeypatch.context() as m:
        m.setattr(worker, "quota", lambda *a: dict(errors=0, remaining=0))
        assert not worker.work()
    with db() as d:
        assert (
            d.val("select answer_text from interview_answers where interview_id=%s", i)
            == "keep"
        )
        d.run("update ai_jobs set scheduled_at=now() where interview_id=%s", i)
    assert worker.work()
    with pytest.raises(ValidationError):
        ai.Analysis(
            score=120,
            feedback="x",
            correct_concepts=[],
            missing_concepts=[],
            suggested_answer="x",
            tips="x",
        )


def test_daily(monkeypatch):
    monkeypatch.setenv("DAILY_INTERVIEW_LIMIT", "1")
    u = user(15)
    i = begin(u)["id"]
    sessions.start(i, u)
    sessions.cancel(i, u)
    with pytest.raises(HTTPException):
        begin(u)
    with db() as d:
        d.run("update interviews set started_at=now()-interval '1 day' where id=%s", i)
    sessions.cancel(begin(u)["id"], u)
