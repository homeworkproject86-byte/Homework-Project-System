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
