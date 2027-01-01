-- Run in Supabase only. All object operations go through the authenticated API.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('resumes','resumes',false,2097152,array['application/pdf','application/vnd.openxmlformats-officedocument.wordprocessingml.document'])
on conflict (id) do update set public=false,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;
revoke all on schema mate from anon,authenticated;
revoke all on all tables in schema mate from anon,authenticated;
revoke all on all functions in schema mate from anon,authenticated;
