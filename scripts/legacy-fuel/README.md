# Old-system fuel balances → Yahpaz

Links each person in the old system's data (יתרה) to a Yahpaz profile and writes
an idempotent upsert for `public.fuel_legacy_balances`. The matching logic is in
`src/lib/legacyFuelMatch.ts` (with tests); `build-balances.mjs` is only the CLI.

It never writes to the database and never reads `.env` files. Keep the old data
file and the profiles export **outside the repo**; never commit them.

## Steps

1. Export the profiles, read-only (for example `supabase db query --linked`), as a
   JSON array of `{ id, full_name, callsign, active }`.
2. The old data is a CSV with a header row. Recognised columns: callsign
   (`callsign`, `אוק`), name (`שם`, or `שם פרטי` + `שם משפחה`), balance (`יתרה`).
3. Run, with both paths outside the repo:

   ```
   node scripts/legacy-fuel/build-balances.mjs /path/old-data.csv /path/profiles.json \
     [--litres-to-km] [--include-callsign-changed] [--out balances.sql]
   ```

   - `--litres-to-km`: the balance is in litres; convert with the workbook's own
     rate (`KM_PER_LITER` in `src/lib/fuelQuarterMath.ts`, 6 km per litre).
   - `--include-callsign-changed`: also load the "callsign changed" records, only
     after a person has checked each one.

## Matching rules

1. Exact callsign, after trimming.
2. Otherwise the full name, normalised (trimmed, spaces collapsed, nikud and
   geresh/gershayim/quote marks removed), first and last name in either order.
   A name match whose callsign differs is "callsign changed".
3. Several candidates, or none: reported as ambiguous or unmatched, never guessed.
   Two old records that reach the same profile are both reported as ambiguous.

The review report lists callsign and balance only. The SQL holds only profile
UUIDs, km and old callsigns (`opens_year = 2026`, `opens_quarter = 4`). A person
decides every record outside "matched" before the SQL goes into a migration.
