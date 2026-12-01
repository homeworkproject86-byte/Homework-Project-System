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
