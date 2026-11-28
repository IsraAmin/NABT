-- Private, director-only educational series and their videos.
ALTER TABLE public.video_series ADD COLUMN IF NOT EXISTS director_only boolean NOT NULL DEFAULT false;
ALTER TABLE public.video_series DROP CONSTRAINT IF EXISTS nabt_private_series_no_groups;
ALTER TABLE public.video_series ADD CONSTRAINT nabt_private_series_no_groups
  CHECK (NOT director_only OR cardinality(nabt_groups)=0);

DROP POLICY IF EXISTS video_series_read ON public.video_series;
CREATE POLICY video_series_read ON public.video_series FOR SELECT TO authenticated
USING (public.current_role()='director' OR
       (NOT director_only AND public.nabt_can_read_groups(nabt_groups)
        AND (published OR public.current_role()='admin')));

DROP POLICY IF EXISTS video_series_staff_insert ON public.video_series;
CREATE POLICY video_series_staff_insert ON public.video_series FOR INSERT TO authenticated
WITH CHECK (created_by=auth.uid() AND public.nabt_can_manage_groups(nabt_groups)
 AND (NOT director_only OR public.current_role()='director'));

DROP POLICY IF EXISTS video_series_staff_update ON public.video_series;
CREATE POLICY video_series_staff_update ON public.video_series FOR UPDATE TO authenticated
USING (public.nabt_can_manage_groups(nabt_groups)
 AND (NOT director_only OR public.current_role()='director'))
WITH CHECK (public.nabt_can_manage_groups(nabt_groups)
 AND (NOT director_only OR public.current_role()='director'));

DROP POLICY IF EXISTS video_series_staff_delete ON public.video_series;
CREATE POLICY video_series_staff_delete ON public.video_series FOR DELETE TO authenticated
USING (public.nabt_can_manage_groups(nabt_groups)
 AND (NOT director_only OR public.current_role()='director'));

-- A video inherits private visibility from the series irrespective of its original groups.
-- Use EXISTS, not NOT EXISTS, to avoid leaking series hidden by their own RLS.
DROP POLICY IF EXISTS resource_videos_member_read ON public.resource_videos;
CREATE POLICY resource_videos_member_read ON public.resource_videos FOR SELECT TO authenticated
USING (public.current_role()='director' OR
  ((series_id IS NULL OR EXISTS (
    SELECT 1 FROM public.video_series vs
    WHERE vs.id=series_id AND NOT vs.director_only
  ))
  AND (
    (public.current_role()='admin' AND public.nabt_can_read_groups(nabt_groups))
    OR (is_published AND access_status='available' AND public.nabt_can_read_groups(nabt_groups))
  )));

DROP POLICY IF EXISTS resource_videos_staff_add ON public.resource_videos;
CREATE POLICY resource_videos_staff_add ON public.resource_videos FOR INSERT TO authenticated
WITH CHECK (created_by=auth.uid() AND public.nabt_can_manage_groups(nabt_groups)
 AND (series_id IS NULL OR EXISTS(
   SELECT 1 FROM public.video_series vs WHERE vs.id=series_id
   AND (NOT vs.director_only OR public.current_role()='director')
 )));

DROP POLICY IF EXISTS resource_videos_staff_update ON public.resource_videos;
CREATE POLICY resource_videos_staff_update ON public.resource_videos FOR UPDATE TO authenticated
USING (public.nabt_can_manage_groups(nabt_groups) AND
  (series_id IS NULL OR EXISTS(
    SELECT 1 FROM public.video_series vs WHERE vs.id=series_id
    AND (NOT vs.director_only OR public.current_role()='director')
  )))
WITH CHECK (public.nabt_can_manage_groups(nabt_groups) AND
  (series_id IS NULL OR EXISTS(
    SELECT 1 FROM public.video_series vs WHERE vs.id=series_id
    AND (NOT vs.director_only OR public.current_role()='director')
  )));
DROP POLICY IF EXISTS resource_videos_staff_delete ON public.resource_videos;
CREATE POLICY resource_videos_staff_delete ON public.resource_videos FOR DELETE TO authenticated
USING (public.nabt_can_manage_groups(nabt_groups) AND
  (series_id IS NULL OR EXISTS(
    SELECT 1 FROM public.video_series vs WHERE vs.id=series_id
    AND (NOT vs.director_only OR public.current_role()='director')
  )));

-- Keep attached video scope consistent when switching between private and group visibility.
CREATE OR REPLACE FUNCTION public.nabt_sync_private_series_video_groups()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF NEW.director_only IS DISTINCT FROM OLD.director_only THEN
   UPDATE public.resource_videos
   SET nabt_groups=CASE WHEN NEW.director_only THEN ARRAY[]::text[] ELSE NEW.nabt_groups END
   WHERE series_id=NEW.id;
 END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS nabt_sync_private_series_video_groups_trigger ON public.video_series;
CREATE TRIGGER nabt_sync_private_series_video_groups_trigger
AFTER UPDATE OF director_only ON public.video_series FOR EACH ROW
EXECUTE FUNCTION public.nabt_sync_private_series_video_groups();

-- Protect legacy definer RPC, which bypasses RLS.
CREATE OR REPLACE FUNCTION public.list_lecture_videos()
RETURNS TABLE(id uuid,youtube_id text,title text,description text,category text,
 is_published boolean,sort_order integer,created_at timestamptz,series_id uuid,access_status text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT v.id,
  CASE WHEN v.access_status='available' OR public.current_role() IN ('director','admin') THEN v.youtube_id ELSE '' END,
  v.title,v.description,v.category,v.is_published,v.sort_order,v.created_at,v.series_id,v.access_status
 FROM public.resource_videos v
 LEFT JOIN public.video_series s ON s.id=v.series_id
 WHERE (v.series_id IS NULL OR s.director_only IS FALSE OR public.current_role()='director')
   AND (public.current_role()='director'
     OR (public.current_role()='admin' AND public.nabt_can_read_groups(v.nabt_groups))
     OR (v.is_published AND v.access_status='available' AND public.nabt_can_read_groups(v.nabt_groups)))
 ORDER BY v.sort_order DESC,v.created_at DESC
$$;
REVOKE ALL ON FUNCTION public.nabt_sync_private_series_video_groups() FROM PUBLIC,anon,authenticated;

-- Progress records must not reveal video IDs belonging to private series.
DROP POLICY IF EXISTS progress_self_read ON public.video_watch_progress;
CREATE POLICY progress_self_read ON public.video_watch_progress FOR SELECT TO authenticated
USING (
 public.current_role()='director'
 OR (
  EXISTS (SELECT 1 FROM public.resource_videos visible_video WHERE visible_video.id=video_id)
  AND (member_id=auth.uid() OR public.current_role()='admin')
 )
);

-- Allow director to privatize an existing series atomically; AFTER UPDATE trigger
-- narrows all linked videos to an empty audience in the same transaction.
CREATE OR REPLACE FUNCTION public.nabt_video_series_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $function$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.profiles p WHERE p.id=auth.uid()
   AND p.role IN ('director','admin') AND p.active AND p.approval_status='approved')
 THEN RAISE EXCEPTION 'Active administrator required'; END IF;
 IF new.director_only AND public.current_role()<>'director'
 THEN RAISE EXCEPTION 'Only director may create private series'; END IF;
 IF TG_OP='UPDATE' AND NOT new.director_only AND EXISTS(
  SELECT 1 FROM public.resource_videos v WHERE v.series_id=new.id
    AND NOT (v.nabt_groups <@ new.nabt_groups)
 ) THEN RAISE EXCEPTION 'Change video visibility before restricting series'; END IF;
 IF TG_OP='INSERT' THEN new.created_by=auth.uid();new.created_at=now();
 ELSE new.created_by=old.created_by;new.created_at=old.created_at;END IF;
 new.updated_at=now();RETURN new;
END
$function$;

-- Private series are personal to the director who publishes them, not all directors.
DROP POLICY IF EXISTS video_series_read ON public.video_series;
CREATE POLICY video_series_read ON public.video_series FOR SELECT TO authenticated
USING (
 (director_only AND public.current_role()='director' AND created_by=auth.uid())
 OR (NOT director_only AND (
   public.current_role()='director' OR
   (public.nabt_can_read_groups(nabt_groups)
     AND (published OR public.current_role()='admin'))
 ))
);
DROP POLICY IF EXISTS video_series_staff_update ON public.video_series;
CREATE POLICY video_series_staff_update ON public.video_series FOR UPDATE TO authenticated
USING (public.nabt_can_manage_groups(nabt_groups)
 AND (NOT director_only OR (public.current_role()='director' AND created_by=auth.uid())))
WITH CHECK (public.nabt_can_manage_groups(nabt_groups)
 AND (NOT director_only OR (public.current_role()='director' AND created_by=auth.uid())));
DROP POLICY IF EXISTS video_series_staff_delete ON public.video_series;
CREATE POLICY video_series_staff_delete ON public.video_series FOR DELETE TO authenticated
USING (public.nabt_can_manage_groups(nabt_groups)
 AND (NOT director_only OR (public.current_role()='director' AND created_by=auth.uid())));

DROP POLICY IF EXISTS resource_videos_member_read ON public.resource_videos;
CREATE POLICY resource_videos_member_read ON public.resource_videos FOR SELECT TO authenticated
USING (
 (public.current_role()='director' AND
  (series_id IS NULL OR EXISTS(
   SELECT 1 FROM public.video_series vs
   WHERE vs.id=series_id AND (NOT vs.director_only OR vs.created_by=auth.uid())
  )))
 OR (
  (series_id IS NULL OR EXISTS(
   SELECT 1 FROM public.video_series vs WHERE vs.id=series_id AND NOT vs.director_only
  )) AND (
   (public.current_role()='admin' AND public.nabt_can_read_groups(nabt_groups))
   OR (is_published AND access_status='available' AND public.nabt_can_read_groups(nabt_groups))
  )
 )
);
DROP POLICY IF EXISTS resource_videos_staff_add ON public.resource_videos;
CREATE POLICY resource_videos_staff_add ON public.resource_videos FOR INSERT TO authenticated
WITH CHECK (created_by=auth.uid() AND public.nabt_can_manage_groups(nabt_groups)
 AND (series_id IS NULL OR EXISTS(
   SELECT 1 FROM public.video_series vs WHERE vs.id=series_id
   AND (NOT vs.director_only OR
     (public.current_role()='director' AND vs.created_by=auth.uid()))
 )));
DROP POLICY IF EXISTS resource_videos_staff_update ON public.resource_videos;
CREATE POLICY resource_videos_staff_update ON public.resource_videos FOR UPDATE TO authenticated
USING (public.nabt_can_manage_groups(nabt_groups) AND
  (series_id IS NULL OR EXISTS(
    SELECT 1 FROM public.video_series vs WHERE vs.id=series_id
    AND (NOT vs.director_only OR
      (public.current_role()='director' AND vs.created_by=auth.uid()))
  )))
WITH CHECK (public.nabt_can_manage_groups(nabt_groups) AND
  (series_id IS NULL OR EXISTS(
    SELECT 1 FROM public.video_series vs WHERE vs.id=series_id
    AND (NOT vs.director_only OR
      (public.current_role()='director' AND vs.created_by=auth.uid()))
  )));
DROP POLICY IF EXISTS resource_videos_staff_delete ON public.resource_videos;
CREATE POLICY resource_videos_staff_delete ON public.resource_videos FOR DELETE TO authenticated
USING (public.nabt_can_manage_groups(nabt_groups) AND
  (series_id IS NULL OR EXISTS(
    SELECT 1 FROM public.video_series vs WHERE vs.id=series_id
    AND (NOT vs.director_only OR
      (public.current_role()='director' AND vs.created_by=auth.uid()))
  )));

CREATE OR REPLACE FUNCTION public.nabt_video_series_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $function$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.profiles p WHERE p.id=auth.uid()
   AND p.role IN ('director','admin') AND p.active AND p.approval_status='approved')
 THEN RAISE EXCEPTION 'Active administrator required'; END IF;
 IF new.director_only AND public.current_role()<>'director'
 THEN RAISE EXCEPTION 'Only director may create private series'; END IF;
 IF TG_OP='UPDATE' AND NOT new.director_only AND EXISTS(
  SELECT 1 FROM public.resource_videos v WHERE v.series_id=new.id
    AND NOT (v.nabt_groups <@ new.nabt_groups)
 ) THEN RAISE EXCEPTION 'Change video visibility before restricting series'; END IF;
 IF TG_OP='INSERT' THEN new.created_by=auth.uid();new.created_at=now();
 ELSE
   -- On first conversion to owner-only, ownership moves to the director
   -- selecting the private option, including pre-existing admin-created series.
   IF NOT old.director_only AND new.director_only THEN new.created_by=auth.uid();
   ELSE new.created_by=old.created_by; END IF;
   new.created_at=old.created_at;
 END IF;
 new.updated_at=now();RETURN new;
END
$function$;

DROP POLICY IF EXISTS progress_self_read ON public.video_watch_progress;
CREATE POLICY progress_self_read ON public.video_watch_progress FOR SELECT TO authenticated
USING (
 EXISTS(SELECT 1 FROM public.resource_videos visible_video
        WHERE visible_video.id=video_id)
 AND (member_id=auth.uid() OR public.current_role() IN ('admin','director'))
);

-- This SECURITY DEFINER lookup must enforce personal ownership explicitly.
CREATE OR REPLACE FUNCTION public.list_lecture_videos()
RETURNS TABLE(id uuid,youtube_id text,title text,description text,category text,
 is_published boolean,sort_order integer,created_at timestamptz,series_id uuid,access_status text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT v.id,
  CASE WHEN v.access_status='available' OR public.current_role() IN ('director','admin') THEN v.youtube_id ELSE '' END,
  v.title,v.description,v.category,v.is_published,v.sort_order,v.created_at,v.series_id,v.access_status
 FROM public.resource_videos v
 LEFT JOIN public.video_series s ON s.id=v.series_id
 WHERE (v.series_id IS NULL OR s.director_only IS FALSE
        OR (public.current_role()='director' AND s.created_by=auth.uid()))
   AND (public.current_role()='director'
     OR (public.current_role()='admin' AND public.nabt_can_read_groups(v.nabt_groups))
     OR (v.is_published AND v.access_status='available' AND public.nabt_can_read_groups(v.nabt_groups)))
 ORDER BY v.sort_order DESC,v.created_at DESC
$$;
