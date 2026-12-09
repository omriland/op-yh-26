-- On a private-car shift only an admin or a super admin sets the kilometres.
-- Readings already saved stay as they are: this file changes no data.
--
-- The guard has its own function name on purpose. The deploy replays the
-- identity trigger function from an older file; a rule added to that function
-- would be erased by the replay. A separate function and trigger are not touched.
create or replace function public.enforce_personal_car_odometer_admin()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if current_setting('yahpaz.deleting_account', true) = '1' then
    return new;
  end if;
  if public.has_role(auth.uid(), 'admin') or public.has_role(auth.uid(), 'super_admin') then
    return new;
  end if;

  if tg_op = 'INSERT' then
    if new.vehicle_type = 'personal'
       and (new.odometer_start is not null
            or new.odometer_end is not null
            or new.total_km is not null) then
      raise exception 'ברכב פרטי רק מנהל מעדכן את מד האוץ.';
    end if;
    return new;
  end if;

  if (old.vehicle_type = 'personal' or new.vehicle_type = 'personal')
     and (new.odometer_start is distinct from old.odometer_start
          or new.odometer_end is distinct from old.odometer_end
          or new.total_km is distinct from old.total_km) then
    raise exception 'ברכב פרטי רק מנהל מעדכן את מד האוץ.';
  end if;
  return new;
end;
$$;

revoke execute on function public.enforce_personal_car_odometer_admin() from public;

drop trigger if exists shifts_personal_car_odometer_admin on public.shifts;
create trigger shifts_personal_car_odometer_admin
  before insert or update on public.shifts
  for each row execute function public.enforce_personal_car_odometer_admin();
