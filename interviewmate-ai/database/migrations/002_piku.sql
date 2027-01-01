begin;
set local search_path=mate,pg_catalog;
alter table profiles add column if not exists theme text check(theme in ('sage','coffee','midnight'));
alter table interviews add column if not exists live_voice boolean not null default false;
alter table interviews add column if not exists interaction_id text;
commit;
