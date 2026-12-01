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
