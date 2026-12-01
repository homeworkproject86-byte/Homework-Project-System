BEGIN;
SET LOCAL lock_timeout = '5s';

CREATE OR REPLACE FUNCTION public.confirm_final_delivery(project_id uuid, qa_confirmed boolean)
RETURNS text
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  target public.projects%ROWTYPE;
  required_steps integer;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Aksi ini hanya untuk Admin.' USING ERRCODE = '42501';
  END IF;
  IF qa_confirmed IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Konfirmasi pemeriksaan file final wajib diisi.';
  END IF;

  SELECT * INTO target FROM public.projects WHERE id = $1 FOR UPDATE;
  IF NOT FOUND OR target.archived_at IS NOT NULL THEN
    RAISE EXCEPTION 'Proyek aktif tidak ditemukan.';
  END IF;
  IF target.status IN ('Ready for Delivery', 'Completed') THEN
    RETURN target.status;
  END IF;
  IF target.status NOT IN ('In Progress', 'Internal Review') THEN
    RAISE EXCEPTION 'Serah terima hanya tersedia pada status In Progress atau Internal Review.';
  END IF;

  required_steps := CASE target.category
    WHEN 'Publikasi Jurnal' THEN 13 WHEN 'Pendampingan Skripsi' THEN 8
    WHEN 'Revisi Minor' THEN 4 WHEN 'Revisi Medium' THEN 5 WHEN 'Revisi Mayor' THEN 6
  END;
  IF required_steps IS NULL OR target.completed_steps IS DISTINCT FROM required_steps OR target.progress <> 100 THEN
    RAISE EXCEPTION 'Selesaikan checklist tahapan pekerjaan hingga 100%%.';
  END IF;
  IF NOT public.paid(target.id) THEN
    RAISE EXCEPTION 'Verifikasi pembayaran awal terlebih dahulu.';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.documents d WHERE d.project_id = target.id AND d.kind = 'final') THEN
    RAISE EXCEPTION 'Unggah file di bagian File akhir / final.';
  END IF;
  IF EXISTS (SELECT 1 FROM public.tasks t WHERE t.project_id = target.id AND t.kind = 'qa' AND t.done IS DISTINCT FROM true) THEN
    RAISE EXCEPTION 'Selesaikan item QA yang masih terbuka di Tasks & QA.';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.tasks t WHERE t.project_id = target.id AND t.kind = 'qa') THEN
    INSERT INTO public.tasks (project_id, title, assignee, done, kind)
    VALUES (target.id, 'Pemeriksaan file final dikonfirmasi saat serah terima', auth.uid(), true, 'qa');
  END IF;

  IF target.status = 'In Progress' THEN
    UPDATE public.projects SET status = 'Internal Review' WHERE id = target.id;
  END IF;
  UPDATE public.projects SET status = 'Ready for Delivery' WHERE id = target.id
    RETURNING status INTO target.status;
  IF target.status IS DISTINCT FROM 'Ready for Delivery' THEN
    RAISE EXCEPTION 'Status Siap Diserahkan gagal disimpan.';
  END IF;
  RETURN target.status;
END;
$$;

REVOKE ALL ON FUNCTION public.confirm_final_delivery(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.confirm_final_delivery(uuid, boolean) TO authenticated;
NOTIFY pgrst, 'reload schema';
COMMIT;
