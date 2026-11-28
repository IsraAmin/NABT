
-- Administrative media separate from public resources; director-owned media remains distinct.
ALTER TABLE public.video_series ADD COLUMN IF NOT EXISTS admin_only boolean NOT NULL DEFAULT false;
ALTER TABLE public.resource_videos ADD COLUMN IF NOT EXISTS admin_only boolean NOT NULL DEFAULT false;
ALTER TABLE public.video_series DROP CONSTRAINT IF EXISTS nabt_admin_series_distinct_from_director_private;
ALTER TABLE public.video_series ADD CONSTRAINT nabt_admin_series_distinct_from_director_private CHECK (NOT (director_only AND admin_only));

-- Existing per-series restrictions are preserved. No current series are automatically converted.
DROP POLICY IF EXISTS video_series_read ON public.video_series;
CREATE POLICY video_series_read ON public.video_series FOR SELECT TO authenticated USING (
 (director_only AND public.current_role()='director' AND created_by=auth.uid())
 OR (NOT director_only AND (public.current_role()='director'
 OR (public.nabt_can_read_groups(nabt_groups)
 AND (published OR public.current_role()='admin')
 AND (NOT admin_only OR public.current_role()='admin'))))
);
DROP POLICY IF EXISTS resource_videos_member_read ON public.resource_videos;
CREATE POLICY resource_videos_member_read ON public.resource_videos FOR SELECT TO authenticated USING (
 (public.current_role()='director' AND (series_id IS NULL OR EXISTS (
 SELECT 1 FROM public.video_series s WHERE s.id=series_id AND (NOT s.director_only OR s.created_by=auth.uid()))))
 OR (
 (series_id IS NULL OR EXISTS(
  SELECT 1 FROM public.video_series s WHERE s.id=series_id AND NOT s.director_only
  AND (NOT s.admin_only OR public.current_role()='admin')
 ))
 AND (NOT admin_only OR public.current_role()='admin')
 AND ((public.current_role()='admin' AND public.nabt_can_read_groups(nabt_groups))
 OR (is_published AND access_status='available' AND public.nabt_can_read_groups(nabt_groups)))
 )
);

-- All public shares or previews use service-role and must check these flags separately.
CREATE OR REPLACE FUNCTION public.list_lecture_videos()
RETURNS TABLE(id uuid,youtube_id text,title text,description text,category text,
 is_published boolean,sort_order integer,created_at timestamptz,series_id uuid,access_status text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
SELECT v.id,
 CASE WHEN v.access_status='available' OR public.current_role() IN ('director','admin') THEN v.youtube_id ELSE '' END,
 v.title,v.description,v.category,v.is_published,v.sort_order,v.created_at,v.series_id,v.access_status
FROM public.resource_videos v
LEFT JOIN public.video_series s ON s.id=v.series_id
WHERE (v.series_id IS NULL OR (s.director_only IS FALSE AND (NOT s.admin_only OR public.current_role() IN ('admin','director')))
 OR (public.current_role()='director' AND s.created_by=auth.uid()))
AND (NOT v.admin_only OR public.current_role() IN ('admin','director'))
AND (public.current_role()='director'
 OR (public.current_role()='admin' AND public.nabt_can_read_groups(v.nabt_groups))
 OR (v.is_published AND v.access_status='available' AND public.nabt_can_read_groups(v.nabt_groups)))
ORDER BY v.sort_order DESC,v.created_at DESC
$$;

CREATE OR REPLACE FUNCTION public.nabt_resource_video_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE parent_series record;
BEGIN
 IF NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id=auth.uid()
  AND p.role IN ('director','admin') AND p.active AND p.approval_status='approved')
 THEN RAISE EXCEPTION 'Active administrator required'; END IF;
 IF new.series_id IS NOT NULL THEN
  SELECT s.id,s.nabt_groups,s.director_only,s.admin_only,s.created_by INTO parent_series
  FROM public.video_series s WHERE s.id=new.series_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Series unavailable'; END IF;
  IF (parent_series.director_only AND NOT
   (public.current_role()='director' AND parent_series.created_by=auth.uid()))
  THEN RAISE EXCEPTION 'Director-owned series'; END IF;
  IF NOT (new.nabt_groups <@ parent_series.nabt_groups)
  THEN RAISE EXCEPTION 'Video groups must be within series scope'; END IF;
  NEW.admin_only=parent_series.admin_only;
 END IF;
 IF tg_op='INSERT' THEN new.created_by=auth.uid();new.created_at=now();
 ELSE new.created_by=old.created_by;new.created_at=old.created_at;END IF;
 new.updated_at=now();RETURN new;
END $$;
CREATE OR REPLACE FUNCTION public.nabt_sync_admin_series_video_visibility()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF NEW.admin_only IS DISTINCT FROM OLD.admin_only
 THEN UPDATE public.resource_videos SET admin_only=NEW.admin_only WHERE series_id=NEW.id;END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS nabt_sync_admin_series_video_visibility_trigger ON public.video_series;
CREATE TRIGGER nabt_sync_admin_series_video_visibility_trigger
AFTER UPDATE OF admin_only ON public.video_series FOR EACH ROW
EXECUTE FUNCTION public.nabt_sync_admin_series_video_visibility();
REVOKE ALL ON FUNCTION public.nabt_sync_admin_series_video_visibility() FROM PUBLIC,anon,authenticated;
