import hashlib
import re
import secrets
from pathlib import Path
from typing import Literal
from urllib.parse import quote
from uuid import UUID

from fastapi import APIRouter, Depends, Response
from fpdf import FPDF
from pydantic import BaseModel, Field

from .account import account
from .core import TZ, check, db

router = APIRouter()


class Share(BaseModel):
    days: Literal[1, 7, 30]
    include_answers: bool = False
    allow_download: bool = False
    reviewer_email: str = Field("", max_length=254)


class Note(BaseModel):
    note: str = Field(min_length=1, max_length=3000)


def digest(token):
    return hashlib.sha256(token.encode()).hexdigest()


@router.post("/reports/{id}/share")
def share(id: UUID, s: Share, u=Depends(account)):
    with db() as d:
        report = d.val(
            "select id from reports where interview_id=%s and user_id=%s", id, u["id"]
        )
        check(report)
        reviewer = None
        if s.reviewer_email:
            reviewer = d.val(
                "select id from profiles where lower(email)=lower(%s) and role='interviewer' and account_status='active'",
                s.reviewer_email,
            )
            check(reviewer, "Approved reviewer required", 422)
        token = secrets.token_urlsafe(32)
        d.run(
            "insert into report_shares(report_id,owner_id,reviewer_id,token_hash,include_answers,allow_download,expires_at) values(%s,%s,%s,%s,%s,%s,now()+make_interval(days=>%s))",
            report,
            u["id"],
            reviewer,
            digest(token),
            s.include_answers,
            s.allow_download,
            s.days,
        )
        return {"token": None if reviewer else token}


@router.delete("/report-shares/{id}")
def revoke(id: UUID, u=Depends(account)):
    with db() as d:
        check(
            d.one(
                "update report_shares set revoked_at=now() where id=%s and owner_id=%s returning id",
                id,
                u["id"],
            )
        )
    return True


def result(d, i, answers=True):
    r = d.one(
        """select p.full_name,i.id,i.job_role,i.difficulty,i.language,i.experience_level,i.interview_type,i.started_at,extract(epoch from i.completed_at-i.started_at)::int duration,e.* ,i.id interview from interviews i join interview_evaluations e on e.interview_id=i.id join profiles p on i.user_id=p.id where i.id=%s and not i.deleted""",
        i,
    )
    check(r, "Report pending or unavailable", 404)
    r["questions"] = (
        d.all(
            """select q.question_text,q.category,a.answer_text,x.score,x.feedback,x.correct_concepts,x.missing_concepts,x.tips,x.suggested_answer from interview_questions q join question_evaluations x on x.question_id=q.id left join interview_answers a on a.question_id=q.id where q.interview_id=%s order by question_number""",
            i,
        )
        if answers
        else []
    )
    return r


class PDF(FPDF):
    def header(self):
        self.set_text_color(95, 57, 218)
        self.set_font("Hind", size=15)
        self.cell(0, 11, "|||  AI Smart Interviewer", new_x="LMARGIN", new_y="NEXT")
        self.set_draw_color(210, 208, 242)
        self.line(18, 28, 192, 28)
        self.ln(9)

    def footer(self):
        self.set_y(-16)
        self.set_font("Hind", size=10)
        self.cell(
            0,
            8,
            f"AI Smart Interviewer     /     Practice report                                      {self.page_no()}",
        )

    def block(self, text, size=12):
        self.set_text_color(*((47, 46, 119) if size > 12 else (47, 56, 80)))
        self.set_font("Hind", size=size)
        self.multi_cell(0, size * 0.55, str(text), new_x="LMARGIN", new_y="NEXT")
        self.ln(3)


def pdf(r):
    p = PDF()
    p.set_margins(18, 14, 18)
    p.set_auto_page_break(True, 22)
    p.add_font(
        "Hind", fname=str(Path(__file__).resolve().parents[1] / "fonts/Hind.ttf")
    )
    p.set_text_shaping(True)
    day = r["started_at"].astimezone(TZ).date()
    p.add_page()
    p.block(r["job_role"], 26)
    p.block(r["full_name"] or "Candidate", 18)
    p.block(
        f"{day}   /   {r['experience_level']}   /   {r['difficulty']}   /   {r['language']}   /   {r['duration']}s"
    )
    p.block("Interview ID  " + str(r["interview"]))
    p.block(str(r["overall_score"]) + " / 100", 32)
    p.block(r["summary"])
    p.add_page()
    p.block("Skill breakdown", 22)
    for name in (
        "technical",
        "communication",
        "problem_solving",
        "relevance",
        "completeness",
    ):
        n = r[name + "_score"]
        p.block(("Answer Structure" if name == "completeness" else name.replace("_", " ").title()) + "    " + str(n))
        p.set_fill_color(36, 84, 71)
        p.rect(18, p.get_y() - 3, 1.65 * n, 2, "F")
        p.ln(4)
    for key in ("strengths", "improvements"):
        p.block(key.title(), 17)
        p.block("\n".join(r[key]))
    for n, q in enumerate(r["questions"], 1):
        p.add_page()
        p.block(f"Question {n}    /    {q['score']} points", 17)
        p.block(q["question_text"], 15)
        for k in ("answer_text", "feedback", "suggested_answer", "tips"):
            p.block(k.replace("_", " ").title(), 14)
            p.block(q[k] or "Skipped")
    p.add_page()
    p.block("Recommended topics", 19)
    p.block(", ".join(r["topics"]))
    p.block("Seven-day plan", 19)
    for n, x in enumerate(r["learning_plan"], 1):
        p.block(f"Day {n}   {x}")
    p.block(
        "AI practice assessment only. This is not a qualification or a hiring decision."
    )
    file = re.sub(
        r"[^\w\u0980-\u09ff.-]",
        "_",
        f"AI_Smart_Interviewer_{r['full_name'] or 'Candidate'}_{r['job_role']}_{day}.pdf",
    )
    return Response(
        bytes(p.output()),
        media_type="application/pdf",
        headers={"Content-Disposition": "attachment; filename*=UTF-8''" + quote(file)},
    )


@router.get("/reports/{id}")
def report(id: UUID, u=Depends(account)):
    with db() as d:
        check(
            d.val("select id from interviews where id=%s and user_id=%s", id, u["id"])
        )
        r = result(d, id)
        r["shares"] = d.all(
            """select s.id,s.expires_at,s.revoked_at,s.include_answers,s.allow_download,s.reviewer_id from report_shares s join reports p on s.report_id=p.id where p.interview_id=%s""",
            id,
        )
        for s in r["shares"]:
            s["logs"] = d.all(
                "select action,created_at from report_access_logs where share_id=%s order by created_at desc",
                s["id"],
            )
        return r


@router.get("/reports/{id}/download")
def download(id: UUID, u=Depends(account)):
    return pdf(report(id, u))


VALID = " s.expires_at>now() and s.revoked_at is null "


@router.get("/reviewer/reports")
def reviews(u=Depends(account)):
    check(u["role"] == "interviewer")
    with db() as d:
        return d.all(
            """select s.id,p.full_name,e.overall_score,i.job_role,i.started_at from report_shares s join profiles p on p.id=s.owner_id join reports r on r.id=s.report_id join interviews i on i.id=r.interview_id join interview_evaluations e on e.id=r.evaluation_id where reviewer_id=%s and """
            + VALID,
            u["id"],
        )


def access(token=None, id=None, u=None, download=False, note=None):
    with db() as d:
        if u:
            check(u["role"] == "interviewer")
        s = d.one(
            "select s.*,r.interview_id from report_shares s join reports r on r.id=s.report_id where "
            + VALID
            + " and "
            + (
                "s.id=%s and s.reviewer_id=%s"
                if u
                else "s.token_hash=%s and reviewer_id is null"
            ),
            *([id, u["id"]] if u else [digest(token)]),
        )
        check(s, "Link expired, revoked or unavailable", 404)
        if note:
            return d.insert(
                "reviewer_notes", share_id=id, reviewer_id=u["id"], note=note.note
            )
        check(not download or s["allow_download"], "Downloads disabled")
        d.insert(
            "report_access_logs",
            share_id=s["id"],
            action="download" if download else "view",
        )
        r = result(d, s["interview_id"], s["include_answers"])
        r["allow_download"] = s["allow_download"]
        if u:
            r["notes"] = d.all(
                "select note from reviewer_notes where share_id=%s and reviewer_id=%s",
                id,
                u["id"],
            )
    return pdf(r) if download else r


@router.get("/shared/{token}")
def shared(token: str, download: bool = False):
    return access(token=token, download=download)


@router.get("/reviewer/reports/{id}")
def review(id: UUID, download: bool = False, u=Depends(account)):
    return access(id=id, u=u, download=download)


@router.post("/reviewer/reports/{id}/notes")
def notes(id: UUID, n: Note, u=Depends(account)):
    return access(id=id, u=u, note=n)
