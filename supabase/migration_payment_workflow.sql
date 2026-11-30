-- Run once for existing databases. Preserves rows and RLS.
BEGIN;
create or replace function public.pay_gate() returns trigger language plpgsql security definer set search_path=public as $$begin if new.id<>old.id or new.created_at is distinct from old.created_at or new.project_id<>old.project_id or new.stage<>old.stage or new.amount<>old.amount then raise exception 'Invoice terms fixed'; end if; if old.status='Verified' then raise exception 'Verified payment immutable'; end if; if new.stage='final' and not exists(select 1 from projects where id=new.project_id and status in ('Ready for Delivery','Completed')) then raise exception 'Final invoice not active'; end if; if not is_admin() then if new.status<>'Waiting Verification' or old.status not in ('Unpaid','Rejected','Waiting Verification') or new.reason<>old.reason then raise exception 'Client can only submit evidence'; end if; else
if new.status='Waiting Verification' then
  if old.status not in ('Unpaid','Rejected','Waiting Verification') or new.reason is distinct from old.reason then raise exception 'Invalid evidence submission'; end if;
elsif new.status in ('Verified','Rejected') then
  if old.status<>'Waiting Verification' or new.proof_path is distinct from old.proof_path then raise exception 'Verify submitted evidence only'; end if;
else raise exception 'Invalid payment status';
end if;
end if; if new.proof_path is null or not exists(select 1 from storage.objects where bucket_id='academic-private' and name=new.proof_path) or split_part(new.proof_path,'/',1)<>new.project_id::text or split_part(new.proof_path,'/',2)<>'proof' then raise exception 'Proof required'; end if; return new; end$$;
COMMIT;
