import json
import random
import time
from datetime import timedelta

from . import ai
from .core import DEMO, PROVIDER, credit, db, now
from .sessions import erase, fail, promote, quota, ready, reservation, tick


def claim():
    with db() as d:
        d.lock()
        c = d.settings()
        tick(d)
        for expired in d.all(
            "select i.* from interviews i join ai_jobs j on i.id=j.interview_id where j.status='blocked' and j.created_at<now()-interval '24 hours' for update"
        ):
            fail(d, expired)
        d.run(
            "update ai_jobs set status='queued' where status='blocked' and attempt_count<%s and scheduled_at<=now()",
            c.active("attempts"),
        )
        for item in d.all(
            "select id from interviews where not deleted and completed_at<now()-make_interval(days=>%s) and status in ('completed','failed','cancelled') limit 20",
            c.retention_days,
        ):
            erase(d, item["id"])
        if not c.configured() or not d.provider_matches():
            return
        promote(d, c)
        j = d.one(
            """select * from ai_jobs where (status='queued' and scheduled_at<=now()) or (status='running' and lease_expires_at<now()) order by priority,created_at limit 1 for update skip locked"""
        )
        if not j:
            return
        r = d.one("select * from interviews where id=%s for update", j["interview_id"])
        if j["attempt_count"] >= c.active("attempts"):
            fail(d, r)
            return
        data = ai.prompt(d, r, j["operation_type"] == "generate")
        # UTF-8 bytes give a conservative estimate including non-Latin transcripts.
        estimate = (
            len(json.dumps(data, ensure_ascii=False).encode()) + len(ai.SYSTEM) + 2200
        )
        q = quota(d, c)
        margin = 1 - c.active("quota_safety_margin")
        if (
            q["errors"] >= 3
            or q["remaining"] <= 0
            or q["rpm"] >= max(1, int(c.active("rpm_limit") * margin))
            or q["tpm"] + estimate > c.active("tpm_limit") * margin
        ):
            d.run(
                "update ai_jobs set scheduled_at=now()+interval '10 seconds',status='queued' where id=%s",
                j["id"],
            )
            return
        model = (
            "local-fixture"
            if DEMO
            else ("openai:" if PROVIDER == "openai" else "") + c.active("model")
        )
        log = d.insert(
            "api_usage_logs",
            interview_id=r["id"],
            operation_type=j["operation_type"],
            model=model,
            input_tokens=estimate,
            status="sent",
        )
        d.run(
            "update ai_jobs set status='running',attempt_count=attempt_count+1,lease_expires_at=now()+interval '90 seconds' where id=%s",
            j["id"],
        )
        return j, r, c, data, log


def store(d, r, out, model):
    i = r["id"]
    if isinstance(out, ai.Batch):
        ready(d, r, [q.model_dump() for q in out.questions])
        return
    e = d.insert(
        "interview_evaluations",
        interview_id=i,
        overall_score=out.overall(),
        model_version=model,
        **out.model_dump(exclude={"question_analysis"}),
    )
    rows = d.all(
        "select id from interview_questions where interview_id=%s order by question_number",
        i,
    )
    for q, a in zip(rows, out.question_analysis):
        d.insert(
            "question_evaluations",
            evaluation_id=e["id"],
            question_id=q["id"],
            **a.model_dump(),
        )
    if reservation(d, i, "charged"):
        credit(d, r["user_id"], i, "charge", -r["credit_cost"], r["job_role"])
    d.insert("reports", user_id=r["user_id"], interview_id=i, evaluation_id=e["id"])
    d.insert(
        "notifications", user_id=r["user_id"], message="Your practice report is ready."
    )
    d.run("update interviews set status='completed' where id=%s", i)


def work(provider=None):
    task = claim()
    if not task:
        return False
    j, r, c, data, log = task
    if DEMO and provider is None:
        from .fixtures import generate

        provider = generate
    t = time.monotonic()
    out = None
    inp = log["input_tokens"]
    tokens = 0
    retry = 0
    try:
        result, inp, tokens = (provider or ai.generate)(data, c)
        ai.validate(result, data)
        out = result
    except Exception as exc:
        if (
            getattr(getattr(exc, "response", None), "status_code", None)
            or getattr(exc, "code", None)
        ) in (429, 500, 502, 503, 504) or isinstance(exc, TimeoutError):
            headers = getattr(getattr(exc, "response", None), "headers", {})
            value = headers.get("Retry-After", "")
            retry = max(
                int(value) if value.isdigit() else 0,
                2 ** (j["attempt_count"] + 1) + random.random(),
            )
    with db() as d:
        d.lock()
        d.run(
            "update api_usage_logs set input_tokens=%s,output_tokens=%s,latency_ms=%s,status=%s where id=%s",
            inp,
            tokens,
            int(1000 * (time.monotonic() - t)),
            "ok" if out else "error",
            log["id"],
        )
        if not d.val(
            "select 1 from ai_jobs where id=%s and status='running' and attempt_count=%s",
            j["id"],
            j["attempt_count"] + 1,
        ):
            return True
        if out:
            store(d, r, out, log["model"])
            d.run("update ai_jobs set status='done' where id=%s", j["id"])
        elif retry and j["attempt_count"] + 1 < c.active("attempts"):
            d.run(
                "update ai_jobs set status='queued',scheduled_at=%s where id=%s",
                now() + timedelta(seconds=retry),
                j["id"],
            )
        elif (
            retry
            and j["operation_type"] == "evaluate"
            and d.val(
                "select 1 from credit_transactions where interview_id=%s and transaction_type='charge'",
                r["id"],
            )
        ):
            # A spent request cannot be replayed without an explicit budget increase.
            d.run(
                "update ai_jobs set status='blocked',scheduled_at=%s where id=%s",
                now() + timedelta(seconds=retry),
                j["id"],
            )
            d.insert(
                "notifications",
                user_id=r["user_id"],
                message="Provider temporarily unavailable. Your report is pending review and answers are saved.",
            )
        else:
            fail(d, r)
    return True


if __name__ == "__main__":
    while True:
        try:
            if not work():
                time.sleep(1)
        except Exception as e:
            print("Worker unavailable", type(e).__name__, flush=True)
            time.sleep(5)
