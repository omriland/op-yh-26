-- מנהל משמרות: the new role value. Committed on its own, before any file that uses it
-- (Postgres cannot use a new enum value in the transaction that adds it).
-- The powers come in 20261211090100_shift_manager_shift_powers.sql.
alter type public.app_role add value if not exists 'shift_manager';
