"""Run explicitly against a staging API and its normal queue."""

import os
import time
import uuid

import httpx


def main():
    url = os.environ["SMOKE_API_URL"].rstrip("/")
    token = os.environ["SMOKE_TOKEN"]
    if (
        not url.startswith("https://")
        or os.getenv("CONFIRM_LIVE_SMOKE") != "yes"
        or token.startswith("demo-")
    ):
        raise SystemExit(
            "Set a staging HTTPS URL, user token and CONFIRM_LIVE_SMOKE=yes"
        )
    with httpx.Client(
        base_url=url + "/", headers={"Authorization": "Bearer " + token}, timeout=15
    ) as client:

        def request(path, body=None):
            response = (
                client.get(path) if body is None else client.post(path, json=body)
            )
            response.raise_for_status()
            return response.json()

        provider = request("me")["ai_provider"]
        if provider not in ("gemini", "openai"):
            raise SystemExit("Live staging provider required")
        r = request(
            "interviews",
            {
                "request_id": str(uuid.uuid4()),
                "job_role": "Frontend Developer",
                "experience_level": "Junior",
                "interview_type": "Technical",
                "language": "English",
                "difficulty": "Mixed",
                "personality": "Professional",
                "consent": True,
                "provider": provider,
            },
        )
        path = "interviews/" + r["id"]
        for _ in range(100):
            if r["status"] == "ready":
                r = request(path + "/start", {})
            if r["status"] == "active":
                r = request(
                    path + "/answer",
                    {
                        "question_id": r["question"]["id"],
                        "answer_text": "I would first reproduce the problem with a minimal example, check browser diagnostics and measure the effect of a change.",
                    },
                )
                continue
            if r["status"] == "completed":
                report = request("reports/" + r["id"])
                if (
                    report["model_version"] == "local-fixture"
                    or not 0 <= report["overall_score"] <= 100
                ):
                    raise RuntimeError("Invalid live assessment")
                print("Live smoke passed", report["model_version"])
                return
            if r["status"] in ("cancelled", "failed"):
                raise RuntimeError("Review staging queue")
            time.sleep(3)
            r = request(path)
        if r["status"] in ("waiting", "ready", "preparing"):
            request(path + "/cancel", {})
        raise SystemExit("Timed out. Check the existing job before another run.")


if __name__ == "__main__":
    main()
