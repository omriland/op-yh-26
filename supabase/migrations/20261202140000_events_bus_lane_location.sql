-- Optional short place of the נת״צ (נתיב תחבורה ציבורית).
-- Not applied to production by this change. The deploy workflow does not
-- replay this file, so merging the web app does not add the column.

alter table public.events
  add column if not exists bus_lane_location text;

alter table public.events
  drop constraint if exists events_bus_lane_location_len;

alter table public.events
  add constraint events_bus_lane_location_len
  check (
    bus_lane_location is null
    or char_length(bus_lane_location) <= 80
  );

comment on column public.events.bus_lane_location is
  'Optional short place of the bus / public-transit lane (מיקום הנת״צ). Null when empty. At most 80 characters, the same cap as station and event_type_detail.';
