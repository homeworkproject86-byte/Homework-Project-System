BEGIN;
SET LOCAL lock_timeout = '5s';

ALTER TABLE public.projects ADD COLUMN IF NOT EXISTS payment_mode_value numeric;
ALTER TABLE public.projects DROP CONSTRAINT IF EXISTS projects_payment_mode_check;
ALTER TABLE public.projects ADD CONSTRAINT projects_payment_mode_check CHECK (
  (payment_mode IN ('dp', 'dp50', 'full') AND payment_mode_value IS NULL)
  OR (payment_mode = 'dp_percent' AND payment_mode_value IS NOT NULL
      AND payment_mode_value BETWEEN 0.01 AND 99.99 AND payment_mode_value = round(payment_mode_value, 2))
  OR (payment_mode = 'dp_nominal' AND payment_mode_value IS NOT NULL
      AND payment_mode_value > 0 AND payment_mode_value < total AND payment_mode_value = trunc(payment_mode_value))
);

CREATE OR REPLACE FUNCTION public.initial_payment_amount(project_total bigint, scheme text, entered_value numeric)
RETURNS bigint LANGUAGE plpgsql IMMUTABLE SET search_path = '' AS $$
DECLARE amount bigint;
BEGIN
  CASE scheme
    WHEN 'full' THEN RETURN project_total;
    WHEN 'dp' THEN RETURN ceil(project_total * 0.6)::bigint;
    WHEN 'dp50' THEN RETURN ceil(project_total * 0.5)::bigint;
    WHEN 'dp_percent' THEN
      IF entered_value IS NULL OR entered_value NOT BETWEEN 0.01 AND 99.99
         OR entered_value <> round(entered_value, 2) THEN
        RAISE EXCEPTION 'Isi persentase DP antara 0,01 dan 99,99 dengan maksimal dua desimal.';
      END IF;
      amount := ceil(project_total * entered_value / 100)::bigint;
    WHEN 'dp_nominal' THEN
      IF entered_value IS NULL OR NOT (entered_value > 0 AND entered_value < project_total)
         OR entered_value <> trunc(entered_value) THEN
        RAISE EXCEPTION 'Nominal DP harus berupa rupiah bulat dan kurang dari total biaya.';
      END IF;
      amount := entered_value::bigint;
    ELSE RAISE EXCEPTION 'Skema pembayaran tidak dikenal.';
  END CASE;
  IF amount >= project_total THEN
    RAISE EXCEPTION 'Hasil pembulatan DP harus menyisakan tagihan pelunasan.';
  END IF;
  RETURN amount;
END $$;

CREATE OR REPLACE FUNCTION public.make_invoice() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE initial_amount bigint;
BEGIN
  initial_amount := public.initial_payment_amount(new.total, new.payment_mode, new.payment_mode_value);
  INSERT INTO public.payments(project_id, stage, amount) VALUES (new.id, 'initial', initial_amount);
  IF initial_amount < new.total THEN
    INSERT INTO public.payments(project_id, stage, amount) VALUES (new.id, 'final', new.total - initial_amount);
  END IF;
  RETURN new;
END $$;

CREATE OR REPLACE FUNCTION public.guard_payment_mode() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE initial_amount bigint;
BEGIN
  IF (new.payment_mode, new.payment_mode_value) IS DISTINCT FROM (old.payment_mode, old.payment_mode_value) THEN
    initial_amount := public.initial_payment_amount(new.total, new.payment_mode, new.payment_mode_value);
    IF old.status <> 'Awaiting Payment' OR old.archived_at IS NOT NULL
       OR EXISTS (SELECT 1 FROM public.payments WHERE project_id=old.id AND (status<>'Unpaid' OR proof_path IS NOT NULL))
       OR NOT EXISTS (SELECT 1 FROM public.payments WHERE project_id=old.id AND stage='initial' AND amount=initial_amount)
       OR (initial_amount < new.total AND NOT EXISTS (
         SELECT 1 FROM public.payments WHERE project_id=old.id AND stage='final' AND amount=new.total-initial_amount
       ))
       OR (initial_amount = new.total AND EXISTS (SELECT 1 FROM public.payments WHERE project_id=old.id AND stage='final'))
    THEN
      RAISE EXCEPTION 'Ubah skema melalui pengaturan invoice sebelum bukti pembayaran masuk.';
    END IF;
  END IF;
  RETURN new;
END $$;

CREATE OR REPLACE FUNCTION public.set_payment_plan_value(pid uuid, mode text, entered_value numeric)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  target public.projects%ROWTYPE;
  initial_amount bigint;
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'Aksi ini hanya untuk Admin.' USING ERRCODE='42501'; END IF;
  SELECT * INTO target FROM public.projects WHERE id=pid FOR UPDATE;
  IF NOT FOUND OR target.status <> 'Awaiting Payment' OR target.archived_at IS NOT NULL THEN
    RAISE EXCEPTION 'Skema pembayaran proyek ini sudah terkunci.';
  END IF;
  PERFORM 1 FROM public.payments WHERE project_id=pid FOR UPDATE;
  IF EXISTS (SELECT 1 FROM public.payments WHERE project_id=pid AND (status<>'Unpaid' OR proof_path IS NOT NULL)) THEN
    RAISE EXCEPTION 'Skema sudah terkunci karena bukti atau pembayaran telah tercatat.';
  END IF;
  IF (target.payment_mode, target.payment_mode_value) IS NOT DISTINCT FROM (mode, entered_value) THEN RETURN; END IF;
  initial_amount := public.initial_payment_amount(target.total, mode, entered_value);
  DELETE FROM public.payments WHERE project_id=pid;
  INSERT INTO public.payments(project_id, stage, amount) VALUES (pid, 'initial', initial_amount);
  IF initial_amount < target.total THEN
    INSERT INTO public.payments(project_id, stage, amount) VALUES (pid, 'final', target.total-initial_amount);
  END IF;
  UPDATE public.projects SET payment_mode=mode, payment_mode_value=entered_value WHERE id=pid;
END $$;

CREATE OR REPLACE FUNCTION public.set_payment_plan(pid uuid, mode text)
RETURNS void LANGUAGE sql SECURITY INVOKER SET search_path = '' AS $$
  SELECT public.set_payment_plan_value(pid, mode, NULL::numeric);
$$;
REVOKE ALL ON FUNCTION public.set_payment_plan_value(uuid,text,numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_payment_plan_value(uuid,text,numeric) TO authenticated;
NOTIFY pgrst, 'reload schema';
COMMIT;
