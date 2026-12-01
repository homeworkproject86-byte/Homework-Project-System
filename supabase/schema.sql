begin;
-- Run once on a NEW Supabase project through SQL Editor.
create table public.profiles(id uuid primary key references auth.users on delete cascade, name text not null, email text not null, role text not null default 'client' check(role in ('admin','client')));
create function public.new_profile() returns trigger language plpgsql security definer set search_path=public as $$begin insert into profiles(id,name,email) values(new.id,coalesce(new.raw_user_meta_data->>'name',new.email),new.email); return new; end$$;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.new_profile();
create function public.is_admin() returns boolean language sql stable security definer set search_path=public as $$select exists(select 1 from profiles where id=auth.uid() and role='admin')$$;
create table public.projects(id uuid primary key default gen_random_uuid(), client_id uuid not null references profiles, title text not null, category text not null check(category in ('Publikasi Jurnal','Pendampingan Skripsi','Revisi Minor','Revisi Medium','Revisi Mayor')), total bigint not null check(total>0), deadline date, status text not null default 'Awaiting Payment' check(status in ('Awaiting Payment','In Progress','Internal Review','Ready for Delivery','Completed','On Hold','Cancelled')), progress int not null default 0 check(progress between 0 and 100), stage integer not null default 0 check(stage between 0 and 12), notes text default '', created_at timestamptz default now());
create table public.payments(id uuid primary key default gen_random_uuid(), project_id uuid not null references projects, stage text not null check(stage in ('initial','final')), amount bigint not null check(amount>0), status text not null default 'Unpaid' check(status in ('Unpaid','Waiting Verification','Verified','Rejected')), proof_path text, reason text default '', created_at timestamptz default now(), unique(project_id,stage));
create table public.documents(id uuid primary key default gen_random_uuid(), project_id uuid references projects not null, name text not null, path text unique not null, kind text not null check(kind in ('source','internal','shared','final')), version int not null default 1 check(version>0), uploader uuid not null default auth.uid() references profiles, created_at timestamptz default now());
create table public.revisions(id uuid primary key default gen_random_uuid(), project_id uuid references projects not null, title text not null, category text not null default 'Pending' check(category in ('Pending','Minor','Medium','Mayor')), status text not null default 'Pending' check(status in ('Pending','In Progress','Review','Completed')), created_at timestamptz default now());
create table public.messages(id uuid primary key default gen_random_uuid(), project_id uuid references projects not null, sender uuid not null default auth.uid() references profiles, body text not null, created_at timestamptz default now());
create table public.tasks(id uuid primary key default gen_random_uuid(), project_id uuid references projects not null, title text not null, assignee uuid references profiles, deadline date, done boolean default false, kind text not null default 'task' check(kind in ('task','qa')), created_at timestamptz default now());
create table public.activity(id bigint generated always as identity primary key, project_id uuid references projects, actor uuid, description text not null, created_at timestamptz default now());
create function public.can_access(pid uuid) returns boolean language sql stable security definer set search_path=public as $$select exists(select 1 from projects where id=pid and (client_id=auth.uid() or is_admin()))$$;
create function public.paid(pid uuid, full_payment boolean default false) returns boolean language sql stable security definer set search_path=public as $$select can_access(pid) and exists(select 1 from payments where project_id=pid and stage='initial' and status='Verified') and (not full_payment or not exists(select 1 from payments where project_id=pid and status<>'Verified'))$$;
create function public.make_invoice() returns trigger language plpgsql security definer set search_path=public as $$declare initial_amount bigint; begin initial_amount:=case when new.category='Publikasi Jurnal' then new.total else ceil(new.total*0.6)::bigint end; insert into payments(project_id,stage,amount) values(new.id,'initial',initial_amount); if initial_amount<new.total then insert into payments(project_id,stage,amount) values(new.id,'final',new.total-initial_amount); end if; return new; end$$;
create trigger create_invoice after insert on projects for each row execute function make_invoice();
create function public.project_gate() returns trigger language plpgsql security definer set search_path=public as $$begin if tg_op='INSERT' then if new.status<>'Awaiting Payment' or new.progress<>0 or new.stage<>0 then raise exception 'Start with unpaid project'; end if; return new; end if; if new.total<>old.total or new.category<>old.category or new.client_id<>old.client_id then raise exception 'Invoice terms cannot change after creation'; end if; if (new.status not in ('Awaiting Payment','Cancelled','On Hold') or new.progress>0 or new.stage<>0) and not paid(new.id) then raise exception 'Initial payment not verified'; end if; if new.status='Ready for Delivery' and not exists(select 1 from documents where project_id=new.id and kind='final') then raise exception 'Upload final document before confirming delivery'; end if; if new.status='Completed' and (not paid(new.id,true) or new.progress<>100 or not exists(select 1 from documents where project_id=new.id and kind='final')) then raise exception 'Full payment, final document and progress of 100 required'; end if; return new; end$$;
create trigger gate_project before insert or update on projects for each row execute function project_gate();
create or replace function public.pay_gate() returns trigger language plpgsql security definer set search_path=public as $$begin if new.id<>old.id or new.created_at is distinct from old.created_at or new.project_id<>old.project_id or new.stage<>old.stage or new.amount<>old.amount then raise exception 'Invoice terms fixed'; end if; if old.status='Verified' then raise exception 'Verified payment immutable'; end if; if new.stage='final' and not exists(select 1 from projects where id=new.project_id and status in ('Ready for Delivery','Completed')) then raise exception 'Final invoice not active'; end if; if not is_admin() then if new.status<>'Waiting Verification' or old.status not in ('Unpaid','Rejected','Waiting Verification') or new.reason<>old.reason then raise exception 'Client can only submit evidence'; end if; else
if new.status='Waiting Verification' then
  if old.status not in ('Unpaid','Rejected','Waiting Verification') or new.reason is distinct from old.reason then raise exception 'Invalid evidence submission'; end if;
elsif new.status in ('Verified','Rejected') then
  if old.status<>'Waiting Verification' or new.proof_path is distinct from old.proof_path then raise exception 'Verify submitted evidence only'; end if;
else raise exception 'Invalid payment status';
end if;
end if; if new.proof_path is null or not exists(select 1 from storage.objects where bucket_id='academic-private' and name=new.proof_path) or split_part(new.proof_path,'/',1)<>new.project_id::text or split_part(new.proof_path,'/',2)<>'proof' then raise exception 'Proof required'; end if; return new; end$$;
create trigger gate_payment before update on payments for each row execute function pay_gate();
create function public.log_change() returns trigger language plpgsql security definer set search_path=public as $$begin insert into activity(project_id,actor,description) values(case when tg_table_name='projects' then new.id else (to_jsonb(new)->>'project_id')::uuid end,auth.uid(),tg_table_name||' · '||tg_op); return new; end$$;
create trigger log_projects after insert or update on projects for each row execute function log_change();
create trigger log_payments after update on payments for each row execute function log_change();
create trigger log_documents after insert on documents for each row execute function log_change();
alter table profiles enable row level security;
create policy profile_read on profiles for select to authenticated using(id=auth.uid() or is_admin());
alter table projects enable row level security;
create policy project_read on projects for select to authenticated using(client_id=auth.uid() or is_admin());
create policy project_create on projects for insert to authenticated with check(is_admin());
create policy project_update on projects for update to authenticated using(is_admin()) with check(is_admin());
alter table payments enable row level security;
create policy payment_read on payments for select to authenticated using(can_access(project_id));
create policy payment_update on payments for update to authenticated using(can_access(project_id)) with check(can_access(project_id));
alter table documents enable row level security;
create function public.document_visible(pid uuid,k text,u uuid) returns boolean language sql stable security definer set search_path=public as $$select can_access(pid) and (is_admin() or k in ('source','shared') or (k='final' and paid(pid,true) and exists(select 1 from projects where id=pid and status in ('Ready for Delivery','Completed'))))$$;
create policy document_read on documents for select to authenticated using(document_visible(project_id,kind,uploader));
create policy document_insert on documents for insert to authenticated with check(can_access(project_id) and uploader=auth.uid() and split_part(path,'/',1)=project_id::text and split_part(path,'/',2)=kind and (is_admin() or kind='source') and (kind<>'final' or paid(project_id)) and exists(select 1 from storage.objects where bucket_id='academic-private' and name=path));
alter table revisions enable row level security;
create policy revision_read on revisions for select to authenticated using(can_access(project_id));
create policy revision_insert on revisions for insert to authenticated with check(can_access(project_id) and paid(project_id) and (is_admin() or (category='Pending' and status='Pending')));
create policy revision_update on revisions for update to authenticated using(is_admin() and paid(project_id)) with check(is_admin() and paid(project_id));
alter table messages enable row level security;
create policy message_read on messages for select to authenticated using(can_access(project_id));
create policy message_insert on messages for insert to authenticated with check(can_access(project_id) and sender=auth.uid());
alter table tasks enable row level security;
create policy task_admin on tasks for all to authenticated using(is_admin() and paid(project_id)) with check(is_admin() and paid(project_id));
alter table activity enable row level security;
create policy log_admin on activity for select to authenticated using(is_admin());
insert into storage.buckets(id,name,public) values('academic-private','academic-private',false);
create function public.storage_upload_allowed(n text) returns boolean language plpgsql stable security definer set search_path=public as $$declare pid uuid; k text; begin pid:=split_part(n,'/',1)::uuid; k:=split_part(n,'/',2); return can_access(pid) and (k in ('source','proof') or (is_admin() and k in ('internal','shared','final') and paid(pid))); exception when invalid_text_representation then return false; end$$;
create policy upload_private on storage.objects for insert to authenticated with check(bucket_id='academic-private' and storage_upload_allowed(name));
create policy read_private on storage.objects for select to authenticated using(bucket_id='academic-private' and (exists(select 1 from public.documents d where d.path=storage.objects.name and document_visible(d.project_id,d.kind,d.uploader)) or exists(select 1 from public.payments p where p.proof_path=storage.objects.name and can_access(p.project_id)) or (owner_id=auth.uid()::text and split_part(name,'/',2) in ('source','proof')) or (is_admin() and storage_upload_allowed(name))));
-- Restrict sensitive helper calls that could reveal payment state to arbitrary users.
revoke execute on function public.paid(uuid,boolean) from public,anon;
grant execute on function public.paid(uuid,boolean) to authenticated;

-- Explicit grants (RLS still applies).
grant usage on schema public to authenticated;
grant select on profiles,projects,payments,documents,revisions,messages,tasks,activity to authenticated;
grant insert on projects,documents,revisions,messages,tasks to authenticated;
grant update on projects,payments,revisions,tasks to authenticated;
grant delete on tasks to authenticated;
commit;
-- Apply to an existing HWP database before deploying the updated frontend.
begin;
alter table public.projects add column if not exists description text not null default '';
alter table public.projects add column if not exists pic_id uuid references public.profiles(id);
alter table public.projects add column if not exists priority text not null default 'Normal' check(priority in ('Rendah','Normal','Tinggi','Mendesak'));
alter table public.projects add column if not exists archived_at timestamptz;
-- Metadata changes do not change payment eligibility or workflow status.
-- Existing payment gates still apply when workflow fields change.
create or replace function public.project_gate() returns trigger language plpgsql security definer set search_path=public as $$
begin
 if new.pic_id is not null and not exists(select 1 from profiles where id=new.pic_id and role='admin') then raise exception 'PIC must be an admin'; end if;
 if length(trim(new.title))=0 then raise exception 'Title required'; end if;
 if tg_op='INSERT' then
  if new.status<>'Awaiting Payment' or new.progress<>0 or new.stage<>0 then raise exception 'Start with unpaid project'; end if;
  return new;
 end if;
 if new.total<>old.total or new.category<>old.category or new.client_id<>old.client_id then raise exception 'Invoice terms cannot change after creation'; end if;
 if new.status is not distinct from old.status and new.progress is not distinct from old.progress and new.stage is not distinct from old.stage then return new; end if;
 if (new.status not in ('Awaiting Payment','Cancelled','On Hold') or new.progress>0 or new.stage<>0) and not paid(new.id) then raise exception 'Initial payment not verified'; end if;
 if new.status='Ready for Delivery' and not exists(select 1 from documents where project_id=new.id and kind='final') then raise exception 'Upload final document before confirming delivery'; end if;
 if new.status='Completed' and (not paid(new.id,true) or new.progress<>100 or not exists(select 1 from documents where project_id=new.id and kind='final')) then raise exception 'Full payment, final document and progress of 100 required'; end if;
 return new;
end $$;
commit;
begin;
alter table public.profiles add column if not exists username text;
create unique index if not exists profiles_username_unique on public.profiles (username) where username is not null;
alter table public.profiles drop constraint if exists profiles_username_format;
alter table public.profiles add constraint profiles_username_format check (username is null or username ~ '^[a-z0-9][a-z0-9_.-]{2,39}$');
-- Only trusted server-side app_metadata supplies the username; public user_metadata cannot assign one.
create or replace function public.new_profile() returns trigger language plpgsql security definer set search_path=public as $$
begin
  insert into public.profiles(id,name,email,username,role)
  values(new.id,coalesce(new.raw_user_meta_data->>'name',new.email),new.email,new.raw_app_meta_data->>'hwp_username','client');
  return new;
end $$;
commit;
BEGIN;
-- Use after project-management and payment-workflow migrations.
CREATE OR REPLACE FUNCTION public.project_gate() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF new.pic_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM profiles WHERE id=new.pic_id AND role='admin') THEN RAISE EXCEPTION 'PIC must be an admin'; END IF;
 IF length(trim(new.title))=0 THEN RAISE EXCEPTION 'Title required'; END IF;
 IF TG_OP='INSERT' THEN
   IF new.status<>'Awaiting Payment' OR new.progress<>0 OR new.stage<>0 THEN RAISE EXCEPTION 'Start with unpaid project'; END IF;
   RETURN new;
 END IF;
 IF new.total<>old.total OR new.category<>old.category OR new.client_id<>old.client_id THEN RAISE EXCEPTION 'Invoice terms fixed'; END IF;
 IF new.status=old.status AND new.progress=old.progress AND new.stage=old.stage THEN RETURN new; END IF;
 IF old.archived_at IS NOT NULL OR old.status IN ('Completed','Cancelled') THEN RAISE EXCEPTION 'Project is locked'; END IF;
 IF new.status<>old.status AND NOT (
   (old.status='Awaiting Payment' AND new.status IN ('In Progress','On Hold','Cancelled')) OR
   (old.status='In Progress' AND new.status IN ('Internal Review','On Hold','Cancelled')) OR
   (old.status='Internal Review' AND new.status IN ('In Progress','Ready for Delivery','On Hold','Cancelled')) OR
   (old.status='Ready for Delivery' AND new.status IN ('Internal Review','Completed','On Hold')) OR
   (old.status='On Hold' AND new.status IN ('Awaiting Payment','In Progress','Cancelled'))
 ) THEN RAISE EXCEPTION 'Invalid project status transition'; END IF;
 IF (new.status NOT IN ('Awaiting Payment','On Hold','Cancelled') OR new.progress>0 OR new.stage>0) AND NOT paid(new.id) THEN RAISE EXCEPTION 'Initial payment not verified'; END IF;
 IF new.status IN ('Ready for Delivery','Completed') THEN
   IF new.progress<>100 OR NOT EXISTS (SELECT 1 FROM documents WHERE project_id=new.id AND kind='final') THEN RAISE EXCEPTION '100%% progress and final document required'; END IF;
   IF NOT EXISTS (SELECT 1 FROM tasks WHERE project_id=new.id AND kind='qa') OR EXISTS (SELECT 1 FROM tasks WHERE project_id=new.id AND kind='qa' AND done IS DISTINCT FROM true) THEN RAISE EXCEPTION 'All QA checks must be completed'; END IF;
 END IF;
 IF new.status='Completed' AND NOT paid(new.id,true) THEN RAISE EXCEPTION 'Full payment required'; END IF;
 RETURN new;
END $$;
-- Prevent transaction changes for cancelled or archived projects.
CREATE OR REPLACE FUNCTION public.payment_project_guard() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF EXISTS (SELECT 1 FROM projects WHERE id=old.project_id AND (archived_at IS NOT NULL OR status='Cancelled')) THEN RAISE EXCEPTION 'Payment unavailable for archived or cancelled project'; END IF;
 RETURN new;
END $$;
DROP TRIGGER IF EXISTS payment_project_guard ON public.payments;
CREATE TRIGGER payment_project_guard BEFORE UPDATE ON public.payments FOR EACH ROW EXECUTE FUNCTION public.payment_project_guard();
COMMIT;

BEGIN;
ALTER TABLE public.projects ADD COLUMN IF NOT EXISTS completed_steps integer;
ALTER TABLE public.projects ALTER COLUMN completed_steps SET DEFAULT 0;
-- Use after project-management and payment-workflow migrations.
CREATE OR REPLACE FUNCTION public.project_gate() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE n integer;
BEGIN
 n:=CASE new.category WHEN 'Publikasi Jurnal' THEN 13 WHEN 'Pendampingan Skripsi' THEN 8 WHEN 'Revisi Minor' THEN 4 WHEN 'Revisi Medium' THEN 5 WHEN 'Revisi Mayor' THEN 6 END;
 IF new.pic_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM profiles WHERE id=new.pic_id AND role='admin') THEN RAISE EXCEPTION 'PIC must be an admin'; END IF;
 IF length(trim(new.title))=0 THEN RAISE EXCEPTION 'Title required'; END IF;
 IF TG_OP='INSERT' THEN
   IF coalesce(new.completed_steps,0)<>0 THEN RAISE EXCEPTION 'New checklist must be empty'; END IF;
   new.completed_steps:=0;
   IF new.status<>'Awaiting Payment' OR new.progress<>0 OR new.stage<>0 THEN RAISE EXCEPTION 'Start with unpaid project'; END IF;
   RETURN new;
 END IF;
 IF new.total<>old.total OR new.category<>old.category OR new.client_id<>old.client_id THEN RAISE EXCEPTION 'Invoice terms fixed'; END IF;
 IF new.completed_steps IS DISTINCT FROM old.completed_steps THEN
   IF old.archived_at IS NOT NULL OR old.status NOT IN ('In Progress','Internal Review') OR NOT paid(new.id) THEN RAISE EXCEPTION 'Checklist locked'; END IF;
   IF new.completed_steps IS NULL OR new.completed_steps<0 OR new.completed_steps>n OR abs(new.completed_steps-coalesce(old.completed_steps,0))<>1 THEN RAISE EXCEPTION 'Tick stages sequentially'; END IF;
   new.progress:=round(new.completed_steps*100.0/n)::integer;
   new.stage:=least(new.completed_steps,n-1);
 ELSE
   IF new.progress IS DISTINCT FROM old.progress OR new.stage IS DISTINCT FROM old.stage THEN RAISE EXCEPTION 'Progress calculated from checklist'; END IF;
 END IF;
 IF new.status=old.status AND new.progress=old.progress AND new.stage=old.stage AND new.completed_steps IS NOT DISTINCT FROM old.completed_steps THEN RETURN new; END IF;
 IF old.archived_at IS NOT NULL OR old.status IN ('Completed','Cancelled') THEN RAISE EXCEPTION 'Project is locked'; END IF;
 IF new.status<>old.status AND NOT (
   (old.status='Awaiting Payment' AND new.status IN ('In Progress','On Hold','Cancelled')) OR
   (old.status='In Progress' AND new.status IN ('Internal Review','On Hold','Cancelled')) OR
   (old.status='Internal Review' AND new.status IN ('In Progress','Ready for Delivery','On Hold','Cancelled')) OR
   (old.status='Ready for Delivery' AND new.status IN ('Internal Review','Completed','On Hold')) OR
   (old.status='On Hold' AND new.status IN ('Awaiting Payment','In Progress','Cancelled'))
 ) THEN RAISE EXCEPTION 'Invalid project status transition'; END IF;
 IF (new.status NOT IN ('Awaiting Payment','On Hold','Cancelled') OR new.progress>0 OR new.stage>0) AND NOT paid(new.id) THEN RAISE EXCEPTION 'Initial payment not verified'; END IF;
 IF new.status IN ('Ready for Delivery','Completed') THEN
   IF new.completed_steps IS DISTINCT FROM n OR new.progress<>100 OR NOT EXISTS (SELECT 1 FROM documents WHERE project_id=new.id AND kind='final') THEN RAISE EXCEPTION '100%% progress and final document required'; END IF;
   IF NOT EXISTS (SELECT 1 FROM tasks WHERE project_id=new.id AND kind='qa') OR EXISTS (SELECT 1 FROM tasks WHERE project_id=new.id AND kind='qa' AND done IS DISTINCT FROM true) THEN RAISE EXCEPTION 'All QA checks must be completed'; END IF;
 END IF;
 IF new.status='Completed' AND NOT paid(new.id,true) THEN RAISE EXCEPTION 'Full payment required'; END IF;
 RETURN new;
END $$;
COMMIT;

BEGIN;
ALTER TABLE public.projects ADD COLUMN IF NOT EXISTS payment_mode text;
UPDATE public.projects p SET payment_mode=CASE WHEN EXISTS(SELECT 1 FROM public.payments y WHERE y.project_id=p.id AND y.stage='final') THEN 'dp' ELSE 'full' END WHERE payment_mode IS NULL;
ALTER TABLE public.projects ALTER COLUMN payment_mode SET DEFAULT 'dp';
ALTER TABLE public.projects ALTER COLUMN payment_mode SET NOT NULL;
ALTER TABLE public.projects DROP CONSTRAINT IF EXISTS projects_payment_mode_check;
ALTER TABLE public.projects ADD CONSTRAINT projects_payment_mode_check CHECK(payment_mode IN ('dp','full'));

CREATE OR REPLACE FUNCTION public.make_invoice() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE initial_amount bigint;
BEGIN
 initial_amount:=CASE WHEN new.payment_mode='full' THEN new.total ELSE ceil(new.total*0.6)::bigint END;
 INSERT INTO payments(project_id,stage,amount) VALUES(new.id,'initial',initial_amount);
 IF initial_amount<new.total THEN INSERT INTO payments(project_id,stage,amount) VALUES(new.id,'final',new.total-initial_amount); END IF;
 RETURN new;
END $$;

-- Direct editing of plan is prevented unless existing invoices already match the requested plan.
CREATE OR REPLACE FUNCTION public.guard_payment_mode() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE initial_amount bigint;
BEGIN
 IF new.payment_mode IS DISTINCT FROM old.payment_mode THEN
  initial_amount:=CASE WHEN new.payment_mode='full' THEN new.total ELSE ceil(new.total*0.6)::bigint END;
  IF old.status<>'Awaiting Payment' OR old.archived_at IS NOT NULL
    OR EXISTS(SELECT 1 FROM payments WHERE project_id=old.id AND (status<>'Unpaid' OR proof_path IS NOT NULL))
    OR NOT EXISTS(SELECT 1 FROM payments WHERE project_id=old.id AND stage='initial' AND amount=initial_amount)
    OR (initial_amount<new.total AND NOT EXISTS(SELECT 1 FROM payments WHERE project_id=old.id AND stage='final' AND amount=new.total-initial_amount))
    OR (initial_amount=new.total AND EXISTS(SELECT 1 FROM payments WHERE project_id=old.id AND stage='final'))
  THEN RAISE EXCEPTION 'Payment plan cannot be changed directly'; END IF;
 END IF;
 RETURN new;
END $$;
DROP TRIGGER IF EXISTS guard_payment_mode ON public.projects;
CREATE TRIGGER guard_payment_mode BEFORE UPDATE ON public.projects FOR EACH ROW EXECUTE FUNCTION public.guard_payment_mode();

CREATE OR REPLACE FUNCTION public.set_payment_plan(pid uuid,mode text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE p projects%ROWTYPE; initial_amount bigint;
BEGIN
 IF NOT is_admin() THEN RAISE EXCEPTION 'Admin only'; END IF;
 IF mode IS NULL OR mode NOT IN ('dp','full') THEN RAISE EXCEPTION 'Invalid payment plan'; END IF;
 SELECT * INTO p FROM projects WHERE id=pid FOR UPDATE;
 IF NOT FOUND OR p.status<>'Awaiting Payment' OR p.archived_at IS NOT NULL THEN RAISE EXCEPTION 'Project cannot change invoice'; END IF;
 PERFORM 1 FROM payments WHERE project_id=pid FOR UPDATE;
 IF EXISTS(SELECT 1 FROM payments WHERE project_id=pid AND (status<>'Unpaid' OR proof_path IS NOT NULL)) THEN RAISE EXCEPTION 'Evidence or payment already recorded'; END IF;
 IF p.payment_mode=mode THEN RETURN; END IF;
 initial_amount:=CASE WHEN mode='full' THEN p.total ELSE ceil(p.total*0.6)::bigint END;
 DELETE FROM payments WHERE project_id=pid;
 INSERT INTO payments(project_id,stage,amount) VALUES(pid,'initial',initial_amount);
 IF initial_amount<p.total THEN INSERT INTO payments(project_id,stage,amount) VALUES(pid,'final',p.total-initial_amount); END IF;
 UPDATE projects SET payment_mode=mode WHERE id=pid;
END $$;
REVOKE ALL ON FUNCTION public.set_payment_plan(uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.set_payment_plan(uuid,text) TO authenticated;

-- Admin verification of the initial invoice is also approval to begin work.
CREATE OR REPLACE FUNCTION public.start_verified_project() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF old.status<>'Verified' AND new.status='Verified' AND new.stage='initial' THEN
  UPDATE projects SET status='In Progress' WHERE id=new.project_id AND status='Awaiting Payment' AND archived_at IS NULL;
 END IF;
 RETURN new;
END $$;
DROP TRIGGER IF EXISTS start_verified_project ON public.payments;
CREATE TRIGGER start_verified_project AFTER UPDATE ON public.payments FOR EACH ROW EXECUTE FUNCTION public.start_verified_project();

-- Keep profile aligned with administrator-managed Auth identity; username comes only from trusted app metadata.
CREATE OR REPLACE FUNCTION public.sync_client_identity() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 UPDATE profiles SET name=coalesce(nullif(trim(new.raw_app_meta_data->>'hwp_name'),''),name),
 email=coalesce(new.email,email),username=new.raw_app_meta_data->>'hwp_username'
 WHERE id=new.id AND role='client';
 RETURN new;
END $$;
DROP TRIGGER IF EXISTS sync_client_identity ON auth.users;
CREATE TRIGGER sync_client_identity AFTER UPDATE OF email,raw_user_meta_data,raw_app_meta_data ON auth.users FOR EACH ROW EXECUTE FUNCTION public.sync_client_identity();
COMMIT;

BEGIN;
SET LOCAL lock_timeout = '5s';
ALTER TABLE public.payments ADD COLUMN IF NOT EXISTS reported_amount bigint;
ALTER TABLE public.payments ADD COLUMN IF NOT EXISTS received_amount bigint;
ALTER TABLE public.payments ADD COLUMN IF NOT EXISTS reviewed_by uuid;
ALTER TABLE public.payments ADD COLUMN IF NOT EXISTS reviewed_at timestamptz;
create or replace function public.pay_gate() returns trigger language plpgsql security definer set search_path=public as $$begin if new.id<>old.id or new.created_at is distinct from old.created_at or new.project_id<>old.project_id or new.stage<>old.stage or new.amount<>old.amount then raise exception 'Invoice terms fixed'; end if; if old.status='Verified' then raise exception 'Verified payment immutable'; end if; if new.stage='final' and not exists(select 1 from projects where id=new.project_id and status in ('Ready for Delivery','Completed')) then raise exception 'Final invoice not active'; end if; if not is_admin() then if new.status<>'Waiting Verification' or old.status not in ('Unpaid','Rejected','Waiting Verification') or new.reason<>old.reason then raise exception 'Client can only submit evidence'; end if; else
if new.status='Waiting Verification' then
  if old.status not in ('Unpaid','Rejected','Waiting Verification') or new.reason is distinct from old.reason then raise exception 'Invalid evidence submission'; end if;
elsif new.status in ('Verified','Rejected') then
  if old.status<>'Waiting Verification' or new.proof_path is distinct from old.proof_path then raise exception 'Verify submitted evidence only'; end if;
else raise exception 'Invalid payment status';
end if;
end if; if new.status='Waiting Verification' then
  if new.reported_amount is null or new.reported_amount<=0 then raise exception 'Reported transfer amount required'; end if;
  new.received_amount:=null; new.reviewed_by:=null; new.reviewed_at:=null;
 elsif new.status in ('Verified','Rejected') then
  if not is_admin() or new.reported_amount is distinct from old.reported_amount then raise exception 'Admin review only'; end if;
  if new.status='Verified' and new.received_amount is distinct from new.amount then raise exception 'Bank amount must equal invoice'; end if;
  if new.received_amount<0 then raise exception 'Invalid bank amount'; end if;
  if new.status='Rejected' and length(trim(coalesce(new.reason,'')))=0 then raise exception 'Rejection reason required'; end if;
  new.reviewed_by:=auth.uid(); new.reviewed_at:=now();
 end if;
 if new.proof_path is null or not exists(select 1 from storage.objects where bucket_id='academic-private' and name=new.proof_path) or split_part(new.proof_path,'/',1)<>new.project_id::text or split_part(new.proof_path,'/',2)<>'proof' then raise exception 'Proof required'; end if; return new; end$$;
COMMIT;
BEGIN;
SET LOCAL lock_timeout = '5s';
ALTER TABLE public.documents ADD COLUMN IF NOT EXISTS link_url text;
ALTER TABLE public.documents ADD COLUMN IF NOT EXISTS review_note text;
ALTER TABLE public.documents ALTER COLUMN path DROP NOT NULL;
ALTER TABLE public.documents DROP CONSTRAINT IF EXISTS document_content_check;
ALTER TABLE public.documents ADD CONSTRAINT document_content_check CHECK (
 (path IS NOT NULL AND link_url IS NULL)
 OR (path IS NULL AND kind='shared' AND link_url IS NOT NULL AND link_url ~ '^https://[^[:space:]]+$' AND length(link_url)<=4096)
);
DROP POLICY IF EXISTS document_insert ON public.documents;
CREATE POLICY document_insert ON public.documents FOR INSERT TO authenticated WITH CHECK (
 can_access(project_id) AND uploader=auth.uid()
 AND (
   (kind='source' AND path IS NOT NULL AND link_url IS NULL)
   OR (is_admin() AND kind IN ('internal','shared','final') AND paid(project_id))
 )
 AND (
   (path IS NOT NULL AND link_url IS NULL AND split_part(path,'/',1)=project_id::text AND split_part(path,'/',2)=kind
    AND EXISTS(SELECT 1 FROM storage.objects WHERE bucket_id='academic-private' AND name=path))
   OR (path IS NULL AND kind='shared' AND link_url IS NOT NULL AND is_admin())
 )
);
-- Existing document_read policy already exposes shared documents only to authorized project members.
COMMIT;

BEGIN;
SET LOCAL lock_timeout = '5s';
ALTER TABLE public.projects DROP CONSTRAINT IF EXISTS projects_payment_mode_check;
ALTER TABLE public.projects ADD CONSTRAINT projects_payment_mode_check CHECK(payment_mode IN ('dp','dp50','full'));

CREATE OR REPLACE FUNCTION public.make_invoice() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE initial_amount bigint;
BEGIN
 initial_amount:=CASE WHEN new.payment_mode='full' THEN new.total WHEN new.payment_mode='dp50' THEN ceil(new.total*0.5)::bigint ELSE ceil(new.total*0.6)::bigint END;
 INSERT INTO payments(project_id,stage,amount) VALUES(new.id,'initial',initial_amount);
 IF initial_amount<new.total THEN INSERT INTO payments(project_id,stage,amount) VALUES(new.id,'final',new.total-initial_amount); END IF;
 RETURN new;
END $$;

-- Direct editing of plan is prevented unless existing invoices already match the requested plan.
CREATE OR REPLACE FUNCTION public.guard_payment_mode() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE initial_amount bigint;
BEGIN
 IF new.payment_mode IS DISTINCT FROM old.payment_mode THEN
  initial_amount:=CASE WHEN new.payment_mode='full' THEN new.total WHEN new.payment_mode='dp50' THEN ceil(new.total*0.5)::bigint ELSE ceil(new.total*0.6)::bigint END;
  IF old.status<>'Awaiting Payment' OR old.archived_at IS NOT NULL
    OR EXISTS(SELECT 1 FROM payments WHERE project_id=old.id AND (status<>'Unpaid' OR proof_path IS NOT NULL))
    OR NOT EXISTS(SELECT 1 FROM payments WHERE project_id=old.id AND stage='initial' AND amount=initial_amount)
    OR (initial_amount<new.total AND NOT EXISTS(SELECT 1 FROM payments WHERE project_id=old.id AND stage='final' AND amount=new.total-initial_amount))
    OR (initial_amount=new.total AND EXISTS(SELECT 1 FROM payments WHERE project_id=old.id AND stage='final'))
  THEN RAISE EXCEPTION 'Payment plan cannot be changed directly'; END IF;
 END IF;
 RETURN new;
END $$;
DROP TRIGGER IF EXISTS guard_payment_mode ON public.projects;
CREATE TRIGGER guard_payment_mode BEFORE UPDATE ON public.projects FOR EACH ROW EXECUTE FUNCTION public.guard_payment_mode();

CREATE OR REPLACE FUNCTION public.set_payment_plan(pid uuid,mode text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE p projects%ROWTYPE; initial_amount bigint;
BEGIN
 IF NOT is_admin() THEN RAISE EXCEPTION 'Admin only'; END IF;
 IF mode IS NULL OR mode NOT IN ('dp','dp50','full') THEN RAISE EXCEPTION 'Invalid payment plan'; END IF;
 SELECT * INTO p FROM projects WHERE id=pid FOR UPDATE;
 IF NOT FOUND OR p.status<>'Awaiting Payment' OR p.archived_at IS NOT NULL THEN RAISE EXCEPTION 'Project cannot change invoice'; END IF;
 PERFORM 1 FROM payments WHERE project_id=pid FOR UPDATE;
 IF EXISTS(SELECT 1 FROM payments WHERE project_id=pid AND (status<>'Unpaid' OR proof_path IS NOT NULL)) THEN RAISE EXCEPTION 'Evidence or payment already recorded'; END IF;
 IF p.payment_mode=mode THEN RETURN; END IF;
 initial_amount:=CASE WHEN mode='full' THEN p.total WHEN mode='dp50' THEN ceil(p.total*0.5)::bigint ELSE ceil(p.total*0.6)::bigint END;
 DELETE FROM payments WHERE project_id=pid;
 INSERT INTO payments(project_id,stage,amount) VALUES(pid,'initial',initial_amount);
 IF initial_amount<p.total THEN INSERT INTO payments(project_id,stage,amount) VALUES(pid,'final',p.total-initial_amount); END IF;
 UPDATE projects SET payment_mode=mode WHERE id=pid;
END $$;
REVOKE ALL ON FUNCTION public.set_payment_plan(uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.set_payment_plan(uuid,text) TO authenticated;

-- Full payment requires the verified invoices to cover the entire project total.
CREATE OR REPLACE FUNCTION public.paid(pid uuid, full_payment boolean DEFAULT false)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT can_access(pid)
 AND EXISTS(SELECT 1 FROM payments WHERE project_id=pid AND stage='initial' AND status='Verified')
 AND (NOT full_payment OR (
   NOT EXISTS(SELECT 1 FROM payments WHERE project_id=pid AND status<>'Verified')
   AND (SELECT coalesce(sum(amount),0) FROM payments WHERE project_id=pid AND status='Verified')=(SELECT total FROM projects WHERE id=pid)
 ));
$$;
-- Existing document and Storage policies call paid(pid,true) for final files.
COMMIT;
