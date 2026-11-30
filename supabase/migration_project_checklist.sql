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
