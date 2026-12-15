-- Two statuses written by the volunteer-system sync. Kept in its own file so
-- the new values are committed before the sync migration runs.

alter type public.volunteer_status add value if not exists 'temporarily_inactive';
alter type public.volunteer_status add value if not exists 'left';

comment on column public.profiles.volunteer_status is
  'Unit classification: מנהלה / חניכה בסיסית / חניכה טלפונית / חניכה ברכב פרטי / משמרות בלבד / מתנדב פעיל / לא פעיל זמנית / עזב.';
