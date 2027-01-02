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
    LOCAL_DEMO="true",
    DEMO_DATABASE_URL=root + name,
    DATABASE_URL=root + name,  # Mock provider tests temporarily disable demo mode.
    DAILY_INTERVIEW_LIMIT="10",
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
            for migration in sorted(Path("../database/migrations").glob("*.sql")):
                c.execute(migration.read_text(encoding="utf8"))
        import runpy

        runpy.run_path("../database/seed/bank.py", run_name="__main__")
        yield
    finally:
        with psycopg.connect(root + "postgres", autocommit=True) as c:
            c.execute("drop database " + name)


@pytest.fixture(autouse=True)
def independent_quota_window(setup):
    # Synthetic errors in another scenario must not open this test's circuit.
    with db() as d:
        d.run(
            "update api_usage_logs set created_at=now()-interval '2 minutes' where status='error'"
        )


def test_resume_short_manual_entry():
    headers = {"Authorization": "Bearer demo-8"}
    for skill in ("python", "R", "বাংলা"):
        response = client.post("/api/resumes", headers=headers, data={"text": skill})
        assert response.status_code == 200
        assert response.json()["sanitized_text"] == skill
    for invalid in ("   ", "12345", "user@example.com"):
        assert (
            client.post(
                "/api/resumes", headers=headers, data={"text": invalid}
            ).status_code
            == 422
        )
    assert len(client.get("/api/resumes", headers=headers).json()) == 3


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
        assert len({x["expires_at"] for x in starts}) == 1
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
        m.setattr(worker, "quota", lambda *a: {"errors": 0, "remaining": 0})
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


def test_recovery_and_refund():
    u = user(16)
    i = begin(u)["id"]
    sessions.start(i, u)
    sessions.complete(i, u)
    assert worker.claim()
    with db() as d:
        d.run(
            "update ai_jobs set lease_expires_at=now()-interval '1 minute' where interview_id=%s",
            i,
        )
    worker.work()
    worker.work()
    assert account.credits(u)["balance"] == 200
    with db() as d:
        assert (
            d.val(
                "select count(*) from credit_transactions where transaction_type in ('charge','refund') and interview_id=%s",
                i,
            )
            == 0
        )
        assert (
            d.val("select count(*) from api_usage_logs where interview_id=%s", i) == 1
        )


def test_rate_limit_recovery(monkeypatch):
    class Rate(Exception):
        code = 429

    def unavailable(*args):
        raise Rate()

    u = user(17)
    i = begin(u)["id"]
    sessions.start(i, u)
    sessions.complete(i, u)
    monkeypatch.setenv("GEMINI_ATTEMPTS", "2")
    worker.work(unavailable)
    assert sessions.status(i, u)["status"] == "pending"
    assert account.credits(u)["reserved_credits"] == 50
    with db() as d:
        assert d.val("select status from ai_jobs where interview_id=%s", i) == "queued"
        d.run("update ai_jobs set scheduled_at=now() where interview_id=%s", i)
    assert worker.work()
    assert sessions.status(i, u)["status"] == "completed"
    assert account.credits(u)["balance"] == 150


def test_authorization_and_deletion():
    u = user(18)
    v = user(19)
    i = begin(u)["id"]
    sessions.start(i, u)
    sessions.complete(i, u)
    worker.work()
    reports.share(i, reports.Share(days=1), u)
    with pytest.raises(HTTPException):
        sessions.status(i, v)
    with pytest.raises(HTTPException):
        account.admin(v)
    assert account.delete(u)
    with db() as d:
        assert not d.val("select id from reports where interview_id=%s", i)


def test_reviewer_visibility():
    u = user(20)
    v = user(21)
    with db() as d:
        v = d.one(
            "update profiles set role='interviewer' where id=%s returning *", v["id"]
        )
    i = begin(u)["id"]
    sessions.start(i, u)
    sessions.complete(i, u)
    worker.work()
    assert (
        reports.share(i, reports.Share(days=7, reviewer_email=v["email"]), u)["token"]
        is None
    )
    s = reports.reviews(v)[0]
    reports.notes(s["id"], reports.Note(note="Private"), v)
    assert reports.review(s["id"], False, v)["notes"] == [{"note": "Private"}]
    with pytest.raises(HTTPException):
        reports.review(s["id"], True, v)
    reports.revoke(s["id"], u)
    with pytest.raises(HTTPException):
        reports.review(s["id"], False, v)


def test_sanitization():
    text = account.professional(
        "Candidate Name\nEmail a@b.com\nSkills Python\nPhone +8801712345678\nExperience building APIs"
    )
    assert (
        "Python" in text
        and "Candidate" not in text
        and "880" not in text
        and "@" not in text
    )
    assert not account.parse("fake.pdf", b"fake")


def test_timer_forced_submit():
    u = user(22)
    i = begin(u)["id"]
    r = sessions.start(i, u)
    sessions.answer(
        i,
        sessions.Answer(
            question_id=r["question"]["id"], answer_text="draft", draft=True
        ),
        u,
    )
    with db() as d:
        d.run("update interviews set expires_at=now() where id=%s", i)
    assert sessions.status(i, u)["status"] == "pending"
    worker.work()
    assert reports.report(i, u)["questions"][0]["answer_text"] == "draft"


def test_openai_queue(monkeypatch):
    import json

    import httpx

    from app import core

    for module in (core, worker, sessions):
        monkeypatch.setattr(module, "DEMO", False)
    for module in (core, worker, sessions, ai):
        monkeypatch.setattr(module, "PROVIDER", "openai")
    for name, value in {
        "API_KEY": "fixture-token",
        "RPM_LIMIT": "10",
        "RPD_LIMIT": "100",
        "TPM_LIMIT": "100000",
    }.items():
        monkeypatch.setenv("OPENAI_" + name, value)
    calls = []

    def fake(url, **kwargs):
        assert url == "https://api.openai.com/v1/responses"
        assert kwargs["headers"]["Authorization"] == "Bearer fixture-token"
        body = kwargs["json"]
        assert body["store"] is False and body["text"]["format"]["strict"]
        calls.append(body["text"]["format"]["name"])
        output, _, _ = fixtures.generate(json.loads(body["input"]), None)
        return httpx.Response(
            200,
            request=httpx.Request("POST", url),
            json={
                "status": "completed",
                "output": [
                    {
                        "type": "message",
                        "content": [
                            {"type": "output_text", "text": output.model_dump_json()}
                        ],
                    }
                ],
                "usage": {"input_tokens": 120, "output_tokens": 80},
            },
        )

    monkeypatch.setattr(ai.httpx, "post", fake)
    u = user(25)
    with pytest.raises(HTTPException):
        begin(u)
    i = sessions.create(setup_data(context="Skills Python", provider="openai"), u)["id"]
    with monkeypatch.context() as m:
        m.setattr(core, "PROVIDER", "gemini")
        with db() as d:
            d.lock()
            assert not d.provider_matches()
    assert worker.work()
    sessions.start(i, u)
    sessions.complete(i, u)
    assert worker.work()
    assert calls == ["Batch", "Evaluation"]
    assert reports.report(i, u)["model_version"].startswith("openai:")
    with db() as d:
        assert sessions.quota(d, d.settings())["today"] == 2


def live_session(monkeypatch, n):
    from app import live

    monkeypatch.setattr(sessions, "DEMO", False)
    monkeypatch.setattr(live, "DEMO", False)
    monkeypatch.setenv("GEMINI_LIVE_ENABLED", "true")
    u = user(n)
    r = sessions.create(setup_data(live_voice=True), u)
    sessions.start(r["id"], u)
    return live, u, r["id"]


def test_live_transcript_ownership_retry_and_settlement(monkeypatch):
    live, u, i = live_session(monkeypatch, 71)
    with db() as d:
        d.run("update interviews set interaction_id='synthetic' where id=%s", i)
    turn = live.Turn(
        number=1,
        question="How did you test it?",
        answer="I simulated a disconnect and checked that messages were delivered once.",
    )
    with pytest.raises(HTTPException):
        live.save_turn(i, turn, user(72))
    for _ in range(2):
        live.save_turn(i, turn, u)
    assert len(sessions.status(i, u)["turns"]) == 1
    assert account.credits(u)["balance"] == 200
    assert account.credits(u)["reserved_credits"] == 50
    sessions.complete(i, u)
    worker.work()
    assert account.credits(u)["balance"] == 150
    assert account.credits(u)["reserved_credits"] == 0


def test_live_provider_failure_releases_hold(monkeypatch):
    live, u, i = live_session(monkeypatch, 73)
    import httpx

    def limited(self, url, **kw):
        return httpx.Response(429, request=httpx.Request("POST", url))

    monkeypatch.setattr(httpx.Client, "post", limited)
    with pytest.raises(HTTPException) as exc:
        live.token(i, u)
    assert exc.value.status_code == 429
    assert sessions.status(i, u)["status"] == "failed"
    assert account.credits(u)["available"] == 200
    assert not any(t["transaction_type"] == "charge" for t in account.ledger(u))


@pytest.mark.skipif(
    os.getenv("PIKU_LIVE_SMOKE") != "true",
    reason="Opt-in Google connection using invented data",
)
def test_scoped_gemini_interaction(monkeypatch):
    import asyncio

    from google import genai

    live, u, i = live_session(monkeypatch, 74)
    grant = live.token(i, u)
    assert grant["authToken"].startswith("auth_tokens/")

    async def talk():
        ai_client = genai.Client(
            api_key=grant["authToken"], http_options={"api_version": "v1beta"}
        )
        async with ai_client.aio.interactions.connect(
            grant["interactionId"], api_version="v1beta"
        ) as call:
            await call.send(
                "For this sample interview I built an anonymous chat app with Socket.IO. Ask one follow-up."
            )
            heard_audio, words = False, []
            async for event in call.receive():
                if event.event_type == "output.audio.append":
                    heard_audio = bool(event.data)
                if event.event_type == "output.transcript.delta":
                    words.append(event.text or "")
                if (
                    heard_audio
                    and words
                    and event.event_type == "interaction.status_update"
                    and event.status == "idle"
                ):
                    break
            await call.complete()
            assert heard_audio and len("".join(words).strip()) > 8
            return "".join(words).strip()

    question = asyncio.run(asyncio.wait_for(talk(), timeout=45))
    live.save_turn(i, live.Turn(number=1, question=question, answer="I stored message IDs, simulated disconnects, and checked for duplicate delivery on reconnect."), u)
    sessions.complete(i, u)
    assert worker.work(ai.generate)
    assert sessions.status(i, u)["status"] == "completed"
    assert reports.download(i, u).body.startswith(b"%PDF")
    assert account.credits(u)["balance"] == 150


@pytest.mark.skipif(os.getenv("PIKU_BROWSER_SMOKE") != "true", reason="Opt-in Chrome WebRTC smoke")
def test_live_browser_room(monkeypatch):
    import json
    import subprocess
    live, u, i = live_session(monkeypatch, 75)
    grant = live.token(i, u)
    subprocess.run(
        ["node", "tests/piku-browser.mjs"], input=json.dumps(grant), text=True,
        cwd=Path("../frontend"), check=True, timeout=150,
    )


def test_documents_and_job_description():
    import io

    import docx
    import pymupdf
    files = []
    with pymupdf.open() as document:
        document.new_page().insert_text((50, 70), "Projects: Built a support queue with Python.")
        files.append(("resume.pdf", document.tobytes(), "application/pdf"))
    document = docx.Document()
    document.add_paragraph("Projects: Built a support queue with Python.")
    output = io.BytesIO()
    document.save(output)
    files.append(("resume.docx", output.getvalue(), "application/vnd.openxmlformats-officedocument.wordprocessingml.document"))
    headers = {"Authorization":"Bearer demo-8"}
    for file in files:
        result = client.post("/api/resumes", files={"file":file}, headers=headers)
        assert result.status_code == 200 and "Python" in result.json()["sanitized_text"]
        assert client.delete("/api/resumes/"+str(result.json()["id"]), headers=headers).is_success
        jd = client.post("/api/job-description", files={"file":file}, headers=headers)
        assert jd.is_success and "Python" in jd.json()["text"]
