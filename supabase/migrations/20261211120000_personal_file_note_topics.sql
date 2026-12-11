-- Personal-file note topics: eight checkboxes, in the order they are shown.
-- The free text stays on personal_file_notes.body. Safe to run more than once.
-- Must run after 20261207150000_personal_files.sql, which creates the label table.
-- Each run sets the name, order and active flag of these eight keys.
-- The three earlier labels are retired, not deleted: a note may still point at one.

begin;

insert into public.personal_file_labels (key, name_he, sort_order, active)
values
  ('appearance', 'הופעה', 10, true),
  ('driving', 'נהיגה', 20, true),
  ('safety', 'בטיחות', 30, true),
  ('professionalism', 'מקצועיות', 40, true),
  ('controlled_traffic', 'תנועה נשלטת', 50, true),
  ('late_to_shifts', 'איחורים למשמרות', 60, true),
  ('missed_trainings', 'העדרות מהדרכות', 70, true),
  ('other', 'אחרים', 80, true)
on conflict (key) do update
set name_he = excluded.name_he,
    sort_order = excluded.sort_order,
    active = true;

update public.personal_file_labels
set active = false,
    sort_order = case key
      when 'discipline' then 1010
      when 'harm_to_others' then 1020
      when 'commendation' then 1030
      else sort_order
    end
where key in ('discipline', 'harm_to_others', 'commendation');

commit;
