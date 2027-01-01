import os
from contextlib import contextmanager
from datetime import UTC, datetime
from zoneinfo import ZoneInfo

import psycopg
from dotenv import load_dotenv
from fastapi import HTTPException
from psycopg.rows import dict_row
from pydantic import BaseModel, Field

load_dotenv()
env = os.getenv
DEMO = env("LOCAL_DEMO") == "true"
URL = env("SUPABASE_URL", "")
KEY = env("SUPABASE_SERVICE_ROLE_KEY", "")
TZ = ZoneInfo(env("APP_TIMEZONE", "Asia/Dhaka"))
PACIFIC = ZoneInfo("America/Los_Angeles")
DEMO_DB = "postgresql://mate@127.0.0.1:55439/postgres"


def now():
    return datetime.now(UTC)


def check(value, message="Access denied", code=403):
    if not value:
        raise HTTPException(code, message)


PROVIDER = env("AI_PROVIDER", "gemini").lower().strip()
if PROVIDER not in ("gemini", "openai"):
    raise ValueError("AI_PROVIDER must be gemini or openai")


class Settings(BaseModel):
    openai_model: str = Field("gpt-4.1-mini", pattern=r"^[\w.\-]+$")
    openai_rpm_limit: int = Field(0, ge=0)
    openai_tpm_limit: int = Field(0, ge=0)
    openai_rpd_limit: int = Field(0, ge=0)
    openai_max_output_tokens: int = Field(6000, ge=512, le=32000)
    openai_quota_safety_margin: float = Field(0.1, ge=0, lt=1)
    openai_attempts: int = Field(1, ge=1, le=3)

    def active(self, field):
        return getattr(self, ("gemini" if DEMO else PROVIDER) + "_" + field)

    def configured(self):
        return DEMO or all(
            [
                env(PROVIDER.upper() + "_API_KEY"),
                self.active("rpm_limit"),
                self.active("tpm_limit"),
                self.active("rpd_limit"),
            ]
        )

    welcome_credits: int = Field(200, ge=0, le=100000)
    interview_cost: int = Field(50, ge=1, le=10000)
    daily_interview_limit: int = Field(1, ge=1, le=100)
    max_concurrent_interviews: int = Field(5, ge=1, le=5)
    interview_duration_seconds: int = Field(180, ge=30, le=300)
    question_count: int = Field(5, ge=1, le=5)
    answer_time_seconds: int = Field(45, ge=5, le=45)
    gemini_model: str = Field("gemini-3.1-flash-lite", pattern=r"^gemini-[\w.\-]+$")
    gemini_rpm_limit: int = Field(0, ge=0)
    gemini_tpm_limit: int = Field(0, ge=0)
    gemini_rpd_limit: int = Field(0, ge=0)
    gemini_quota_safety_margin: float = Field(0.1, ge=0, lt=1)
    gemini_max_output_tokens: int = Field(6000, ge=512, le=32000)
    gemini_attempts: int = Field(1, ge=1, le=3)
    maintenance: bool = False
    retention_days: int = Field(365, ge=1)
    categories: list[str] = Field(
        default=[
            "HR",
            "Technical",
            "Behavioral",
            "Scenario-Based",
            "Resume-Based",
            "English Speaking Practice",
            "Internship",
            "Software Engineering",
            "Frontend Development",
            "Backend Development",
            "AI and Machine Learning",
            "IT Support",
            "Networking",
            "Mixed",
        ],
        min_length=1,
        max_length=50,
    )


class DB:
    def __init__(self, c):
        self.c = c

    def run(self, s, *args):
        return self.c.execute(s, args)

    def one(self, s, *args):
        return self.run(s, *args).fetchone()

    def all(self, s, *args):
        return self.run(s, *args).fetchall()

    def val(self, s, *args):
        r = self.one(s, *args)
        return next(iter(r.values())) if r else None

    def insert(self, table, **values):
        # Only fixed column names from application code and validated schemas
        return self.one(
            f"insert into {table} ({','.join(values)}) values ({','.join(['%s'] * len(values))}) returning *",
            *values.values(),
        )

    def lock(self):
        self.run("select pg_advisory_xact_lock(713920)")

    def provider_matches(self):
        # Called under the admission lock. Never transfer pending work across providers.
        if DEMO:
            return True
        current = (
            self.val("select value from system_settings where key='queue_provider'")
            or "gemini"
        )
        if current == PROVIDER:
            return True
        if self.val(
            "select 1 from interviews where status in ('waiting','preparing','ready','active','pending') limit 1"
        ):
            return False
        self.run(
            "insert into system_settings(key,value) values ('queue_provider',to_jsonb(%s::text)) on conflict(key) do update set value=excluded.value",
            PROVIDER,
        )
        return True

    def settings(self):
        defaults = {k: env(k.upper()) for k in Settings.model_fields if env(k.upper())}
        if DEMO:
            defaults.update(
                gemini_rpm_limit=500, gemini_rpd_limit=5000, gemini_tpm_limit=5000000
            )
        return Settings(
            **(
                defaults
                | (
                    self.val("select value from system_settings where key='config'")
                    or {}
                )
            )
        )


@contextmanager
def db():
    # A staged Supabase URL must never be used by demo identities.
    dsn = env("DEMO_DATABASE_URL", DEMO_DB) if DEMO else env("DATABASE_URL")
    check(
        dsn and (not DEMO or dsn.startswith("postgresql://mate@127.0.0.1:55439/")),
        "Database configuration required",
        503,
    )
    with psycopg.connect(
        dsn, row_factory=dict_row, prepare_threshold=None, connect_timeout=6
    ) as c:
        c.execute("set local search_path=mate,pg_catalog")
        yield DB(c)


def credit(d, u, i, kind, amount, reason, key=None):
    return d.val(
        "select post_credit(%s,%s,%s,%s,%s,%s)",
        u,
        i,
        kind,
        amount,
        reason,
        key or kind + str(i or u),
    )


def profile(d, user):
    uid = user["id"]
    m = user.get("user_metadata") or {}
    avatar = str(m.get("avatar_url", ""))
    d.run(
        "insert into profiles(id,email,full_name,avatar_url) values(%s,%s,%s,%s) on conflict(id) do update set email=excluded.email,avatar_url=excluded.avatar_url where profiles.email<>excluded.email or profiles.avatar_url is distinct from excluded.avatar_url",
        uid,
        user["email"],
        str(m.get("full_name", ""))[:100],
        avatar if avatar.startswith("https://lh3.googleusercontent.com/") else None,
    )
    if d.one(
        "insert into credit_wallets(user_id) values(%s) on conflict do nothing returning id",
        uid,
    ):
        credit(
            d,
            uid,
            None,
            "welcome",
            d.settings().welcome_credits,
            "Welcome to AI Smart Interviewer",
        )
    p = d.one("select * from profiles where id=%s", uid)
    check(p["account_status"] == "active", "Account suspended")
    return p
