begin;
create schema mate;
revoke all on schema mate from public;
set local search_path=mate,public;
create table profiles(id uuid primary key,email text unique not null,full_name text default '',avatar_url text,role text default 'candidate' check(role in ('admin','candidate','interviewer')),account_status text default 'active',experience_level text default 'Student',preferred_language text default 'English',target_job_role text default '',education text default '',skills text default '',goals text default '',onboarded boolean default false,created_at timestamptz default now(),updated_at timestamptz default now());
create table credit_wallets(id uuid primary key default gen_random_uuid(),user_id uuid unique references profiles on delete cascade,balance int not null default 0 check(balance>=0),reserved_credits int not null default 0 check(reserved_credits between 0 and balance),total_earned int default 0,total_spent int default 0,updated_at timestamptz default now());
create table resumes(id uuid primary key default gen_random_uuid(),user_id uuid references profiles on delete cascade,file_name text,storage_path text,sanitized_text text,extracted_skills text[],created_at timestamptz default now());
create table interviews(id uuid primary key default gen_random_uuid(),user_id uuid references profiles on delete cascade,resume_id uuid references resumes on delete set null,request_id uuid,job_role text,experience_level text,interview_type text,difficulty text,language text,personality text,context text,status text default 'waiting',credit_cost int check(credit_cost>0),duration int,question_count int,answer_time int,current_number int default 1,question_at timestamptz,started_at timestamptz,expires_at timestamptz,completed_at timestamptz,created_at timestamptz default now(),deleted boolean default false,unique(user_id,request_id));
create unique index one_session on interviews(user_id) where status in ('waiting','preparing','ready','active');
create index history on interviews(user_id,started_at desc);
create table credit_transactions(id uuid primary key default gen_random_uuid(),user_id uuid references profiles on delete cascade,interview_id uuid references interviews,transaction_type text,amount int,balance_after int,description text,idempotency_key text unique not null,created_at timestamptz default now());
create index ledger on credit_transactions(user_id,created_at);
create function immutable_entry() returns trigger language plpgsql as $$begin
if tg_op='DELETE' and pg_trigger_depth()>1 then return old; end if;
raise exception 'Immutable ledger';end$$;
create trigger ledger_guard before update or delete on credit_transactions for each row execute function immutable_entry();
create function post_credit(uid uuid,iid uuid,kind text,delta int,reason text,k text) returns boolean language plpgsql set search_path=mate,pg_catalog as $$
declare b int;
begin
select balance into strict b from credit_wallets where user_id=uid for update;
insert into credit_transactions(user_id,interview_id,transaction_type,amount,balance_after,description,idempotency_key)
values(uid,iid,kind,delta,b+delta,reason,k) on conflict(idempotency_key) do nothing;
if not found then return false;end if;
update credit_wallets set balance=b+delta,total_earned=total_earned+greatest(delta,0),total_spent=total_spent-least(delta,0),updated_at=now() where user_id=uid;
return true; end$$;
create table credit_reservations(id uuid primary key default gen_random_uuid(),user_id uuid references profiles on delete cascade,interview_id uuid unique references interviews on delete cascade,amount int check(amount>0),status text default 'reserved',expires_at timestamptz,created_at timestamptz default now());
create table question_bank(id uuid primary key default gen_random_uuid(),job_role text,category text,difficulty text,language text,question text,expected_concepts text[],rubric text[],active boolean default true,unique(job_role,question,language));
create table interview_questions(id uuid primary key default gen_random_uuid(),interview_id uuid references interviews on delete cascade,question_number int,question_text text,category text,difficulty text,expected_concepts text[],evaluation_rubric text[],time_limit int,unique(interview_id,question_number));
create table interview_answers(id uuid primary key default gen_random_uuid(),interview_id uuid references interviews on delete cascade,question_id uuid unique references interview_questions on delete cascade,answer_text text,answer_duration int,skipped boolean,submitted_at timestamptz default now());
create table interview_evaluations(id uuid primary key default gen_random_uuid(),interview_id uuid unique references interviews on delete cascade,overall_score int check(overall_score between 0 and 100),technical_score int check(technical_score between 0 and 100),communication_score int check(communication_score between 0 and 100),problem_solving_score int check(problem_solving_score between 0 and 100),relevance_score int check(relevance_score between 0 and 100),completeness_score int check(completeness_score between 0 and 100),strengths text[],improvements text[],topics text[],learning_plan text[],summary text,model_version text,created_at timestamptz default now());
create table question_evaluations(id uuid primary key default gen_random_uuid(),evaluation_id uuid references interview_evaluations on delete cascade,question_id uuid unique references interview_questions on delete cascade,score int check(score between 0 and 100),feedback text,correct_concepts text[],missing_concepts text[],suggested_answer text,tips text);
create table interview_slots(id uuid primary key default gen_random_uuid(),interview_id uuid unique references interviews on delete cascade,user_id uuid unique references profiles on delete cascade,status text default 'held',heartbeat_at timestamptz default now(),expires_at timestamptz);
create table interview_queue(id uuid primary key default gen_random_uuid(),user_id uuid unique references profiles on delete cascade,interview_id uuid unique references interviews on delete cascade,status text default 'waiting',joined_at timestamptz default now(),expires_at timestamptz);
create table ai_jobs(id uuid primary key default gen_random_uuid(),interview_id uuid references interviews on delete cascade,operation_type text,priority int,status text default 'queued',attempt_count int default 0,idempotency_key text unique,scheduled_at timestamptz default now(),lease_expires_at timestamptz,created_at timestamptz default now());
create index dispatch on ai_jobs(status,priority,scheduled_at);
create table api_usage_logs(id uuid primary key default gen_random_uuid(),interview_id uuid references interviews on delete set null,operation_type text,model text,input_tokens int,output_tokens int,status text,latency_ms int,created_at timestamptz default now());
create index quota on api_usage_logs(created_at);
create table reports(id uuid primary key default gen_random_uuid(),user_id uuid references profiles on delete cascade,interview_id uuid unique references interviews on delete cascade,evaluation_id uuid references interview_evaluations on delete cascade,pdf_storage_path text,created_at timestamptz default now());
create table report_shares(id uuid primary key default gen_random_uuid(),report_id uuid references reports on delete cascade,owner_id uuid references profiles on delete cascade,reviewer_id uuid references profiles on delete cascade,token_hash text unique,include_answers boolean,allow_download boolean,expires_at timestamptz,revoked_at timestamptz);
create table report_access_logs(id uuid primary key default gen_random_uuid(),share_id uuid references report_shares on delete cascade,action text,created_at timestamptz default now());
create table reviewer_notes(id uuid primary key default gen_random_uuid(),share_id uuid references report_shares on delete cascade,reviewer_id uuid references profiles on delete cascade,note text,created_at timestamptz default now());
create table notifications(id uuid primary key default gen_random_uuid(),user_id uuid references profiles on delete cascade,message text,created_at timestamptz default now());
create table system_settings(id uuid primary key default gen_random_uuid(),key text unique,value jsonb);
create table admin_audit_logs(id uuid primary key default gen_random_uuid(),admin_id uuid references profiles on delete set null,action text,reason text,created_at timestamptz default now());
create table rate_limits(bucket text primary key,hits int,until_at timestamptz);
do $$declare t text;begin for t in select tablename from pg_tables where schemaname='mate' loop execute format('alter table mate.%I enable row level security',t);end loop;end$$;
revoke all on all tables in schema mate from public;
revoke all on all functions in schema mate from public;
commit;
