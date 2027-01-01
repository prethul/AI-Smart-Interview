import asyncio
import json
from datetime import timedelta
from uuid import UUID

from fastapi import APIRouter, Depends
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, ConfigDict, Field

from .account import account, clean, wallet
from .core import DEMO, PACIFIC, PROVIDER, TZ, check, credit, db, env, now

router = APIRouter()


class Setup(BaseModel):
    model_config = ConfigDict(str_max_length=100, str_min_length=1)
    request_id: UUID
    job_role: str
    experience_level: str
    interview_type: str
    language: str = Field(pattern="^(English|Bangla|Banglish)$")
    personality: str
    difficulty: str = Field(pattern="^(Easy|Medium|Hard|Mixed)$")
    resume_id: UUID | None = None
    context: str = Field("", min_length=0, max_length=6000)
    consent: bool
    provider: str = "gemini"
    live_voice: bool = False


def quota(d, c):
    day = now().astimezone(PACIFIC).replace(hour=0, minute=0, second=0, microsecond=0)
    stats = d.one(
        """select count(*) filter(where created_at>=%s) today,count(*) filter(where created_at>now()-interval '60 seconds') rpm,coalesce(sum(input_tokens) filter(where created_at>now()-interval '60 seconds'),0) tpm,count(*) filter(where status='error' and created_at>now()-interval '60 seconds') errors from api_usage_logs where created_at>=least(%s,now()-interval '60 seconds') and (left(model,7)='openai:')=%s""",
        day,
        day,
        not DEMO and PROVIDER == "openai",
    )
    stats["remaining"] = (
        int(c.active("rpd_limit") * (1 - c.active("quota_safety_margin")))
        - stats["today"]
    )
    return stats


def job(d, i, op):
    d.insert(
        "ai_jobs",
        interview_id=i,
        operation_type=op,
        priority=0 if op == "evaluate" else 1,
        idempotency_key=op + str(i),
    )


def bank(d, r):
    if (
        r["context"]
        or r["resume_id"]
        or r["interview_type"] not in ("Mixed", "Technical", "HR", "Behavioral")
    ):
        return []
    role = {
        "AI Engineer": "AI/ML Engineer",
        "Machine Learning Engineer": "AI/ML Engineer",
        "React Developer": "Frontend Developer",
    }.get(r["job_role"], r["job_role"])
    if r["interview_type"] in ("HR", "Behavioral"):
        role = "HR and Behavioral"
    rows = d.all(
        """select question,category,difficulty,expected_concepts,rubric from question_bank b where active and job_role=%s and language=%s and (category=%s or %s='Mixed' or (%s='HR' and category='Behavioral')) order by exists(select 1 from interview_questions q join interviews i on i.id=q.interview_id where i.user_id=%s and q.question_text=b.question and i.created_at>now()-interval '30 days'),random()""",
        role,
        r["language"],
        r["interview_type"],
        r["interview_type"],
        r["interview_type"],
        r["user_id"],
    )
    result = []
    for k in range(r["question_count"]):
        level = (
            ["Easy", "Medium", "Hard", "Medium", "Hard"][k]
            if r["difficulty"] == "Mixed"
            else r["difficulty"]
        )
        row = next((x for x in rows if x["difficulty"] == level), None)
        if not row:
            return []
        rows.remove(row)
        result.append(row)
    return result


def ready(d, r, qs):
    for n, q in enumerate(qs, 1):
        d.insert(
            "interview_questions",
            interview_id=r["id"],
            question_number=n,
            question_text=q["question"],
            category=q["category"],
            difficulty=q["difficulty"],
            expected_concepts=q["expected_concepts"],
            evaluation_rubric=q["rubric"],
            time_limit=r["answer_time"],
        )
    d.run("update interviews set status='ready',context='' where id=%s", r["id"])


def daily(d, u):
    day = now().astimezone(TZ).replace(hour=0, minute=0, second=0, microsecond=0)
    return d.val(
        "select count(*) from interviews where user_id=%s and started_at>=%s and status!='failed'",
        u,
        day,
    )


def promote(d, c):
    if c.maintenance:
        return
    capacity = c.max_concurrent_interviews - d.val(
        "select count(*) from interview_slots"
    )
    if capacity <= 0:
        return
    for r in d.all(
        "select i.* from interviews i join interview_queue q on q.interview_id=i.id where q.expires_at>now() order by joined_at limit %s for update",
        capacity,
    ):
        i = r["id"]
        u = r["user_id"]
        qs = [] if r["live_voice"] else bank(d, r)
        reserved = d.val(
            "select coalesce(sum(case when status='preparing' then 2 else 1 end),0) from interviews where status in ('ready','active','preparing','pending')"
        )
        if quota(d, c)["remaining"] < (reserved + (1 if qs else 2)) * c.active(
            "attempts"
        ):
            break
        d.run("delete from interview_queue where interview_id=%s", i)
        if daily(d, u) >= c.daily_interview_limit or not d.one(
            "update credit_wallets set reserved_credits=reserved_credits+%s where user_id=%s and balance-reserved_credits>=%s returning id",
            r["credit_cost"],
            u,
            r["credit_cost"],
        ):
            d.run("update interviews set status='cancelled' where id=%s", i)
            continue
        end = now() + timedelta(minutes=4)
        d.insert("interview_slots", user_id=u, interview_id=i, expires_at=end)
        d.insert(
            "credit_reservations",
            user_id=u,
            interview_id=i,
            amount=r["credit_cost"],
            expires_at=end,
        )
        if r["live_voice"]:
            d.run("update interviews set status='ready' where id=%s", i)
        elif qs:
            ready(d, r, qs)
        else:
            d.run("update interviews set status='preparing' where id=%s", i)
            job(d, i, "generate")


def release(d, i):
    d.run("delete from interview_queue where interview_id=%s", i)
    d.run("delete from interview_slots where interview_id=%s", i)


def reservation(d, i, status):
    a = d.one(
        "update credit_reservations set status=%s where interview_id=%s and status='reserved' returning *",
        status,
        i,
    )
    if a:
        d.run(
            "update credit_wallets set reserved_credits=reserved_credits-%s where user_id=%s",
            a["amount"],
            a["user_id"],
        )
    return a


def fail(d, r, status="failed"):
    i = r["id"]
    reservation(d, i, "released")
    release(d, i)
    d.run(
        "update interviews set status=%s,context='',completed_at=now() where id=%s",
        status,
        i,
    )
    d.run(
        "update ai_jobs set status='failed' where interview_id=%s and status!='done'", i
    )
    if status == "failed" and d.val(
        "select 1 from credit_transactions where interview_id=%s and transaction_type='charge'",
        i,
    ):
        credit(d, r["user_id"], i, "refund", r["credit_cost"], "Platform failure")


def finish(d, r):
    i = r["id"]
    if r["live_voice"] and not d.val(
        "select 1 from interview_answers where interview_id=%s limit 1", i
    ):
        fail(d, r)
        return
    release(d, i)
    if d.one(
        "update interviews set status='pending',completed_at=least(now(),expires_at) where id=%s and status='active' returning id",
        i,
    ):
        job(d, i, "evaluate")


def advance(d, r):
    if r["current_number"] >= r["question_count"] or now() >= r["expires_at"]:
        finish(d, r)
    else:
        d.run(
            "update interviews set current_number=current_number+1,question_at=now()+interval '12 seconds' where id=%s",
            r["id"],
        )


def tick(d):
    for r in d.all(
        """select i.* from interviews i left join interview_slots s on i.id=s.interview_id left join interview_queue q on i.id=q.interview_id where s.expires_at<=now() or q.expires_at<=now() or (i.status='active' and (i.expires_at<=now() or (not i.live_voice and i.question_at+make_interval(secs=>i.answer_time)<=now()))) for update of i"""
    ):
        if r["status"] == "active":
            if r["live_voice"] and r["expires_at"] > now():
                fail(d, r)
                continue
            if r["expires_at"] <= now() or d.val(
                "select expires_at<=now() from interview_slots where interview_id=%s",
                r["id"],
            ):
                finish(d, r)
            else:
                advance(d, r)
        else:
            fail(d, r, "cancelled")


def owned(d, i, u):
    r = d.one(
        "select * from interviews where id=%s and user_id=%s and not deleted for update",
        i,
        u["id"],
    )
    check(r, "Interview unavailable", 404)
    return r


def view(d, i, u):
    r = owned(d, i, u)
    r.pop("context")
    r.pop("interaction_id", None)
    if r["live_voice"] and r["status"] == "active":
        r["turns"] = d.all(
            "select q.question_number, q.question_text, a.answer_text from interview_questions q join interview_answers a on a.question_id=q.id where q.interview_id=%s order by q.question_number",
            i,
        )
    r["server_time"] = now()
    if r["status"] == "waiting":
        r["quota_wait"] = (
            d.val("select count(*) from interview_slots")
            < d.settings().max_concurrent_interviews
        )
        r["position"] = d.val(
            "select count(*) from interview_queue where joined_at<=(select joined_at from interview_queue where interview_id=%s)",
            i,
        )
    if r["status"] == "active" and not r["live_voice"]:
        r["question"] = d.one(
            "select q.id,question_text,answer_text from interview_questions q left join interview_answers a on q.id=a.question_id where q.interview_id=%s and question_number=%s",
            i,
            r["current_number"],
        )
        r["answer_end"] = min(
            r["expires_at"], r["question_at"] + timedelta(seconds=r["answer_time"])
        )
    return r


@router.post("/credits/reserve")
@router.post("/interviews")
def create(s: Setup, u=Depends(account)):
    with db() as d:
        d.lock()
        tick(d)
        c = d.settings()
        uid = u["id"]
        old = d.val(
            "select id from interviews where user_id=%s and request_id=%s",
            uid,
            s.request_id,
        )
        if old:
            return view(d, old, u)
        check(c.configured(), f"{PROVIDER} key or quota configuration missing", 503)
        check(
            DEMO or s.provider == PROVIDER,
            "AI provider changed. Review consent again.",
            409,
        )
        check(
            d.provider_matches(),
            "Finish pending sessions before changing provider",
            409,
        )
        check(not c.maintenance, "Maintenance in progress", 503)
        check(
            s.consent and s.interview_type in c.categories,
            "Confirm AI processing and category",
            422,
        )
        check(
            not d.val(
                "select 1 from interviews where user_id=%s and status in ('active','preparing','ready','waiting')",
                uid,
            ),
            "Resume your existing interview first",
            409,
        )
        check(
            wallet(d, u)["available"] >= c.interview_cost,
            "You have used all your available interview credits.",
            409,
        )
        check(
            daily(d, uid) < c.daily_interview_limit,
            "Daily interview limit reached. Try tomorrow.",
            409,
        )
        if s.live_voice:
            recent = d.val(
                "select count(*) from interviews where user_id=%s and live_voice and created_at > now()-interval '1 hour'",
                uid,
            )
            check(recent < 8, "Too many live sessions this hour. Try again later.", 429)
            check(
                not DEMO
                and PROVIDER == "gemini"
                and env("GEMINI_LIVE_ENABLED") == "true",
                "Live voice unavailable",
                503,
            )
        if s.resume_id:
            check(
                d.val(
                    "select 1 from resumes where id=%s and user_id=%s", s.resume_id, uid
                )
            )
        r = d.insert(
            "interviews",
            **s.model_dump(exclude={"consent", "context", "provider"}),
            context=clean(s.context),
            user_id=uid,
            duration=c.interview_duration_seconds,
            question_count=c.question_count,
            answer_time=c.answer_time_seconds,
            credit_cost=c.interview_cost,
        )
        d.insert(
            "interview_queue",
            user_id=uid,
            interview_id=r["id"],
            expires_at=now() + timedelta(minutes=15),
        )
        promote(d, c)
        return view(d, r["id"], u)


@router.get("/analytics/overview")
@router.get("/analytics/progress")
@router.get("/interviews/history")
def history(u=Depends(account)):
    with db() as d:
        return d.all(
            """select i.id,i.job_role,i.interview_type,i.difficulty,i.created_at,i.started_at,i.completed_at,i.status,e.overall_score,e.technical_score,e.communication_score,e.problem_solving_score,e.completeness_score,e.relevance_score,e.topics,
              (select json_agg(json_build_object('category',q.category,'overall_score',a.score,'missed',a.missing_concepts))
               from question_evaluations a join interview_questions q on a.question_id=q.id where a.evaluation_id=e.id) analysis
              from interviews i left join interview_evaluations e on i.id=e.interview_id where i.user_id=%s and not deleted order by i.created_at desc""",
            u["id"],
        )


@router.get("/queue/status")
def queue(u=Depends(account)):
    with db() as d:
        i = d.val("select interview_id from interview_queue where user_id=%s", u["id"])
        return view(d, i, u) if i else {}


@router.post("/interviews/{id}/prepare")
@router.get("/interviews/{id}")
@router.get("/interviews/{id}/current-question")
@router.post("/interviews/{id}/heartbeat")
def status(id: UUID, u=Depends(account)):
    with db() as d:
        d.lock()
        tick(d)
        r = view(d, id, u)
        if r["status"] == "active":
            d.run(
                "update interview_slots set heartbeat_at=now(),expires_at=least(now()+interval '90 seconds',%s) where interview_id=%s",
                r["expires_at"],
                id,
            )
        return r


@router.get("/interviews/{id}/events")
async def events(id: UUID, u=Depends(account)):
    async def stream():
        for _ in range(30):
            r = await asyncio.to_thread(status, id, u)
            yield (
                "data: "
                + json.dumps({"status": r["status"], "position": r.get("position")})
                + "\n\n"
            )
            if r["status"] not in ("preparing", "waiting", "pending"):
                break
            await asyncio.sleep(2)

    return StreamingResponse(stream(), media_type="text/event-stream")


@router.post("/interviews/{id}/start")
def start(id: UUID, u=Depends(account)):
    with db() as d:
        d.lock()
        tick(d)
        r = owned(d, id, u)
        if r["status"] == "ready":
            check(
                daily(d, u["id"]) < d.settings().daily_interview_limit,
                "Daily limit reached",
                409,
            )
            check(
                d.val(
                    "select 1 from credit_reservations where interview_id=%s and status='reserved'",
                    id,
                )
                and (
                    r["live_voice"]
                    or d.val(
                        "select count(*) from interview_questions where interview_id=%s",
                        id,
                    )
                    == r["question_count"]
                ),
                "Reservation expired",
                409,
            )
            d.run(
                "update interviews set status='active',started_at=now(),question_at=now()+interval '12 seconds',expires_at=now()+make_interval(secs=>duration) where id=%s",
                id,
            )
            d.run(
                "update interview_slots set expires_at=now()+interval '90 seconds' where interview_id=%s",
                id,
            )
        return view(d, id, u)


class Answer(BaseModel):
    question_id: UUID
    answer_text: str = Field("", max_length=1800)
    draft: bool = False
    skipped: bool = False


@router.post("/interviews/{id}/answer")
def answer(id: UUID, a: Answer, u=Depends(account)):
    with db() as d:
        d.lock()
        tick(d)
        r = view(d, id, u)
        if (
            r["status"] != "active"
            or r["live_voice"]
            or r["question"]["id"] != a.question_id
        ):
            return r
        elapsed = max(0, int((now() - r["question_at"]).total_seconds()))
        d.run(
            "update interviews set question_at=least(question_at,now()) where id=%s", id
        )
        d.run(
            """insert into interview_answers(interview_id,question_id,answer_text,skipped,answer_duration) values(%s,%s,%s,%s,%s) on conflict(question_id) do update set answer_text=excluded.answer_text,skipped=excluded.skipped,answer_duration=excluded.answer_duration,submitted_at=now()""",
            id,
            a.question_id,
            "" if a.skipped else a.answer_text,
            a.skipped,
            elapsed,
        )
        if not a.draft:
            advance(d, r)
        return view(d, id, u)


@router.post("/interviews/{id}/complete")
def complete(id: UUID, u=Depends(account)):
    with db() as d:
        d.lock()
        r = owned(d, id, u)
        if r["status"] == "active":
            finish(d, r)
        return view(d, id, u)


@router.delete("/queue/{id}")
@router.post("/interviews/{id}/cancel")
def cancel(id: UUID, u=Depends(account)):
    with db() as d:
        d.lock()
        r = owned(d, id, u)
        if r["status"] in ("active", "waiting", "ready", "preparing"):
            fail(d, r, "cancelled")
            promote(d, d.settings())
        return view(d, id, u)


def erase(d, i):
    d.run("delete from interview_questions where interview_id=%s", i)
    d.run("delete from interview_evaluations where interview_id=%s", i)
    d.run(
        "update interviews set deleted=true,context='',resume_id=null,job_role='Deleted',experience_level='',personality='' where id=%s",
        i,
    )


@router.delete("/interviews/{id}")
def delete(id: UUID, u=Depends(account)):
    with db() as d:
        d.lock()
        r = owned(d, id, u)
        check(
            r["status"] in ("completed", "failed", "cancelled"),
            "Session still processing",
            409,
        )
        erase(d, id)
    return True
