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
