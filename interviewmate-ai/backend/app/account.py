import io
import re
import zipfile
from typing import Literal
from uuid import UUID, uuid4

import docx
import httpx
import pymupdf
from fastapi import APIRouter, Depends, Form, Header, UploadFile
from pydantic import BaseModel, ConfigDict

from .core import DEMO, KEY, PROVIDER, URL, check, db, env, profile

router = APIRouter()


async def identity(authorization: str = Header("")):
    token = authorization.removeprefix("Bearer ")
    if DEMO:
        check(re.fullmatch("demo-[1-9]", token), "Demo session required", 401)
        return {
            "id": str(UUID(int=int(token[-1]))),
            "email": token + "@example.test",
            "user_metadata": {"full_name": "Demo Candidate"},
        }
    check(URL and KEY and token, "Sign in required", 401)
    async with httpx.AsyncClient(timeout=8) as client:
        r = await client.get(
            URL + "/auth/v1/user",
            headers={"apikey": KEY, "Authorization": "Bearer " + token},
        )
    check(
        r.status_code == 200 and r.json().get("email_confirmed_at"),
        "Verify your email or sign in again",
        401,
    )
    return r.json()


def account(user=Depends(identity)):
    with db() as d:
        return profile(d, user)


def admin(u=Depends(account)):
    check(u["role"] == "admin")
    return u["id"]


class Profile(BaseModel):
    model_config = ConfigDict(str_max_length=500, extra="forbid")
    theme: Literal["sage", "coffee", "midnight"] | None = None
    full_name: str = ""
    experience_level: str = "Student"
    preferred_language: str = "English"
    target_job_role: str = ""
    skills: str = ""
    education: str = ""
    goals: str = ""
    onboarded: bool = True


@router.get("/me")
def me(u=Depends(account)):
    with db() as d:
        c = d.settings()
        return (
            u
            | {
                k: getattr(c, k)
                for k in (
                    "interview_cost",
                    "daily_interview_limit",
                    "question_count",
                    "interview_duration_seconds",
                    "categories",
                    "welcome_credits",
                )
            }
            | {
                "live_available": not DEMO
                and PROVIDER == "gemini"
                and bool(env("GEMINI_API_KEY"))
                and env("GEMINI_LIVE_ENABLED") == "true",
                "ai_provider": "demo" if DEMO else PROVIDER,
                "wallet": wallet(d, u),
                "notifications": d.all(
                    "select * from notifications where user_id=%s order by created_at desc limit 10",
                    u["id"],
                ),
            }
        )


@router.patch("/me")
def edit(data: Profile, u=Depends(account)):
    values = data.model_dump(exclude_unset=True)
    with db() as d:
        if values:
            d.run(
                "update profiles set "
                + ",".join(k + "=%s" for k in values)
                + ",updated_at=now() where id=%s",
                *values.values(),
                u["id"],
            )
    return True


def wallet(d, u):
    return d.one(
        "select *,balance-reserved_credits available from credit_wallets where user_id=%s",
        u["id"],
    )


@router.get("/credits")
def credits(u=Depends(account)):
    with db() as d:
        return wallet(d, u)


@router.get("/credits/transactions")
def ledger(u=Depends(account)):
    with db() as d:
        return d.all(
            "select * from credit_transactions where user_id=%s order by created_at desc",
            u["id"],
        )


def clean(text):
    text = re.sub(
        r"(?i)\S+@\S+|https?://\S+|(?:\+?\d[\s().-]*){7,}|\b\d{1,4}[/.-]\d{1,2}[/.-]\d{1,4}\b",
        " ",
        text.replace("\0", ""),
    )
    return "\n".join(
        line.strip()[:500]
        for line in text.splitlines()
        if line.strip()
        and not re.search(
            r"(?i)\b(name|address|road|street|house|village|dob|birth|nid|passport|national id|gender|religion|phone|contact|marital|nationality|father|mother|email|linkedin|github\.com)\b|ঠিকানা|জন্ম",
            line,
        )
    )[:4500]


def professional(text):
    lines = clean(text).splitlines()
    key = r"(?i)skill|education|project|experience|work|certif|technolog|developer|engineer|degree|universit|built|managed|programming|দক্ষতা|শিক্ষা|অভিজ্ঞতা"
    return "\n".join(
        lines[next((i for i, x in enumerate(lines) if re.search(key, x)), len(lines)) :]
    )


def parse(name, data, extract=professional):
    try:
        if name.endswith(".pdf") and data.startswith(b"%PDF"):
            with pymupdf.open(stream=data, filetype="pdf") as f:
                if len(f) > 15 or f.needs_pass:
                    raise ValueError()
                return extract("\n".join(p.get_text()[:6000] for p in f))
        if name.endswith(".docx") and data.startswith(b"PK"):
            with zipfile.ZipFile(io.BytesIO(data)) as z:
                if (
                    len(z.infolist()) > 500
                    or sum(x.file_size for x in z.infolist()) > 12000000
                ):
                    raise ValueError()
            return extract(
                "\n".join(p.text for p in docx.Document(io.BytesIO(data)).paragraphs)
            )
    except Exception:
        pass
    return ""


def storage(method, path, data=None):
    if DEMO:
        return
    res = httpx.request(
        method,
        URL + "/storage/v1/object/resumes/" + path,
        headers={
            "apikey": KEY,
            "Authorization": "Bearer " + KEY,
            "Content-Type": "application/pdf"
            if path.endswith(".pdf")
            else "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        },
        content=data,
        timeout=15,
    )
    check(
        res.is_success or method == "DELETE" and res.status_code == 404,
        "Private storage unavailable",
        503,
    )


@router.post("/job-description")
def job_description(file: UploadFile, u=Depends(account)):
    data = file.file.read(2097153)
    check(len(data) <= 2097152, "Maximum upload is 2 MB", 413)
    text = parse((file.filename or "").lower(), data, extract=clean)
    check(len(text) > 10, "Choose a readable PDF or DOCX, or paste the job description.", 422)
    return {"text": text[:1500]}


@router.post("/resumes")
def upload(
    file: UploadFile | None = None,
    text: str = Form("", max_length=6000),
    u=Depends(account),
):
    path = None
    name = "Manual entry"
    if file:
        name = (file.filename or "")[:160]
        data = file.file.read(2097153)
        check(
            len(data) <= min(2, int(env("MAX_RESUME_SIZE_MB", "2"))) * 1048576,
            "Maximum upload is 2 MB",
            413,
        )
        content = parse(name.lower(), data)
        check(
            len(content) > 10,
            "Use a readable PDF or DOCX, or enter professional details manually.",
            422,
        )
        if not DEMO:
            path = f"{u['id']}/{uuid4()}." + name.lower().split(".")[-1]
            storage("POST", path, data)
    else:
        content = clean(text)
        check(
            any(char.isalpha() for char in content),
            "Enter a skill or professional detail, such as Python or SQL. Contact details are filtered out.",
            422,
        )
    with db() as d:
        return d.insert(
            "resumes",
            user_id=u["id"],
            storage_path=path,
            file_name=name,
            sanitized_text=content,
            extracted_skills=[x for x in content.splitlines() if "skill" in x.lower()],
        )


@router.get("/resumes")
def resumes(u=Depends(account)):
    with db() as d:
        return d.all(
            "select id,file_name,sanitized_text,created_at from resumes where user_id=%s order by created_at desc",
            u["id"],
        )


@router.get("/resumes/{id}/url")
def signed(id: UUID, u=Depends(account)):
    with db() as d:
        path = d.val(
            "select storage_path from resumes where id=%s and user_id=%s", id, u["id"]
        )
    check(path, "Original unavailable", 404)
    res = httpx.post(
        URL + "/storage/v1/object/sign/resumes/" + path,
        headers={"apikey": KEY, "Authorization": "Bearer " + KEY},
        json={"expiresIn": 60},
    )
    check(res.is_success, "Storage unavailable", 503)
    return URL + "/storage/v1" + res.json()["signedURL"]


@router.delete("/resumes/{id}")
def remove(id: UUID, u=Depends(account)):
    with db() as d:
        row = d.one(
            "delete from resumes where user_id=%s and id=%s returning *", u["id"], id
        )
        check(row)
        if row["storage_path"]:
            storage("DELETE", row["storage_path"])
    return True


@router.delete("/me")
def delete(u=Depends(account)):
    for r in resumes(u):
        remove(r["id"], u)
    with db() as d:
        d.run("delete from profiles where id=%s", u["id"])
        if not DEMO:
            r = httpx.delete(
                URL + "/auth/v1/admin/users/" + str(u["id"]),
                headers={"apikey": KEY, "Authorization": "Bearer " + KEY},
            )
            check(r.is_success, "Account deletion failed", 503)
    return True
