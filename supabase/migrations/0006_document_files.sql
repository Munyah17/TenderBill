-- Tender Bill App — file storage for the compliance document vault
-- Run after 0005_consultant_marketplace.sql.
-- Paid users store the actual files (scans, PDFs) behind each vault entry in a
-- private `documents` bucket. Object paths are `{scope}/{document_id}` where
-- scope is `org-{org_id}` or `user-{user_id}` — the access function gates reads
-- and writes to the owning user or org members only.

alter table public.documents
  add column if not exists file_name text,
  add column if not exists file_size bigint,
  add column if not exists file_type text;

insert into storage.buckets (id, name, public)
values ('documents', 'documents', false)
on conflict (id) do nothing;

create or replace function public.doc_storage_access(object_name text)
returns boolean language plpgsql stable security definer set search_path = '' as $$
declare scope text := split_part(object_name, '/', 1);
begin
  if scope = 'user-' || auth.uid()::text then
    return true;
  end if;
  if scope ~ '^org-[0-9a-fA-F-]{36}$' then
    return public.is_org_member(substring(scope from 5)::uuid);
  end if;
  return false;
exception when others then
  return false;
end;
$$;

create policy docs_objects_select on storage.objects for select to authenticated
  using (bucket_id = 'documents' and public.doc_storage_access(name));
create policy docs_objects_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'documents' and public.doc_storage_access(name));
create policy docs_objects_update on storage.objects for update to authenticated
  using (bucket_id = 'documents' and public.doc_storage_access(name))
  with check (bucket_id = 'documents' and public.doc_storage_access(name));
create policy docs_objects_delete on storage.objects for delete to authenticated
  using (bucket_id = 'documents' and public.doc_storage_access(name));
