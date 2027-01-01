from typing import Literal
from uuid import UUID

from fastapi import APIRouter, Depends
from psycopg.types.json import Jsonb
from pydantic import BaseModel, ConfigDict, Field

from .account import admin
from .core import TZ, Settings, check, credit, db, now
from .sessions import quota

router = APIRouter(prefix="/admin")


def audit(d, a, action, reason):
    d.insert("admin_audit_logs", admin_id=a, action=action, reason=reason)


@router.get("/overview")
def overview(a=Depends(admin)):
    with db() as d:
        q = quota(d, d.settings())
        stats = d.one(
            """select count(*) filter(where status='completed') completed,count(*) filter(where status='active') active_interviews,count(*) filter(where status='waiting') waiting,count(*) filter(where status='failed') failed,count(*) filter(where status='pending') pending,count(*) filter(where started_at>=%s) interviews_today,count(distinct user_id) filter(where started_at>now()-interval '30 days') active_users from interviews""",
            now().astimezone(TZ).replace(hour=0, minute=0, second=0, microsecond=0),
        )
        return (
            stats
            | {
                "users": d.val("select count(*) from profiles"),
                "requests_today": q["today"],
                "estimated_remaining": max(0, q["remaining"]),
            }
            | d.one(
                "select coalesce(sum(input_tokens+coalesce(output_tokens,0)),0) tokens,coalesce(round(avg((status='error')::int)*100,2),0) error_percent from api_usage_logs"
            )
            | d.one(
                "select coalesce(sum(amount) filter(where transaction_type in ('welcome','grant')),0) distributed,coalesce(-sum(amount) filter(where transaction_type='charge'),0) consumed,coalesce(sum(amount) filter(where transaction_type='refund'),0) refunded from credit_transactions"
            )
        )


@router.get("/settings")
def settings(a=Depends(admin)):
    with db() as d:
        return d.settings()


@router.patch("/settings")
def configure(s: Settings, a=Depends(admin)):
    with db() as d:
        d.lock()
        c = d.settings().model_copy(update=s.model_dump(exclude_unset=True))
        d.run(
            "insert into system_settings(key,value) values('config',%s) on conflict(key) do update set value=excluded.value",
            Jsonb(c.model_dump()),
        )
        audit(d, a, "settings", s.model_dump_json(exclude_unset=True))
    return c


class Update(BaseModel):
    role: Literal["candidate", "interviewer"]
    account_status: Literal["active", "suspended"]


@router.patch("/users/{id}")
def update(id: UUID, v: Update, a=Depends(admin)):
    with db() as d:
        check(
            d.one(
                "update profiles set role=%s,account_status=%s where id=%s and role!='admin' returning id",
                v.role,
                v.account_status,
                id,
            )
        )
        audit(d, a, "account " + str(id), v.model_dump_json())
    return True


class Grant(BaseModel):
    user_id: UUID
    amount: int = Field(gt=0, le=100000)
    reason: str = Field(min_length=3, max_length=200)
    request_id: UUID


class Refund(BaseModel):
    interview_id: UUID
    reason: str = Field(min_length=3, max_length=200)


@router.post("/credits/grant")
def grant(g: Grant, a=Depends(admin)):
    with db() as d:
        if credit(
            d, g.user_id, None, "grant", g.amount, g.reason, "grant" + str(g.request_id)
        ):
            audit(d, a, "grant " + str(g.user_id) + " " + str(g.amount), g.reason)
    return True


@router.post("/credits/refund")
def refund(g: Refund, a=Depends(admin)):
    with db() as d:
        d.lock()
        r = d.one(
            "select * from interviews where id=%s and started_at is not null and status in ('failed','cancelled','completed')",
            g.interview_id,
        )
        check(r and d.val("select 1 from credit_transactions where interview_id=%s and transaction_type='charge'", g.interview_id), "No settled charge to refund", 409)
        if credit(
            d, r["user_id"], g.interview_id, "refund", r["credit_cost"], g.reason
        ):
            audit(d, a, "refund " + str(g.interview_id), g.reason)
    return True


class Bank(BaseModel):
    model_config = ConfigDict(str_max_length=500, str_min_length=1)
    job_role: str
    category: str
    difficulty: Literal["Easy", "Medium", "Hard"]
    language: str
    question: str
    expected_concepts: list[str]
    rubric: list[str]
    active: bool = True


@router.post("/question-bank")
def add(rows: list[Bank], a=Depends(admin)):
    check(0 < len(rows) <= 1000)
    with db() as d:
        for item in rows:
            d.insert("question_bank", **item.model_dump())
        audit(d, a, "import questions", str(len(rows)))
    return True


@router.patch("/question-bank/{id}")
def edit(id: UUID, b: Bank, a=Depends(admin)):
    with db() as d:
        values = b.model_dump()
        d.run(
            "update question_bank set "
            + ",".join(k + "=%s" for k in values)
            + " where id=%s",
            *values.values(),
            id,
        )
        audit(d, a, "edit question", str(id))
    return True


@router.post("/queue/{id}/retry")
def retry(id: UUID, a=Depends(admin)):
    with db() as d:
        check(
            d.one(
                "update ai_jobs set status='queued',scheduled_at=case when attempt_count=0 then now() else scheduled_at end where id=%s and status in ('queued','blocked') and attempt_count<%s returning id",
                id,
                d.settings().active("attempts"),
            ),
            "Retry budget unavailable",
            409,
        )
        audit(d, a, "retry queued job", str(id))
    return True


@router.get("/{section}")
def listing(
    section: Literal[
        "users",
        "credits",
        "question-bank",
        "api-usage",
        "queue",
        "audit-logs",
        "interviews",
    ],
    a=Depends(admin),
):
    queries = {
        "users": "select p.id,email,full_name,role,account_status,balance from profiles p join credit_wallets w on p.id=w.user_id",
        "credits": "select * from credit_transactions order by created_at desc",
        "question-bank": "select * from question_bank order by job_role",
        "api-usage": "select * from api_usage_logs order by created_at desc",
        "queue": "select * from ai_jobs order by created_at desc",
        "audit-logs": "select * from admin_audit_logs order by created_at desc",
        "interviews": "select id,user_id,status,job_role,created_at,credit_cost from interviews order by created_at desc",
    }
    with db() as d:
        return d.all(queries[section] + " limit 5000")
