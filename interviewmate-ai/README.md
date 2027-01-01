# InterviewMate AI

Practice Smarter. Interview Better. Get Hired.

Next.js App Router frontend, FastAPI API, PostgreSQL queue and worker, Supabase Auth and private Storage, Gemini structured text, browser speech, and HarfBuzz-shaped PDF reports.

## Open the prepared Windows workspace

Use [the local site](http://127.0.0.1:3000), [API docs](http://127.0.0.1:8000/docs) and the **Enter local demo** action. The ignored local environments enable a shared demo candidate with deterministic fixture feedback. Use invented data only. The public hero demo uses sample questions and browser speech in both modes. No real payments are accepted.

The prepared workspace already has its own PostgreSQL cluster, migrated schema, bank, package installation and build. After restarting Windows, open PowerShell in the interviewmate-ai directory and start PostgreSQL if stopped.

~~~powershell
$pg = 'C:\Program Files\PostgreSQL\19\bin'
& "$pg\pg_ctl.exe" -D .pgdemo status
& "$pg\pg_ctl.exe" -D .pgdemo -l pg.log -o "-p 55439 -h 127.0.0.1" start
~~~

Run each long-lived process in a separate terminal from the project root.

~~~powershell
Set-Location backend
.\.venv\Scripts\python.exe -m uvicorn app.main:app --no-access-log
~~~

~~~powershell
Set-Location backend
.\.venv\Scripts\python.exe -m app.worker
~~~

~~~powershell
Set-Location frontend
npm.cmd run dev -- --hostname 127.0.0.1
~~~

Use Ctrl+C in each terminal to stop it. Stop this cluster with `& "$pg\pg_ctl.exe" -D .pgdemo stop`. Use the host 127.0.0.1 consistently. Microphone permission and speech support vary by device.

## Fresh local install without Docker

Tested with Node 24, Python 3.14 and PostgreSQL 19. Install PostgreSQL's command-line tools and put them on PATH. On Windows use these commands from a fresh checkout. Choose a unique password in initdb and enter it for psql. On macOS or Linux use the equivalent binaries under .venv/bin.

~~~powershell
initdb -D .pgdemo -U mate -E UTF8 -A scram-sha-256 -W
pg_ctl -D .pgdemo -l pg.log -o "-p 55439 -h 127.0.0.1" start
psql -h 127.0.0.1 -p 55439 -U mate -d postgres -v ON_ERROR_STOP=1 -f database/migrations/001.sql
Set-Location backend
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.lock
Copy-Item .env.example .env
Set-Location ../frontend
npm.cmd ci
Copy-Item .env.example .env.local
~~~

In backend/.env set LOCAL_DEMO=true, add PGPASSWORD with the password you chose, leave DATABASE_URL empty, and set ALLOWED_ORIGINS=http://127.0.0.1:3000. In frontend/.env.local set NEXT_PUBLIC_LOCAL_DEMO=true, NEXT_PUBLIC_API_URL=http://127.0.0.1:8000/api and NEXT_PUBLIC_APP_URL=http://127.0.0.1:3000. From backend run `.\.venv\Scripts\python.exe ../database/seed/bank.py`. Then start all three processes above.

Use a fresh database for real accounts. Never deploy the demo environment. The two demo flags must match. Demo originals are discarded after parsing. The demo database is limited to loopback port 55439.

## Optional OpenAI provider

Choose one provider per deployment. Gemini stays the default. To use the [OpenAI Responses API](https://developers.openai.com/api/docs/quickstart), create a [project API key](https://platform.openai.com/api-keys) and check [project limits](https://platform.openai.com/settings/organization/limits). In backend/.env set AI_PROVIDER=openai, OPENAI_API_KEY, OPENAI_MODEL (default gpt-4.1-mini), OPENAI_RPM_LIMIT, OPENAI_TPM_LIMIT and OPENAI_RPD_LIMIT. Use positive integers for your request, input token and daily request budgets. The daily application cap resets at Pacific midnight. Verify API billing separately. An admin settings override takes precedence for model and limits. Secrets belong only in the backend.

Finish active sessions and pending jobs before switching. Both API and worker must use the same provider and restart together. The worker submits structured text requests with store disabled, with no automatic cross-provider fallback. Demo mode always uses fixtures. To go live configure Supabase, set LOCAL_DEMO=false and NEXT_PUBLIC_LOCAL_DEMO=false and rebuild the frontend. The API key for the unselected provider can remain empty.

## Guides

- [Architecture and data flow](docs/architecture.md)
- [Authentication and Google OAuth](docs/authentication.md)
- [Migrations, seeding and administrator setup](docs/database.md)
- [Gemini setup, quota and retries](docs/gemini-setup.md)
- [Credit transactions](docs/credit-system.md)
- [Deployment checklist](docs/deployment.md)
- [Tests and optional live smoke](docs/testing.md)

This is a locally exercised implementation. Verify hosted authentication, file storage, live quota, model output, browser speech, content quality, privacy notices and operational protections in staging before real use.
