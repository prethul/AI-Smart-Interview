# PostgreSQL and storage

Run database/migrations/001.sql and then database/migrations/002_piku.sql once with ON_ERROR_STOP on a fresh PostgreSQL database. In Supabase also run database/supabase.sql in the SQL editor. This creates the private resumes bucket with MIME and file limits. Inspect existing storage policies to ensure no unrelated permissive policy exposes this bucket. Never expose the mate schema in the Data API.

Set DATABASE_URL to a TLS-enabled direct PostgreSQL or session pooler DSN. Use a dedicated database role owning the application schema and tables. RLS is enabled without browser policies. Access is intentionally denied to anon and authenticated database clients. The trusted API role needs owner access and applies per-user authorization. The API and all workers must point to the same schema. No Supabase Auth schema trigger is required.

From backend with its environment configured run `python ../database/seed/bank.py`. Repeating the script skips duplicates. It combines 100 original scenarios with ten question formats for 1,000 English entries. Role, category, language, difficulty, concept lists, rubric and activation are stored per entry. Review the variants before launch. Use /admin/question-bank for JSON import and editing. Five suitable bank items avoid generation. Missing coverage uses one generation job.

After the intended administrator signs in, verify the account UUID in Supabase and the matching profile. Run the following as the database owner using that exact UUID.

~~~sql
update mate.profiles set role='admin' where id='REPLACE_WITH_VERIFIED_UUID' and account_status='active';
~~~

Verify one affected row. Use /admin/users to approve interviewers and manage suspensions. Candidates can share with approved email addresses or create random bearer links. Only the token digest is stored. The owner can revoke from the report. Access is checked again for PDF downloads.

The worker removes expired completed interview details after RETENTION_DAYS. A deleted interview leaves a minimal session record and ledger for billing and daily limits. Resume files remain until explicitly removed or the account is deleted. Configure separate backup, storage and log retention policies. Practice database restoration before launch.
