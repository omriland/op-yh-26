# Yahpaz (יחפ״צ) — Project Memory

Last updated: 2026-12-20 (event photo limit 50 MB; reopen a finished shift; personal-file notes; role מנהל משמרות)

## Event photo limit 50 MB (2026-12-20, branch `feat/bigger-phone-photos`)

- Omri approved: web accepts a picked photo up to **50 MB** (was 30 MB). Reason: a Galaxy S26 Ultra 200 MP JPEG is about 39 to 40 MB. HEIC and every other JPEG found are 40 MB or less. Stored result is unchanged (1600 px, at most 1.5 MB, shrunk on the phone before upload). Server, database and phone apps unchanged. Plan and sources: `bigger-phone-photos-plan.md` in the project docs.
- RAW/DNG is refused up front with its own message (`isRawPhotoFile` in `src/lib/rawImage.ts`): full-resolution RAW is 57 to 150 MB and no browser shrinks it; Samsung Pro mode and Expert RAW save a JPEG beside it.
- Crash guards, because pixels not bytes are what run a phone out of memory (200 MP is about 800 MB open): refuse above `EVENT_MEDIA_MAX_ORIGINAL_PIXELS` (220 MP, read from the JPEG header or the HEIC `ispe` box before opening); HEIC conversions and shrinks run one at a time (`createOneAtATime`); no `<img>` preview of a photo above 48 MP; output canvas set to zero size after use. The shrink-on-pick preview (preview from the small copy) was left out as the larger change.
- Not tested on a real phone. The real S26 Ultra 200 MP test is still open: if a tab crashes, lower the pixel cap or add a small-JPEG-decoder fallback.

## Reopen a finished shift (2026-12-20, two stacked PRs, not merged)

- Omri: a super admin reopens a shift stamped `נסגרה` so the volunteer can log again, the same day or after the 30 days. The stamp is derived (odometers + every shift event done), so the reopen is a crew window on the shift, not a status write. Plan: `reopen-finished-shift-plan.md` in the project docs.
- Database (PR 1, `20261220120000_shift_reopen_for_crew.sql`): `shifts.crew_reopened_until/by/at`; `reopen_shift_for_crew(shift, days 1-30, event_ids)` and `close_shift_reopen(shift)`, super_admin only, refuse a shift that is not `closed`; ticked done events (not cancelled) go back to in progress with crew rows pending. Trigger `guard_shift_crew_reopen` stops crew and leads from writing the three columns. The window functions `shift_open_for_crew`, `shift_event_window_open`, `can_edit_shift_as_assigned`, `crew_may_write_event` and `save_shift_born_event_fill` take the later of the normal end and the window; on a shift without hours the save function lets crew edit and reopen a done event during the window. Own deploy step "Apply shift reopen for crew" after "Apply cancel shift event", before the shift manager powers step (which stays the last migration step; this file recreates none of its six functions). The next change to those five functions must start from this file. Local check: `supabase/tests/shift_reopen_for_crew.sql` on a scratch Postgres.
- Web (PR 2): `src/lib/shiftReopen.ts`, `shiftReopenWindow.ts`, `ShiftReopenPanel`, `useShiftReopenedUntil`. The column is read on its own (`fetchShiftReopenedUntil`, missing column reads as never reopened), not added to the big selects. `crewEditExpired`, `isShiftEventWindowOpen`, `shiftEditButtonVisible`, `shiftBornFillAccess`, `canReopenShiftBornEvent` take the window. Dev harness `/shift-reopen-dev.html`. Not applied to production by the PRs' authors: the migration goes live through the deploy workflow on merge.
- Finding behind it: before this, crew on a web shift with hours could already add, edit and reopen events until 30 days after the end, but had no `עריכה` button in the first 48 hours; on a shift without hours a done event was locked for crew and nobody could reopen it.

## Personal file note topics (2026-12-11, branch `feat/personal-file-notes`)

- Omri: on תיקים אישיים, checkboxes then free text. The eight, in order: הופעה, נהיגה, בטיחות, מקצועיות, תנועה נשלטת, איחורים למשמרות, העדרות מהדרכות, אחרים.
- Same note as before (`personal_file_notes.body` is the free text, still required, up to 5000). The ticked boxes are the note's labels. The editor shows checkboxes first, then the note. A saved note shows the ticked names, then the text.
- Migration `supabase/migrations/20261211120000_personal_file_note_topics.sql` sets those eight labels active, in that order, and retires `discipline` (משמעת), `harm_to_others` (נזק לאחרים) and `commendation` (ציון לשבח). Retired labels are not deleted: a note that already has one still shows it while editing. Listed in Deploy Edge Functions after `20261207150000_personal_files.sql`, and before the shift-manager powers step, which stays last. Not applied by hand. Android and iPhone have no personal-file page and read none of these tables.

## Role מנהל משמרות / `shift_manager` (2026-12-11)

- Omri asked for it; plan `shift-manager-plan.md` (3 PRs). An אחמ״ש who also has the four shift powers that only the super admin had: change `סוג אירוע` of a shift event (`set_shift_born_event_type`), enter private-car odometer (`enforce_personal_car_odometer_admin`; message now `ברכב פרטי רק מנהל או מנהל משמרות מעדכנים את מד האוץ.`), delete an event opened during another אחמ״ש's shift (`delete_empty_shift_event`, `sync_shift_born_events`, `delete_event` for `origin = 'shift'` only), change the אחמ״ש of an old shift (`keep_shift_created_by`). Decisions accepted by Omri: every מנהל has the same powers (ladder responder < shift_lead < shift_manager < admin; ticking מנהל ticks all four); the קוקפיט and regular-event super-admin powers stay out; super admin stays off the users screen.
- Stored as an extra `user_roles` row next to `shift_lead` + `responder` (so every אחמ״ש rule applies unchanged). DB helper `has_shift_manager_powers()` = shift_manager, admin or super_admin (not callable by anon).
- **PR1 (#138, merged 2026-12-11 07:43 UTC as `28d220a`)**: enum file `20261211090000_shift_manager_role_enum.sql` + `20261211090100_shift_manager_shift_powers.sql`; both are steps in Deploy Edge Functions (run `48738651211`, success). The powers step must stay the LAST migration step: the deploy replays older bodies of three of the six functions on every run. Live check (anon key, read-only): `user_roles?role=eq.shift_manager` answers `[]` (value exists), anon calling the helper gets 42501. No user has the role yet.
- **Android (checked read-only on GitHub, `yahpaz-android` main `2e3ab9e`)**: reading is safe (`AppRole.fromRaw` returns null for an unknown name; roles are plain strings), so a shift manager is an אחמ״ש there. But the users screen rebuilds the role boxes from its own list (`withImpliedAssignableRoles`) and `syncUserRoles` deletes any role not in that list, so saving such a user on Android removes `shift_manager`. An Android release (add the role to `AppRole`, `ASSIGNABLE_RANK`, labels) must come before the web users screen (PR2) is merged. iPhone paused, not checked.
- PR3: shift screens use `src/lib/shiftManagerAccess.ts` (`hasShiftManagerPowers`, `canChangeShiftEventType`); `PERSONAL_CAR_ODOMETER_ADMIN_ONLY` is the new sentence (between PR1 live and PR3 live the web did not recognise the new database message and showed the generic save error). `canViewerDeleteEvent` takes `origin`. Omri chose (2026-12-11): a `מחיקה` button on `תיעוד אירוע ממשמרת` (`ShiftBornFillPage`) for a filled shift event, visible only to `shift_manager` or `super_admin` (`canDeleteFilledShiftEvent`; a plain מנהל does not get it although the database would allow `delete_event`); the event page hands shift events to that page, so it had no delete before. The client mirror `emptyShiftEventDeleteError` is documentation + tests only; the shift page lets any lead try and shows the server's refusal.

## Km gap report: no confirmation, 5-second undo (2026-12-03, PR #118, branch `cursor/km-gap-undo-eaa7`, not merged)

- Omri: every action button on `אירועים עם פערי דיווח ק״מ` (the km value that replaces the אחמ״ש's km, and `השארת ק״מ אחמ״ש`) runs on click with no pop-up. The row (for `השארת ק״מ אחמ״ש`, every row of that event) leaves the list at once and a toast with `ביטול הפעולה` stays 5 seconds. Other reports keep their confirmation dialogs (`undoableActions` is set only on `km_discrepancy`).
- Approach: **delay the write** by `UNDO_WINDOW_MS` (5000). Nothing is written before the window ends, so undo has nothing to restore; no schema change (the hide table has no delete, by design). Leaving the report, or `pagehide`, writes what still waits (best effort on a closed tab). A refused write brings the row back with the red toast. Code: `src/lib/reports/undoQueue.ts` (queue, `withoutPendingRows`), `undoActions.ts`, hook `src/components/reports/useUndoableReportActions.ts`, `showUndo` in `src/components/ui/Toast.tsx`; tests `undoQueue.test.ts`, `undoActions.test.ts`.
- Bug report "השארת ק״מ אחמ״ש does not work" (Omri tested minutes after the merge): the click is wired to the hide action (source and the live bundle checked) and it works against a local PostgREST with the real migration. The migration step of Deploy Edge Functions finished at 07:37:50 UTC, about two minutes after the site went live, so a click in that gap hit a missing table and showed the failure toast. By 07:40 UTC the table exists on production (an anon read answers permission denied, not not-found). Lesson: a web change that needs a new table is live for a short while before the table is; say so in the PR.
- Test suite note: `fillTokenReuse` (workflow text) and `fuelQuarterMath` (passes with `TZ=Asia/Jerusalem`) fail on a clean checkout of `infra/bootstrap`; not from this change.

## Km gap report: השארת ק״מ אחמ״ש (2026-12-03, branch `cursor/km-gap-keep-lead-km-7b6d`, not merged)

- Admin report `אירועים עם פערי דיווח ק״מ`: each row has a button `השארת ק״מ אחמ״ש` (confirm first; now undo, see above). It keeps the אחמ״ש's `event_responders.total_km` and hides the whole event from this report. Nothing else changes: no km or odometer is written.
- Stored in `km_gap_hidden_events` (one row per event, `event_id` primary key, `hidden_by`, `hidden_at`; RLS admin and super_admin select and insert only; no update or delete, so there is no un-hide). Migration `supabase/migrations/20261203120000_km_gap_hidden_events.sql`, listed in Deploy Edge Functions (paths and a step after the event-enrichments file), so a merge applies it. On `rtvizpsfvtjowbimugns` since 2026-12-03 07:37 UTC. Before a table exists the report still opens (a missing table reads as nothing hidden) and the button fails with a toast.
- Code: `hideEventFromKmDiscrepancy` / `loadHiddenKmDiscrepancyEventIds` in `src/lib/kmDiscrepancyReport.ts`, command `keep_lead_km` in `src/lib/reports/registry.ts`, tests `src/lib/kmDiscrepancyHide.test.ts`.

## Reports open on the last 90 days (2026-12-03, branch `cursor/report-default-90-days-c19c`, not merged)

- Omri: `חריגי ק״מ`, `אירועים כפולים` and `אירועים עם פערי דיווח ק״מ` open on `90 הימים האחרונים` (today included) instead of the current month. Other reports unchanged; the period picker still lets a person pick any dates. Field `defaultRecentDays` on `ReportKind`, `initialPeriod` in `src/lib/periodRange.ts`.
- `אירועים כפולים` had no date range (it read every event). It now has the same period picker and filters `events.event_date`; a duplicate pair always shares one date, so no pair is cut. Web only, no schema change.

## Login OTP SMS fixes (2026-12-03, PR #115, branch `cursor/fix-login-otp-sms-c93f`, not merged)

- Reports (Omri): login code slow or only arrives after **Resend**; codes texted at random during the day. Found by code trace (no live OTP sent, no production data touched):
  - **Failed first send looked like success.** `phone-otp` `otp_start` claimed the 100 s cooldown and stored the code before the Twilio call; on a Twilio error it returned 502 but kept both, so the next press (or Resend) inside 100 s was answered `reused: true` with **no SMS**. Now the claim and stored code are dropped on any non-sent exit (`supabase/functions/_shared/otpStart.ts`, `runOtpStart`), and Twilio/Soprano calls time out after 15 s.
  - **Gate restarted on tab focus / token refresh.** `App.tsx` depended on the `session` object, which Supabase replaces on every refresh and tab focus. A person waiting on the gate was bounced to "checking", the gate remounted and auto-sent again (after 100 s a new SMS and a new code, so the first code stopped working). The effect now depends on `loginOtpGateKey` (who is signed in), not the session object.
  - **Failed status check texted trusted devices.** A failed `otp_status` (network, cold start, trust lookup error) opened the gate and auto-sent. Now `resolveOtpGate` retries twice, the server answers 500 instead of "required" when the trust lookup fails, and if it still cannot answer the gate opens with a **שלח קוד** button and sends nothing. Same for the users-page gate.
  - **Impersonation in another tab.** The "view as" flag is per tab (sessionStorage) but the session is shared, so another tab of the super admin became the volunteer, passed the gate with no flag and texted the volunteer. `otp_start` now also refuses when the JWT's session id is in `impersonation_audit` (same check as `delete-account`).
- Not changed: Twilio stays for login and users page, Soprano for other texts; 100 s cooldown; device trust is a fixed 48 h from verify (not sliding), so a user is asked again 48 h after their last code even if active. Carrier delay on Twilio cannot be checked from code. Android does not call `phone-otp` from this repo (Android repo not available here to confirm).
- Ships with Edge Functions deploy (`phone-otp` is in the deploy workflow list) plus the web build. No migration.

## ניידת במקום (2026-12-02)

- Optional short text on an event opened during a live shift (a shift with hours). Label `ניידת במקום`. Column `events.on_site_patrol`, max 16 characters, same cap as `patrol_callsign_prefix`. Blank stores null. Shown on the shared report `תיעוד אירוע ממשמרת` (create, edit, and the read-only report) and on the live shift event row when it has a value. Not required to finish the report.
- Migration `supabase/migrations/20261202150000_event_on_site_patrol.sql`. **Already on** `rtvizpsfvtjowbimugns` (applied by hand 2026-12-02), including the 14-argument `save_shift_born_event_fill`. Deploy Edge Functions runs that file in the same transaction as the shift replay, after the lead file that recreates the 13-argument save, so the commit leaves only the 14-argument function. Omitting `p_on_site_patrol` leaves the column unchanged, so a phone save does not clear it. Android and iPhone do not show or write the field until a phone release.

## Empty shift-event delete (2026-12-02)

- `delete_empty_shift_event` refused a shift lead who is not `shifts.shift_lead_id`, with `אין הרשאה למחוק אירוע שנוצר על ידי אחמ״ש אחר.`, before the empty check. A shift lead who is also on the crew could not delete an empty event on that shift. The product decision (Omri, 2026-12-02): deleting an empty shift event is allowed.
- The other-lead refusal now also requires `not is_assigned_to_shift`. A shift lead who is neither on the crew nor the shift's lead is still refused. Non-empty events, events that are not live shift events, and `delete_event` are unchanged. Migration `supabase/migrations/20261202150000_delete_empty_shift_event_on_shift.sql`. The deploy workflow replays `20261122120000_shift_live_events.sql`, which puts the old body back, so this file runs again in that same transaction, after the on-site patrol file. **Already on** `rtvizpsfvtjowbimugns` (applied by hand 2026-12-02). `.github/workflows/keep-one-shift-fill.sql` still drops a leftover 13-argument `save_shift_born_event_fill` when the 14-argument function is present.

## מיקום הנת״צ (2026-12-02)

- Regular event form (אחמ״ש, not the live cockpit): optional short text `מיקום הנת״צ` beside the `נת״צ` toggle. Cap 80, same as `station` / `event_type_detail`. Empty saves as null. Event page ledger shows the value when it is saved. Column `events.bus_lane_location` in `supabase/migrations/20261202140000_events_bus_lane_location.sql`. **Already on** `rtvizpsfvtjowbimugns` (applied by hand 2026-12-02). The file is not in Deploy Edge Functions, and nothing in that workflow drops the column. Android and iPhone read `events` and do not show or write this column until a phone release.

## Main אחמ״ש on an event the creator opened (2026-12-02)

- Picking another אחמ״ש ראשי used to make the form treat the event as someone else's (`isForeignShiftLeadEvent` on the draft lead). The confirm then blocked the save, and ביטול left the form. The prompt now uses the main already stored, or the creator when nothing is saved yet (`shiftLeadIdForForeignEdit`). Opening an event whose saved main is someone else still asks. The lead list and the database rule are unchanged: an active `shift_lead` on the same side of the demo split, and a non-admin can still change the main only while no אחמ״ש משני exists.

## Feedback card titles (2026-11-09, branch only — not pushed/deployed)

- Super admins can set/edit/clear `user_feedback.title` on **any** card, including member-submitted feedback, via inline editing on the card itself (pencil IconButton in the card's top row swaps the title for an input; Enter/blur saves, Esc cancels; empty clears it on feedback, tasks keep a required title). Tasks still have the title+body dialog ("עריכת המשימה"). New API `setUserFeedbackTitle`; migration `supabase/migrations/20261109120000_feedback_card_title.sql` relaxes `user_feedback_lock_identity` (title free; body still locked when `kind is not null`).
- **`kind is null` is now the task/feedback discriminator** (was `title is not null`): `isFeedbackTask`, `boardMoveNeedsSmsConfirm`, edge `markFeedbackTreated` (selects `kind` now), and `delete_user_account` (re-created in the same migration with `kind is not null` deletes). A titled feedback card still shows the reporter and still texts them on first טופל. Migration listed last in Deploy Edge Functions; `scripts/delete-account/test/delete-account.sql` replays it.

## Event delete vs a locked אחמ״ש משני (2026-11-05)

- Deleting an event cascades to `event_secondary_leads`. `enforce_event_secondary_lead_row` raised `לא ניתן להסיר אחמ״ש משני שננעל בעריכה.` on a locked row, and the client showed the generic delete failure. Confirmed in prod logs 2026-11-05 20:46 Israel: Omri, `delete_event` on `aaf96cb6-b466-4fe5-b351-f746ee2f9b48` returned 400 with that exception. הילה פנלון was locked as secondary when the event page autosaved a geocode pin (`location_lat` / `location_lng` / `location_pin_source`) at 2026-11-02 20:37 Israel. A real pin edit still locks. The event-delete trigger already sets `yahpaz.deleting_event_id`; the secondary-lead trigger now skips the raise when that stamp matches the row. Migration `supabase/migrations/20261105210000_delete_event_with_locked_secondary.sql`, listed last in Deploy Edge Functions. **Live on prod** (applied 2026-11-05 via SQL on `rtvizpsfvtjowbimugns`; `pg_get_functiondef` contains `yahpaz.deleting_event_id`). A rolled-back probe deleted the locked row on `aaf96cb6-b466-4fe5-b351-f746ee2f9b48` and the row is still there (`locked = true`, הילה). The event itself was not deleted. Direct delete of a locked secondary, while the event stays, is unchanged.

## Event-fill photo assignment (2026-11-21)

- Web only: a newly attached photo (and video, same attach step) on the event fill form starts assigned to the only treated vehicle via `defaultPhotoSubject` in `src/lib/eventMedia.ts`. Zero or two-plus treated vehicles stay unassigned. Existing photos are not rewritten when the vehicle list changes. ללא שיוך לרכב still clears the assignment. Android does not preselect. Plate auto-detect stays off.
- Omri, 2026-11-05: stop auto-detecting a plate and attaching the photo, and let any photo be attached to any vehicle on the event. Upload no longer calls `autoLinkPlateIds` (web `EventMediaGallery.tsx`, Android `FillMediaTab.kt`). The person picks a chip; saving with none is allowed. The web banner that offers to add a newly read plate, after a tap, is unchanged and does not attach the photo. Android no longer calls `plate-scan` on upload. No Android APK in that change.

## Events advanced filters + saved views (2026-11-05, branch only)

- Branch `feat/events-advanced-filters` (not pushed, not deployed). Unit אירועים filters follow the opeaz operations table (Omri, 2026-11-05): `תצוגה:` view picker, then one row of search + pills (תקופה, status, משמרות, אחרים) + `הוספת סינון` (אחמ״ש, כונן, מספר אירוע, מספר רכב שטופל, סוג רכב שטופל). Pills apply at once (text debounced 300 ms); popovers on desktop, bottom sheets below 1025 px. AND across rules. Model `src/lib/eventFilters.ts`, queries `eventFiltersApi.ts` (PostgREST `!inner` id queries, two per treated-vehicle rule: event-keyed for shift-born, responder-keyed otherwise; then hydrate ≤200), UI `src/components/events/EventFilters.tsx` + `FilterPopover.tsx`.
- Both lists have the filters: `/events` (unit) and `/mine` (האירועים שלי; rules run as id queries restricted to the viewer's own loaded events, toggles hidden). אחמ״ש matches main or secondary leads. Views are per user and per list (`scope` column). Status, search and rules persist per list in sessionStorage.
- `ברירת מחדל` = today's list exactly; with no rules the old code path runs. Spec: `design-system-design-instructions/screens/event-list.md`.
- Presets: table `event_filter_presets` in migration `20261105130000_event_filter_presets.sql` **not applied**; until it is, presets fall back to localStorage (`yahpaz:eventFilterPresets:<userId>`). Dev harness: `/events-page-dev.html`.

## Prod clean slate (2026-10-27)

- Production `rtvizpsfvtjowbimugns` operational data was erased for launch. Events, responders, shifts, fuel quarters, feedback, broadcasts, audit, OTP/device/iOS rows, partner tokens, and storage objects in `event-media` and `user-feedback` are **0**.
- Users left: **סער מכטינגר**, **עמרי לנדמן**, **מוטי ניאגו** (each still admin + shift_lead + responder + super_admin, one vehicle, lifetime stats 0). Closed lists, highway junctions, and the Telegram `oauth_clients` row were kept.
- **Web live (2026-10-27):** Git CD commit `124c496` on `infra/bootstrap`. https://yahpz.com `/` 200 HE/RTL, bundle `assets/index-wvsG93XC.js`, css `assets/index-O7OGclYt.css`. iOS download links are hidden. Android download links and `/android` show **בטא**. Direct `/ios` still exists. Login uses `login-highway.jpg`. Deploy Edge Functions run `40516183749` **success**: `admin-users` version 46, `INVITE_TTL_MS` = 7 days, email copy `הקישור בתוקף ל־7 ימים.`

## Event-form stash & responder-time baseline fix (2026-10-18)

- **Tablet stale-stash wipe fix:** `EventFormPage` (`variant="page"`) previously wrote `yahpaz.fillDraft.eventForm.<userId>:<eventId>` on every open without clearing on background autosave, and `applyStashedEventDraft` later overwrote fresh server fields with that old blank snapshot (which the 800ms autosave then persisted to Supabase, wiping `ended_at`, `notes`, `total_km`, `event_treated_vehicles`, and `event_responders`). Fixed by purging legacy pre-v2 `eventForm` stashes, clearing the stash whenever the draft matches `baselineRef.current` or finishes `persistLatest`, ignoring UI-only `responder.expanded` toggles in `eventDraftBaselineSnapshot`, and making `applyStashedEventDraft` non-destructive over existing server events.
- **Missing `events.ended_at` vs responder fallback (`פרטים חסרים: שעות`):** When `events.ended_at` (or `started_at`) is `null` in the DB and the form pre-fills `end_time` from `responderEnds`, Web `eventServerBaselineSnapshot` and Android `persistedEventDraftForRow` / `EventFormDetail.toPersistedDraft` keep the baseline at the stored DB value (`""`) so saving/autosaving persists `ended_at` to `public.events`. Restored wiped `notes` on events `7907` and `6577` and `ended_at` on `2806` in prod.

## Volunteer fill vs אחמ״ש משני (2026-10-15)

- Documenting a participation calls `apply_event_status_from_participations`, which updates `events.status`. The after-update trigger treated that as an אחמ״ש edit and locked the caller as אחמ״ש משני when they also had `shift_lead`. A responder without that role was never added.
- The RPC now sets `yahpaz.skip_auto_secondary` for that transaction. A real event edit still locks. Migration `20261015130000_skip_auto_secondary_on_participation_status.sql`, **live on prod** (applied 2026-10-15 with `supabase db query --linked`, then again by Deploy Edge Functions run `38711815505`, success). Removed **49** locked rows whose insert audit was a status-only event update by that same volunteer. **5** locked rows where the same person is also a responder stayed: their insert was a location pin write (`location_lat` / `location_lng`), not the fill status refresh. 30 secondary rows remain. Listed in Deploy Edge Functions after the cockpit KM migration.
- **Web live (2026-10-15):** Git CD deploy `6ad09a148395a4ad6e8b60f1` **ready**, published 2026-10-15T09:18:07Z, commit `abd6904` on `infra/bootstrap`. https://yahpz.com `/` 200 HE/RTL, bundle `assets/index-BT3-1VzO.js`. Ships the system שלוחה first in the selector, the fill fallback that no longer writes `events` directly, and delete on the 7-day locked event form. The delete RPC was already live from 2026-10-13.

## Missing-KM reminder vs the cockpit (2026-10-15)

- The login popup and the Events-page banner (`count_events_missing_lead_km`) no longer count an event that is still on the cockpit. The cockpit window is 5 hours from `created_at` (`COCKPIT_WINDOW_MS`). While it is there the shift is in progress. After it leaves, a missing lead KM still counts toward the threshold of 2.
- Completing an event is unchanged: `event_missing_lead_km` and `guard_event_done_requirements` still require KM. Migration `supabase/migrations/20261015100000_count_events_missing_lead_km_skip_cockpit.sql`. Listed last in Deploy Edge Functions so the older replace of the same function does not wipe it. **Live on prod** (workflow run `38681919836`, success 2026-10-15T04:32Z). `pg_get_functiondef` includes `created_at < now() - interval '5 hours'`. Web Git CD deploy `6ad057254488a26ef8729a5f` **ready**, commit `e993315`, published 2026-10-15T04:32:25Z.

## Event autosave (2026-10-13)

- A save used to UPDATE every event column and rewrite every participation from the form in memory. An empty field became SQL null, so a kilometer edit (or a form that had not loaded a column) deleted location, notes, and the rest. Web also showed "השינויים נשמרים אוטומטית" while those keystrokes were only local.
- Web `saveEventForm` and Android `updateUnitEvent` now PATCH only columns that differ from the last confirmed draft. Equal blanks are omitted. Clearing a field still writes null. Treated-vehicle rows are replaced only when quantities change. Secondary leads are left alone when the list did not change.
- Web page and cockpit both debounce (`COCKPIT_AUTOSAVE_MS`, 800). Background saves persist a partial draft; the explicit save buttons still require the minimum. A restored device copy is dirty against the server snapshot, so it is written. Hint is "שומר…" while dirty.
- **Android force-update (2026-10-18):** **0.3.47 / versionCode 61 / minVersionCode 61** (previous min **60** / 0.3.46). Target SDK 36. Signed with the existing upload key. APK `yahpaz-0.3.47.apk` 64,773,985 bytes, sha256 `d628d5f36adf300ef2168e33a074b1a031ee26f74f6178fa0ca5987ae5c8f9f2`. Published via git CD to yahpz.com/android/version.json.

## Event delete vs the 7-day edit lock (2026-10-13)

- The 7-day rule still blocks **editing** for a shift lead (`isEventEditAgeLocked`). Admin and super_admin are not age-locked. Filling an empty lead kilometer on a locked event is unchanged.
- **Delete is no longer time-limited.** `public.delete_event` lets the owning shift lead delete at any age, including after the edit lock, and still refuses another lead's event. `events_delete_cockpit_draft_lead` is the same ownership check with no `created_at` window. Migration `supabase/migrations/20261013190000_shift_lead_delete_event_any_age.sql`. **Live on prod** (applied 2026-10-13 with `supabase db query --linked`; `pg_get_functiondef` has no 2-hour interval). `supabase db push` still cannot be used: remote migration history has versions that are not in the local folder.
- The existing web event page already calls `delete_event` and shows delete independently of the edit lock, so that button works without a web deploy. The locked event form's delete button, and Android (RPC delete, delete with responders, delete on the locked screen), are local and not in 0.3.43.

## What this is

Web app for Yahpaz road-recovery volunteer unit (חילוץ בכבישים): manage volunteers/users and recovery **events**. Hebrew-only, full RTL, mobile-friendly.

Repo: `yhpz-2026`

## Accounts / hosting

| Service | Detail |
|---|---|
| Owner email | `omriland@gmail.com` |
| Supabase | Project `yahpaz-2026`, ref `rtvizpsfvtjowbimugns`, region `eu-central-1`, ~$10/mo |
| Supabase URL | `https://rtvizpsfvtjowbimugns.supabase.co` |
| Netlify | Site `yahpaz-2026`, id `d737d9f2-cda4-4f35-83f0-e44332fb52bd` |
| Netlify URL | https://yahpaz-2026.netlify.app |
| Custom domain | **yahpz.com** (+ www) on Netlify; DNS on Cloudflare |
| Cloudflare zone | `yahpz.com` id `0840a05bc431c56eb3479042a1e7f2ee` |
| DNS records | A `@` → `75.2.60.5` (DNS only; Netlify current apex LB); CNAME `www` → `yahpaz-2026.netlify.app` (DNS only) |
| Resend | Temp sender `send.responders-tlv.com` (choice 3); `yahpz.com` later when plan allows |

## Auth / admin seed

- Auth: email + password (Supabase)
- **Remember me (web, 2026-09-04):** login checkbox `זכור אותי במכשיר זה ל־30 יום` (default on). Session stays in `localStorage` for 30 days from that login; email is prefilled next time. Unchecked → `sessionStorage` (browser close signs out) and email is forgotten. Password is never stored by the app (browser password manager / Credential Management API only). Helper: `src/lib/rememberLogin.ts`.
- Seed admin: `omriland@gmail.com` — profile עמרי לנדמן / callsign Admin — roles `admin`, `shift_lead`, **`super_admin`**
- `super_admin`: DB-only grant (trigger blocks JWT insert/delete); not in role checkboxes/invite. Capabilities: set user password (`set_password`); change user email (`set_email` — Auth + `profiles.email`); impersonate active non–super-admin users (`impersonate` / `stop_impersonation` + `impersonation_audit`). Specs: `2026-08-11-yahpaz-super-admin-set-password-design.md`, `2026-08-11-yahpaz-super-admin-impersonation-design.md`
- `profiles.must_change_password` + RPC `clear_must_change_password()` for force-change gate after admin-set password
- Profile auto-created via `handle_new_user` trigger on `auth.users`

## Product decisions (locked)

- Roles: Admin (users + closed lists), Shift-lead (events), Responder (own participation fields); Super Admin (additive, DB-only — set passwords, change emails)
- Multiple responders per event; each has own details
- Event auto-`done` when **all** assigned responders are `done`; shift-lead sees **partial** until then
- Viewer-relative labels
- Online fill-later (not true offline PWA)
- Closed lists admin-managed: districts, event types, roads, vehicle kinds
- UI HE/RTL only; EN column names in DB
- **מספר אירוע uniqueness (2026-09-29):** `events.police_event_id` + `event_date` must be unique among **non-cancelled, non-blank** rows. Cross-day reuse is allowed. Blank/null מספר may repeat. A cancelled event does not occupy the number — reuse on that day is allowed (matches the existing client check). Prompt copy (inline field + toast, before save): `כבר קיים אירוע עם המספר הזה באותו תאריך.` A unique index cannot apply while **5523 on 2026-09-08** has two leftover drafts (`404db0e4-…` / `7dfe8ec5-…`); those rows stay. DB guarantee is trigger `events_reject_same_day_police_event_id` (advisory lock + 23505, grandfathers an unchanged active pair). Migration `20260929082322_events_same_day_police_event_id.sql` applied on `rtvizpsfvtjowbimugns`. `2222` on 2026-09-04 is cancelled+active — allowed.
- **Kilometers for calculations / refunds:** only `event_responders.total_km` (lead-entered). `odometer_start` / `odometer_end` are logging / future discrepancy only — never use them for sums, reports, or refunds.
- **Responder fill odometer:** user enters both `odometer_start` and `odometer_end`. Lead `total_km` is never shown on fill or to plain responders on event detail; complete still requires lead `total_km != null` (generic error). Spec: `2026-08-15-yahpaz-revert-auto-odometer-end-design.md` (supersedes auto-odometer-end).
- **Odometer field labels (HE):** `מד אוץ התחלה` / `מד אוץ סיום` (not `ק"מ התחלה` / `ק"מ סיום`). Lead km field remains `קילומטרים`.
- **End odometer trip (2026-11-24):** On event detail and the finished fill ledger, `מד אוץ סיום` shows the responder's own trip in parentheses: `54,374 (6 ק״מ סה״כ)` (end − start). The whole phrase stays inside the parentheses. Anyone who sees the odometer sees it, including a plain כונן. `ק״מ (אחמ״ש)` stays hidden from a plain כונן and is never that trip. A missing start, or a reversed pair, shows the end figure alone. Refunds and reports still use lead `total_km` only. **Live** via PR #100, merge `9fadb34` on `infra/bootstrap` at 2026-11-24T14:47:16Z. https://yahpz.com `/` 200 HE/RTL, bundle `assets/index-Ds-BPHdG.js`; the published script contains `` ` (`, … ` ק״מ סה״כ)` ``.
- **Documented event kilometer total (2026-12-02, live via PR #110):** On the event page, ledger row `סה״כ ק״מ` in פרטי האירוע sums every assigned responder's stored `event_responders.total_km` (0 counts; null is left out; מד אוץ is never added). A plain כונן sees it only when their own row is in תועדו (fill `done` and their `total_km` is stored — the same split as `mineInboxIsOpen`). אחמ״ש and מנהל see it whenever any kilometers are stored. Per-responder `ק״מ (אחמ״ש)` stays hidden from a plain כונן. Shift-born events do not show the row. No schema change. Live via PR #110.
- **Vehicles (2026-09-09):** Responders view-only on profile (may still set רכב ראשי via `set_default_vehicle` security definer). Add/edit/archive/delete only via admin panel. RLS `vehicles_write_admin` (admin only; was own-or-admin). Migration `20260909210000_vehicles_admin_only_write.sql`.
- **Vehicles after assignment (2026-09-27):** Adding a car (or renaming the volunteer) after they are on an event updates the open event. The form re-reads name, callsign, and whether קילומטרים applies when the tab is focused and when the assignment list changes; a restored device draft does not keep the old `hasVehicle`. Fill `בחירת רכב` reloads the user's cars on focus so the new plate can be chosen. **Web is live** (`707adfc`, PR #52 merged to `infra/bootstrap` 2026-09-28T03:22:16Z). An Android port was compiled locally as `d28b93d` on `cursor/live-vehicle-refresh-ee07` and was **not** on origin (push returned 403 for `cursor[bot]`). That branch is not the shipped app. **Shipped Android 0.3.39 is a version bump of `main` `f565554` (same behavior as 0.3.38), not the vehicle-refresh port.**
- **KM backfill (2026-09-09):** One-off on prod: for `events.created_at < 2026-09-01`, set null `event_responders.total_km` to varied 8–55 (`8 + abs(hashtext(id)) % 48`); stamped overdue/fill clocks to event `created_at` to avoid mail spam. **169 rows** updated.
- **Demo event data cleanup (2026-09-09):** One-off on prod for demo readiness. Deleted **2** empty shell events (no police id/type/location/road/treatment/notes/plates). Backfilled invented Hebrew TLV/demo details on most incomplete events (police id, type, district, road, location, patrol, notes, treatment; responder treatment/plate/route where needed). Left **~32** intentionally incomplete (~12%). Rough before→after: 274→272 total; complete 83→~240; incomplete 189→~32. Invented demo text only — not real PII.
- **Delete events without Event ID (2026-09-10):** One-off on prod: hard-deleted **8** null/blank `police_event_id` (UI מספר אירוע); 280→272; 0 remaining.
- **Missing lead-KM alerts (2026-09-09):** For `shift_lead` / `admin` when ≥2 events have any responder with `total_km` null: Events page top banner + login/refresh popup (`תזכירו לי מאוחר יותר` = sessionStorage dismiss; banner always while condition holds). RPC `count_events_missing_lead_km()`.
- **Shift-born UX (2026-09-09):** Never show `אחמ״ש טרם הזין ק״מ` on `origin=shift`. Missing `treatment_detail` → `ממתין לתיעוד` / pending mine inbox — never `סיימת לתעד`.
- **Super admin edit (2026-09-09):** `super_admin` bypasses `isAssignedVolunteerEventEditBlocked` (admins who are also responders stay blocked).
- **Fuel Mgmt hub cards (2026-09-09):** Same `ReportCatalogCard` as דוחות; forced white `default` variant only.
- **Per-responder freeze (2026-09-10):** Freeze is a **participation**, not an event. `event_responders.frozen_over_60km` / `frozen_suspicious_duplicate` drive החזר דלק, monthly detail, quarterly allocation and `refresh_profile_lifetime_stats`; `events.frozen_*` remain the "at least one frozen participation" aggregate (same meaning as before). Fixes: one responder ≥80 ק״מ used to void a teammate's justified refund on the same event. Approval stays event-scoped (`approve_event_freeze` + `approved_over_60km_responder_ids`). **Visibility:** `admin`/`super_admin` see the event when any participation is frozen (+ which volunteer, on event detail); `shift_lead` never; a responder only their own. Non-admins never fall back to the event aggregate. Migration `20260910140000_responder_level_event_freeze.sql` — **not yet applied on prod** (agent had no Supabase access to `rtvizpsfvtjowbimugns`); verified on a local PG16 replay of all freeze migrations. Spec: `2026-09-10-yahpaz-per-responder-event-freeze-design.md`. Android port pending.
- **Freeze migration applied (2026-09-11):** `20260910140000_responder_level_event_freeze.sql` is **live on prod**, applied by the **Deploy Edge Functions** workflow (run `34573664900`), which now lists it among the idempotent migrations it applies with `SUPABASE_ACCESS_TOKEN`. **That workflow is the way an agent reaches the prod database** — the Supabase MCP on cloud runs is authenticated to "Opeaz Org" only and returns `You do not have permission` for `rtvizpsfvtjowbimugns`. Post-migration prod state: 417 participations, 4 frozen on km, 0 duplicates; invariant check returned aggregate_mismatch **0**, missed_freeze **0**, refunds_restored **1** (one real participation whose fuel refund a teammate's ≥80 ק״מ had been voiding).
- **Freeze schema probe (2026-09-11):** Deploy order no longer matters. `src/lib/responderFreezeSchema.ts` probes `event_responders.frozen_over_60km` once per session; selects carry the `RESPONDER_FREEZE_FIELDS` token and `withResponderFreeze()` drops it on `42703` only. Pre-migration the fuel reports fall back to the event aggregate via `participationFrozen()` (= old behaviour, no refund regression); admins still see the mark, responders do not see their own yet. Probed prod REST 2026-09-11: `event_responders.frozen_over_60km` → 400 `42703` (missing); `events.approved_over_60km_responder_ids` / `approved_suspicious_duplicate` / `frozen_over_60km` → 200, so the migration's prerequisites are met. Verified every freeze-bearing select (events list/detail, cockpit, shifts list/detail, km exceptions, 3 fuel reports) returns **200** against the live pre-migration schema. Cloud-agent secrets hold only `VITE_*` — an agent cannot apply migrations (Supabase MCP sees only the Opeaz org) but the Netlify MCP does reach site `yahpaz-2026`.

### Event statuses

`draft` → `in_progress` → `partial` → `done`

### Participation statuses

`pending` → `in_progress` → `done`

## Schema (high level)

- `profiles` (includes `lifetime_event_count`, `lifetime_km`, `lifetime_stats_updated_at`), `vehicles` (includes `is_default` — one רכב ראשי per user; used on new `event_responders` insert + fill/personal-shift preselect), `user_roles`
- Lookups: `districts`, `event_types`, `roads`, `vehicle_kinds`
- `events`, `event_responders`, `event_treated_vehicles`
- RLS stubs in place; migration: `supabase/migrations/20260809120000_init.sql`

## Design reference

Visual source of truth: **`design-system-design-instructions/`** ("רשומה"). Read `00-how-to-use.md` first. Old hebrew-card-manager / Responders TLV reference is dead.

## Current app state

- **Fill-email stale-JWT + six-month reuse (2026-10-07):** **Live.** PR #58 fast-forwarded to `infra/bootstrap` `5a1d462`, then CLI pin `22d1271`. First Deploy Edge Functions run `37603391910` failed (`supabase/setup-cli` `version: latest` → GitHub rate limit). Pin 2.120.0; run `37603643615` **success** at 2026-10-07T09:55:08Z: applied `20261007120000_fill_token_stretch_remaining.sql` and deployed `responder-fill` **`--no-verify-jwt`** on `rtvizpsfvtjowbimugns`. Load/save use `supabaseAnon` so a stale access token cannot fake-expire the link. Tokens stay 180 days and reusable. https://yahpz.com `/` 200 HE/RTL, bundle `assets/index--tCkTv18.js` (etag `dbb3083446e50cc140a7810ab25cd20d-ssl`); live JS contains `persistSession:!1`. **Git CD is the live path.**
- **Date fields always DD.MM.YYYY (2026-10-06):** **Live.** PR #57 fast-forwarded to `infra/bootstrap` `78376f9`. Native `type="date"` followed the device locale (US phones showed `10/05/2026`). Shared `DateField` is digit-masked `DD.MM.YYYY` (רשומה) and stores ISO `YYYY-MM-DD`. Used on event form, shift form, fuel refund, reports, and availability. Calendar icon still opens a picker; the visible text is day-first. Netlify Git CD: https://yahpz.com `/` 200 HE/RTL, bundle `assets/index-CDoYHr3s.js` (etag `ac5626031cceb048636cfb6d63a097dc-ssl`, verified 2026-10-06T04:52Z). Live JS contains `יום.חודש.שנה`. No Edge/migration change.
- **Fill-email TTL + reuse (2026-10-05, incomplete):** PR #56 `857142f`, edge run `37337897572`. 180-day tokens, not reminted while valid. Volunteers still saw expired until the 2026-10-07 stale-JWT ship — `responder-fill` was still gateway-JWT verified.
- **Privacy policy security copy (2026-10-05):** **Live** on https://yahpz.com (same day’s earlier ship, PR #54 `6bcc9dd`). Do not list Snyk/Cloudflare/Supabase/Netlify in the policy text. `/privacy` stays behind its access check.
- **Latest Netlify prod (2026-10-07):** Git CD published the fill-email fix (`5a1d462` / tip `22d1271` CLI pin). https://yahpz.com `/` 200 HE/RTL, bundle `assets/index--tCkTv18.js` (etag `dbb3083446e50cc140a7810ab25cd20d-ssl`). **Git CD is the live path.** Do not use `npx netlify deploy --prod`.
- **Latest Netlify prod (2026-10-06):** Git CD published commit `78376f9` on `infra/bootstrap` (PR #57). https://yahpz.com `/` 200 HE/RTL, bundle `assets/index-CDoYHr3s.js`. **Git CD is the live path.** Do not use `npx netlify deploy --prod`.
- **Public SEO (2026-10-04):** Live. Git CD deploy `6ac1ebc4f081bb0008788ebf` **ready**, published 2026-10-04T06:02:58Z, commit `2804d33` on `infra/bootstrap`. Only `https://yahpz.com/` is indexable. Title `אבן דרך | היחידה הארצית לפינוי צירים`. Description states a closed volunteer system and names no operational detail. Visible line on the login masthead. `robots.txt` disallows `/android/`, `/ios/`, `/data/`, `/partner-api/`. Those paths plus `/delete-data` send `X-Robots-Tag: noindex`. Every other path sets `noindex` in the shared shell. Sitemap lists the homepage only. `/privacy` stays behind its access check. Prod smoke: `/` 200 with the new title and description; `/robots.txt` and `/sitemap.xml` 200; `/data/mile-posts.json` and `/android/version.json` 200 with `x-robots-tag: noindex` (version.json still 0.3.42 / min 53).
- App live on Netlify / yahpz.com; UI follows **רשומה** (`design-system-design-instructions/`)
- **Latest Netlify prod (2026-10-01):** APK + version.json Git CD deploy `6abdf1ab7dea690009573d77` **ready** at 2026-10-01T05:38:36Z (commit `40d81d5`). https://yahpz.com `/android/version.json` 200 with 0.3.42 / minVersionCode 53 (`cache-status` fwd=miss). APK https://yahpz.com/android/yahpaz-0.3.42.apk 200, 64,724,829 bytes, sha256 `abcd1b5354a110ca16c3f0efad0f1465028900dbba3b72b052c3506b73f18709`, upload cert SHA-256 `b35ec91aca13ab524f0382e548f1a3d4ef66076271c77c6d8e1135e4bb373045`. **Git CD is the live path.** Do not use `npx netlify deploy --prod`.
- **Latest Netlify prod (2026-09-29):** Feature Git CD deploy `6abb7a75fc5ddd0008eddc69` **ready** at 2026-09-29T08:45:34Z (commit `2a4bcba`). APK + version.json published by `6abb7ace3c70b60008641c0b` **ready** at 2026-09-29T08:46:49Z (commit `6f817ed`). Memory follow-up `fb7f0cf` published as deploy `6abb7b62b59a3f0008beb62d` at 2026-09-29T08:49:21Z. https://yahpz.com `/` 200 HE/RTL, bundle `assets/index-B5PF_HMh.js` / `assets/index-Cutx9iLd.css`. `/android/version.json` 200 with 0.3.41 / minVersionCode 52 (`cache-status` fwd=miss). APK https://yahpz.com/android/yahpaz-0.3.41.apk 200, 64,724,829 bytes, sha256 `724b371c44b159a31dd734ac32fe577db07581c5beb8624a853331af5902b9a2`. **Git CD is the live path.** Do not use `npx netlify deploy --prod`.
- **Latest Netlify prod (2026-09-28):** Feature + APK first published by Git CD deploy `6aba7ffe29983300089c6fa6` **ready** at 2026-09-28T14:56:56Z (commit `2f637e7`). Memory follow-up `cc2000f` published as deploy `6aba8091deb0600007e98b0b` at 2026-09-28T14:59:03Z. https://yahpz.com `/` 200, bundle `assets/index-BgRhknyi.js` / `assets/index-BRlXq7Pf.css`. `/android/version.json` 200 with 0.3.40 / minVersionCode 51 (`cache-status` fwd=miss). APK https://yahpz.com/android/yahpaz-0.3.40.apk 200, 64,724,829 bytes, sha256 `828138f9d6cbb0a7f19089a71198a3e0152febb2087a398b1b4e37eaa207623a`. Earlier attempts `6aba7d05b1c83a0008da3ebc` (`3a1990b`) and `6aba7dbeb2ec910008341666` (`d910f5a`) errored on unused `PATROL_CALLSIGN_NUMBER_ERROR` (`tsc` exit 2). **Git CD is the live path.** Do not use `npx netlify deploy --prod`.
- **Latest Netlify prod (2026-09-12):** Git CD deploy `6aa5829430dd9b0008b48736` **ready**, published 2026-09-12T16:50:51Z at https://yahpz.com, tip commit `75636a0` on `infra/bootstrap` (PR #47, fuel-report freeze snowflake + save confirm, fast-forward). Bundle `assets/index-BWHr9I5F.js`; smoke: `/` 200 HE/RTL. Preview was `6aa58177bd23060008fec375`. **Git CD is the live path.**
- **Latest Netlify prod (2026-09-10):** Git CD deploy `6aa21986240c820008666778` **ready**, published 2026-09-10T02:45:01Z at https://yahpz.com, tip commit `d1a33a0` on `infra/bootstrap` (memory note). Feature ship: `76b3440` + build fix `4ebf78f` (deploy `6aa21923f7e52f0008130a16`); first `76b3440` attempt `6aa218869f0f4e0008ede652` errored on unused `useRef`. **Git CD is the live path.**
- **Latest Netlify prod (2026-09-11):** Git CD deploy `6aa37b6e669a950008dfc234` **ready**, published 2026-09-11T03:55:43Z at https://yahpz.com, tip commit `f3da689` on `infra/bootstrap` (PR #45, per-responder freeze, fast-forward). Bundle `assets/index-BeEozeAm.js`; smoke: `/` 200 HE/RTL, `/android/version.json` 200, `/partner-api/openapi.yaml` 200. **Migration `20260910140000_responder_level_event_freeze.sql` still pending on prod** — the client runs on the old schema via the freeze probe until it is applied.
- **Android force-update (2026-10-01):** **Live.** **0.3.42 / versionCode 53 / minVersionCode 53** (previous min **52** / 0.3.41). Ports the live web KM-before-done write order: persist the event as `partial` via `eventStatusForRowWriteBeforeResponders`, write `event_responders.total_km`, then promote to `done`. Maps `לא ניתן להשלים אירוע לפני הזנת קילומטרים לכל הכוננים.` and the missing-end twin instead of the fake network toast. Signed with the existing upload key (cert SHA-256 `b35ec91aca13ab524f0382e548f1a3d4ef66076271c77c6d8e1135e4bb373045`, same as 0.3.41). APK `yahpaz-0.3.42.apk` 64,724,829 bytes (sha256 `abcd1b5354a110ca16c3f0efad0f1465028900dbba3b72b052c3506b73f18709`). Confirmed on https://yahpz.com/android/version.json (`minVersionCode` 53, `cache-status` fwd=miss) and https://yahpz.com/android/yahpaz-0.3.42.apk (`application/vnd.android.package-archive`, same sha256). GitHub fallback `yahpaz-android` `main` `site/android/version.json` matches. Source commit `8bbb587`. Web commit `40d81d5` (APK). Deploy `6abdf1ab7dea690009573d77`. Distribution is the sideload feed (Git CD), not Play. Do not create a new keystore.
- **Android force-update (2026-09-29, superseded):** **0.3.41 / versionCode 52 / minVersionCode 52** (previous min **51** / 0.3.40). Signed with the existing upload key (cert SHA-256 `b35ec91aca13ab524f0382e548f1a3d4ef66076271c77c6d8e1135e4bb373045`, same as 0.3.40). APK `yahpaz-0.3.41.apk` 64,724,829 bytes (sha256 `724b371c44b159a31dd734ac32fe577db07581c5beb8624a853331af5902b9a2`). Confirmed on https://yahpz.com/android/version.json (`minVersionCode` 52, `cache-status` fwd=miss) and https://yahpz.com/android/yahpaz-0.3.41.apk (`application/vnd.android.package-archive`, same sha256). GitHub fallback `yahpaz-android` `main` `site/android/version.json` matches. Source commit `eb141b1`. Web commits `2a4bcba` (locked KM + uniqueness) + `6f817ed` (APK). Distribution is the sideload feed (Git CD), not Play. Do not create a new keystore.
- **Event age lock, KM exception (2026-09-29):** A `shift_lead` cannot edit an event once `events.created_at` is more than 7 days ago (still editable at exactly 7 days). The lock stays for the whole event. Exception: `event_responders.total_km` stays fillable only while it is null, and only for a volunteer with an active (unarchived) vehicle. `0` is filled and cannot be changed. `admin` and `super_admin` stay fully unlocked. Web locked screen keeps `לא ניתן לערוך אירוע שנוצר לפני מעל ל-7 ימים` and adds those KM inputs (cockpit included). Save writes only those null→value KM via RPC `set_locked_event_lead_km`. Missing-KM popup threshold stays 2, including **להזנת הק״מ**. Migration `20260929120000_set_locked_event_lead_km.sql` applied on `rtvizpsfvtjowbimugns` and listed in Deploy Edge Functions (run `36544657455`, success). Web `2a4bcba`. Android unchanged for this slice.
- **Lead KM save vs `done` guard (2026-10-01):** `guard_event_done_requirements` rejects `events.status=done` while any vehicle-owning assignment still has null `total_km`. `saveEventForm` used to PATCH the event as `done` *before* writing lead KM, so filling the last KM 400ed. Live proof: הילה פנלון on yahpz.com (Samsung Browser) PATCH `events?id=eq.32992c80-…` (police **3207**) twice at 2026-10-01T04:33:49Z → postgres `לא ניתן להשלים אירוע לפני הזנת קילומטרים לכל הכוננים.`; toast was the fake network line. Fix: persist the event row as `partial`, write responder KM, then promote to `done`. `eventPersistFailure` now maps that Hebrew guard (and the missing-end twin) instead of “check connection”. No migration — trigger is correct. Client-only. **Web live:** Git CD deploy `6abdeea1d11414000804cf76` **ready** at 2026-10-01T05:26:08Z, commit `c6c5be6`. **Android 0.3.42** (`8bbb587`) uses the same write order in `createUnitEvent` / `updateUnitEvent`. Event 3207 left unchanged (`total_km` still null for ירון); Hila retries after a refresh.
- **Same-day מספר אירוע (2026-09-29):** Trigger live on prod. Web maps 23505 / the Hebrew unique-violation to `כבר קיים אירוע עם המספר הזה באותו תאריך.` Android 0.3.41 has the pre-save prompt plus the same mapping. Leftover **5523** drafts on 2026-09-08 were not deleted or merged. Migration `20260929082322_events_same_day_police_event_id.sql` listed in the same edge run. Web `2a4bcba`. Android `eb141b1`.
- **Android force-update (2026-09-28, superseded):** **0.3.40 / versionCode 51 / minVersionCode 51** (previous min **50** / 0.3.39). Signed with the existing upload key (cert SHA-256 `b35ec91aca13ab524f0382e548f1a3d4ef66076271c77c6d8e1135e4bb373045`). APK `yahpaz-0.3.40.apk` 64,724,829 bytes (sha256 `828138f9d6cbb0a7f19089a71198a3e0152febb2087a398b1b4e37eaa207623a`). Source `f981ecf`. Web `d910f5a` + `2f637e7`.
- **Responder hold until או״ק + כביש + מספר אירוע (2026-09-28):** A shift lead can save a manual event and attach a responder without those three fields (date + event type still required on a full save; draft save still needs only a date). The event stays off the responder — Android inbox (pending and logged) and `openFill`, web האירועים שלי, and `responder-api` — until all three are filled. Shift-born events (`origin=shift`) stay visible. Blank כביש is stored as `null` (empty string is not a uuid). Lead copy: `האירוע לא יוצג למתנדב עד שאו״ק, כביש ומספר אירוע מלאים.` Web `3a1990b` on `infra/bootstrap`. Android `f981ecf` (0.3.40). Edge `responder-api` deployed to `rtvizpsfvtjowbimugns` by workflow run `36438101954` (success, `--no-verify-jwt`).
- **Android force-update (2026-09-28, superseded):** **0.3.39 / versionCode 50 / minVersionCode 50** (previous min **49** / 0.3.38). APK `yahpaz-0.3.39.apk` 64,724,829 bytes. Source `3987396`. Web `f1c5a5f`.
- **Android force-update (2026-09-09):** 0.3.34 `versionCode` 45; `minVersionCode` 45; APK `yahpaz-0.3.34.apk` 64,659,293 bytes at https://yahpz.com/android/yahpaz-0.3.34.apk. Android commit `47cb3a6` on origin/main.
- **Prod smoke (2026-09-09):** yahpz.com 200 HE/RTL; `version.json` 200 with 0.3.34 / min 45; APK 200 64,659,293 bytes.
- **Migrations (2026-09-09):** `event_delete_with_responders` applied (remote name `20260909071841`; local file `20260909045235_event_delete_with_responders.sql`). Partner webhook cron **not** replayed (`20260908034425` already present).
- **Edge (2026-09-09):** `responder-fill` ACTIVE v21 (`verify_jwt` true); `responder-api` ACTIVE v7 (`verify_jwt` false).
- **iOS Ad Hoc live (2026-09-09):** Git CD commit `07853fe` on `infra/bootstrap`. Signed IPA build **14** (`1.0.0`), **6,076,317** bytes, Ad Hoc profile 2 devices expires 2027-08-17. Live `minBuild`/`latestBuild` **14** at https://yahpz.com/ios/version.json; IPA https://yahpz.com/ios/Yahpaz.ipa 200 6076317; manifest https://yahpz.com/ios/manifest.plist 200. Archive+export succeeded after Apple ID in Xcode. iOS source `dcd4736` on `feat/android-parity` (`CFBundleVersion=$(CURRENT_PROJECT_VERSION)`). Team `477WWCHXU7`, bundle `com.yahpz.responder`.
- Core flows: auth, events, responder fill, admin users + closed lists
- **Partner Telegram bot:** MCP-style connect via `/oauth/authorize?client_id&state`. **Profile חיבורים** (2026-09-04, PR #28): re-enabled + empty-state **קישור לטלגרם** starts the same OAuth consent flow (uses `list_apps` + `buildPartnerAuthorizeUrl` with current origin). Bot-initiated link still works. Spec: `2026-09-04-yahpaz-profile-telegram-link-design.md` (supersedes 2026-08-30 revoke-only). Fill API unchanged (`responder:fill`, 60-day token). Contract `/partner-api/` **v1.3**. Edge `partner-auth` responds live (Hebrew 401 without session); GitHub deploy workflow still skips when `SUPABASE_ACCESS_TOKEN` secret is missing.
- **Telegram live trip tracking (2026-09-05, PR #33):** `responder-api` `start_live_track` / `stop_live_track` mint/clear the same `track_token_hash` the SMS flow uses; bot pings existing `responder-track` `ping`. Completing a report also stops tracking (fail-open). Reuses `responder:fill` grant; no new consent. Spec: `2026-09-04-yahpaz-telegram-live-trip-tracking-design.md`. **`responder-api` ACTIVE v7** (`verify_jwt` false, 2026-09-09). GitHub workflow still needs repo secret `SUPABASE_ACCESS_TOKEN` for future deploys of `responder-api` + `responder-track` (`--no-verify-jwt`).
- **Assignment webhook Part B (2026-09-05, PR #34):** on `event_responders` insert, enqueue `assignment_created` to `partner_webhook_events` for each active unexpired grant + configured `oauth_clients.webhook_url`. Enqueue trigger is fail-open (assignment insert never rolls back). Minute `pg_cron` → `partner-auth` `deliver_webhooks` (HMAC-SHA256 `X-Yahpaz-Signature`, backoff). Admin sets URL + one-time `webhook_secret` on Partner Bot settings. Migration `20260905120000_partner_webhook_events.sql` (idempotent). Spec/plan: `2026-09-04-yahpaz-profile-telegram-link-design.md` Part B, `2026-09-05-yahpaz-partner-assignment-webhook.md`. **2026-09-09:** webhook cron not replayed (`20260908034425` already present). Edge `partner-auth` redeploy still needs `SUPABASE_ACCESS_TOKEN`.
- Desktop forms: ⌘/Ctrl+Enter primary submit + hint (`useDesktopFormSubmit`, `SubmitShortcutHint`) — desktop ≥1025px only; not on confirm dialogs
- Spec: `docs/superpowers/specs/2026-08-10-desktop-form-submit-shortcut-design.md`
- **Event create draft survival (2026-09-03):** `EventFormPage` boot effect depends on stable `userId` / lead name+callsign (not auth object refs). Typed אירוע חדש is kept across tab-focus `TOKEN_REFRESHED`. Local stash (`eventFormStash`) runs on all viewports (was mobile-only).
- **Form draft survival (2026-09-03, expanded):** Same pattern on shift form, responder fill, shift-born fill (stash added), profile vehicles, unit broadcast compose, admin create-user stash keys. Shared helper: `formDraftSurvival.shouldKeepLiveFormBoot`.
- Toasts: mobile top-center via flex (RTL-safe; no `translateX` centering); desktop bottom-inline-start. Spec: `docs/superpowers/specs/2026-08-11-mobile-toast-design.md`
- Admin users mobile cards: ⋮ overflow menu (same actions as desktop) + internal `--space-3` rhythm; spec `2026-08-11-mobile-admin-users-card-design.md`
- Sticky form footers: upward `--shadow-scroll-cue` while scrollport overflows (`FormStickyFooter` on responder fill / event / shift). Spec: `docs/superpowers/specs/2026-08-11-sticky-footer-scroll-cue-design.md`
- Mobile shell: viewport-locked flex (`height: var(--app-height)` from `visualViewport` via `bindAppViewportHeight`; html/body/#root `overflow: hidden`); `.shell__main` scrolls; bottom tab bar **in-flow** (not `position: fixed`) to avoid iOS Safari mid-scroll drift / blank gap below chrome. Sticky form footers use `inset-block-end: 0` against main.
- Snyk security badge: English “Protected by Snyk” + logo in `AppShell` footer on non-immersive logged-in screens; links to snyk.io. Spec: `docs/superpowers/specs/2026-08-11-snyk-security-badge-design.md`
- Unit events desktop search: RPC `search_unit_event_ids` — police id / road / location / shift-lead + responder name & או״ק. Spec: `docs/superpowers/specs/2026-08-12-yahpaz-events-search-by-responder-design.md`
- **KM discrepancy report (2026-08-16):** אירועים עם פערי דיווח ק״מ shipped in reports library; spec `docs/superpowers/specs/2026-08-16-yahpaz-km-discrepancy-report-design.md`; admin-only; compares odometer delta vs lead `total_km`; confirm replace writes `total_km` only (odometers unchanged).
- **Profile lifetime stats (2026-08-16):** פרופיל card `סיכום פעילות` reads snapshot columns on `profiles` (events + km; same inclusion as החזר דלק). `refresh_profile_lifetime_stats()` + `pg_cron` 07:00/19:00 Asia/Jerusalem. Clients cannot write the columns. Spec: `2026-08-16-yahpaz-profile-lifetime-stats-design.md`.
- **Default vehicle (2026-09-01):** `vehicles.is_default` (רכב ראשי). Profile star when 2+ active cars; `set_default_vehicle` RPC; new `event_responders` insert copies that plate; fill + personal-shift preselect it. Spec: `2026-09-01-yahpaz-default-vehicle-design.md`. **Not yet applied on prod** — UI fallback retries without `is_default` so the vehicle list still loads.
- **24-hour time (2026-09-03):** Event time inputs are digit-masked `HH:mm` (not native `type="time"`, which followed device 12/24). Display formatters use `hour12: false` + `hourCycle: 'h23'`. Same pattern as Android `TimeField`.
- **Form field limits (2026-09-05):** Event `מספר אירוע` max 7 digits (`maxLength` + `policeEventIdForInput`). Lead `קילומטרים` max 3 digits. Create-event `או״ק ניידת` max 16 characters. Treated plates accept **5–8** digits (was 7–8); format 5=`XX-XXX`, 6=`XXX-XXX`. Error copy: `יש להזין 5 עד 8 ספרות.`
- **Treatment-detail hint (2026-11-21):** The hint is the static string `מינימום 25 תווים` (no counter, no max length). Minimum of 25 trimmed characters is unchanged.
- **Latest `infra/bootstrap` tip (2026-09-10):** `d1a33a0` Record prod deploy; prior `4ebf78f` useRef build fix; `76b3440` vehicles admin-only / KM alerts / shift-born UX.

## Marketing teaser render (2026-09-12)

- `tools/teaser/` renders a square social/WhatsApp teaser by loading `src/styles/{tokens,base,components}.css` in headless Chrome, so the cards in the image are the **real** רשומה components (mine-inbox `card event-card-shell--manual`, event-detail letterhead + `ledger` + `license-plate--sm` plate stack, cockpit `יומן משמרת` reel) — never redrawn approximations.
- `./tools/teaser/render.sh [out.png]` → 2160×2160 PNG (device scale 2); downscale to 1080×1080 for WhatsApp. Needs network (fonts come from Google Fonts, same link as `index.html`).
- To change content, edit the markup in `tools/teaser/teaser.html` by copying from the matching `.tsx`. Harness CSS may only place/rotate the floats and draw the background — it must not restyle components.
- Background plate `tools/teaser/bg.png` is generated art (navy, no text/UI).

## Email (Resend)

- Decision (2026-08-09): keep temporary sender domain until Resend plan allows apex `yahpz.com` fully (choice 3).
- Invites via Edge Function `admin-users` + Resend HTTP API (not Supabase SMTP mailer).
- Invite copy (approved 2026-08-10): subject `הזמנה למערכת אבן דרך - יחפ״צ`; brand **אבן דרך**; CTA `להשלמת הרישום`; sender display `אבן דרך - יחפ״צ`.
- Invite link TTL: **7 days** (`profiles.invite_token_expires_at`; Edge `admin-users` `INVITE_TTL_MS`). Email + create-user hint: `הקישור בתוקף ל־7 ימים.` Expired → `קישור ההזמנה פג תוקף. בקשו הזמנה חדשה.` Admin resend mints a fresh 7-day token. **Live** on `admin-users` version 46 (Deploy Edge Functions run `40516183749`, 2026-10-27).
- **Generic transactional mail (2026-08-12):** Edge Function `send-email` + `_shared/email.ts` shell; admin JWT or service-role; recipients = active `profiles` only (`user_id`). Spec: `2026-08-12-yahpaz-generic-email-and-fill-link-design.md`.
- **Fill-ready auto email:** when a volunteer is assigned, or lead `total_km` first set → `responder-fill` `notify_fill_ready` (idempotent via `fill_ready_emailed_at`). Scoped **180-day** `fill_token` for fill without Auth session (was 7 days; volunteers may log weeks later). Helper: `_shared/fillTokenTtl.ts`. The same email link is reusable across the six months: load/draft/complete do not consume it, and a still-valid token is not reminted (so they can log something, then reopen the same mail). New tokens are deterministic HMAC of the assignment id (`FILL_TOKEN_SECRET` or service-role key) so reminder mail repeats the same URL. Legacy random hashes that are still valid are left in place; overdue mail then uses `?fill_event=` instead of minting a new token. After 180 days → login + `yahpaz:post_login_fill` return. Client load/save use `supabaseAnon` so a stale user JWT cannot fake-expire the link; deploy `responder-fill` with `--no-verify-jwt`. Migrations `20261005160000_fill_token_ttl_180d.sql` + `20261007120000_fill_token_stretch_remaining.sql` stretch leftover short hashes to `now() + 180 days`. Listed in Deploy Edge Functions. Env: `RESEND_API_KEY`, optional `EMAIL_FROM` (default `alerts@send.yahpz.com`), `INVITE_REDIRECT_TO` for link base.
- **Deployed (2026-08-12):** migration `20260812160000_event_fill_token.sql` applied; Edge Functions `send-email` + `responder-fill` ACTIVE on project `rtvizpsfvtjowbimugns`. Secrets: `RESEND_API_KEY`, `INVITE_REDIRECT_TO`, `EMAIL_FROM`.
- **Merged + Netlify prod (2026-08-15):** email/fill-token merged to `infra/bootstrap`; production deploy live on https://yahpz.com (deploy `6a7ff55309294f5fc12c908a`).
- **Merged + Netlify prod (2026-08-15):** mobile bottom chrome fix (`--app-height` / viewport lock) merged to `infra/bootstrap` (PR #7); live on https://yahpz.com.
- **Merged + Netlify prod (2026-08-15):** revert auto odometer end + hide lead km (PR #8 → `infra/bootstrap` `119a8ab`); production deploy `6a80ae593b19dc0008034c77` on https://yahpz.com. **Pending:** redeploy Edge `responder-fill` (needs `SUPABASE_ACCESS_TOKEN`) so fill-token path matches client.

## Shifts (design approved 2026-08-10; UX revise same day)

- Spec: `docs/superpowers/specs/2026-08-10-yahpaz-shifts-design.md` (lifecycle UI superseded)
- Independent Shift log + optional Event links (not Event parent)
- `shift_kind`: morning / midday / reinforcement / escort / other (שם משמרת)
- Vehicle: `patrol_north` | `patrol_center` | `personal` → label **רכב פרטי** (+ plate)
- Form: single **שמירה**; no start/close/reopen; `total_km` computed via `computeTotalKm`
- Assigned responders edit on/after `shift_date` (`canEditShiftByDate`); future → view-only; save with `syncResponders: false`
- **Identity lock:** responders cannot change `shift_date` / `shift_kind` / `vehicle_type` / `personal_vehicle_id` — UI disabled + client omit + DB trigger `enforce_shift_identity_edit`. Only `admin` / `shift_lead`. Spec: `2026-08-11-yahpaz-shift-identity-fields-lock-design.md`
- Admin delete via detail Dialog (`deleteShift`)
- Out of scope v1: open signup roster, payroll, GPS

## Shifts implementation notes (2026-08-10)

- Schema: `20260810120000_shifts.sql`, peer RLS `20260810150000`, kind/delete/responder-edit `20260810160000`
- `shift_kind`: בוקר / צהריים / תגבור / ליווי / אחר; vehicle personal label = רכב פרטי
- No start/close lifecycle UI; save requires date + kind + vehicle; km auto from odometers
- Admin-only delete; assigned responders edit on/after shift_date (future view-only)
- Nav: personal top, כלים לאחמ״ש, ניהול; desktop sidebar on all list views
- Mobile tab bar only: האירועים שלי · המשמרות שלי · אירועים · משמרות · משתמשים (role-gated). No profile / km exceptions / fuel / lists tabs — profile via app-bar; fuel+lists via admin segment; km exceptions desktop sidebar only.


## Fuel refund report (shipped 2026-08-10; revised same day)

- Spec: `docs/superpowers/specs/2026-08-10-yahpaz-fuel-refund-report-design.md`
- Admin-only **החזר דלק** (`FuelRefundPage`, view `fuel_refund`)
- Date filter: event **`created_at`** (when shift-lead reported), not `event_date`
- Include only participations with lead-entered **`total_km` IS NOT NULL** (0 counts; null excluded)
- **No filter** on event status, participation status, or cancelled — km entered is enough
- All active users as rows; columns: כונן · קילומטרים · אירועים
- Out of scope: money math, CSV, shift km
- **Freeze mark (2026-09-12):** On שימוש בדלק and quarterly allocation, a snowflake next to the name when that volunteer has frozen participations in the viewed period (`frozen_event_count`; tooltip `יש אירוע הקפאה אחד` / `יש X אירועי הקפאה`). Frozen km stay excluded. Saving or locking a quarter with freezes asks to confirm (`שמירה למרות אירועים קפואים`); autosave is skipped until they confirm.

## Exceptions hub (implemented 2026-08-10)

- Nav **חריגים** under כלים לאחמ״ש (desktop; `shift_lead` + `admin`); AppView `exceptions`
- Sub-tabs: **חריגי ק״מ** (live) · **אירועים כפולים** (placeholder `בקרוב`)
- KM report: lead-entered `total_km >= 60` (any participation status; not odometer); cancelled included; `kmExceptionsReport.ts`
- Spec (KM): `docs/superpowers/specs/2026-08-10-yahpaz-km-exceptions-report-design.md`

## Event detail map hero (2026-08-11)

- Spec: `docs/superpowers/specs/2026-08-11-yahpaz-event-detail-map-hero-design.md`
- When `location_lat`/`location_lng` present: faded Static Maps band behind event detail letterhead (layout B), pin, no click-out
- Needs **Maps Static API** enabled on the same `VITE_GOOGLE_MAPS_API_KEY`

## System שלוחות + Places location (2026-08-11)

- Spec: `docs/superpowers/specs/2026-08-11-yahpaz-system-districts-places-location-design.md`
- One system district: `code=station_other_duplicated`, name `תחנה / אחר / משוכפל` — DB trigger locks rename/delete/deactivate
- When selected on event form: מיקום = Places autocomplete (HE, IL); free-text always first; location required
- Store: `events.location` + optional `location_place_id` / `location_lat` / `location_lng`
- Env: `VITE_GOOGLE_MAPS_API_KEY` (Places API New; referrer-restricted). Ops setup in Google Cloud + Netlify.

## Phone OTP (production 2026-08-12)

- Spec: `docs/superpowers/specs/2026-08-12-yahpaz-phone-otp-twilio-design.md` (provider later switched)
- Provider: **Soprano SMS** (same account as responders) — not Twilio
- Edge secrets: `SOPRANO_USER`, `SOPRANO_PASSWORD`, `SOPRANO_SOURCE` (`Konenut TLV`)
- Migrations applied; Edge `phone-otp` deployed; PR #5 merged to `infra/bootstrap` → live on yahpz.com

## Open / next

1. Three-role production smoke (invite → event → fill → done) + shifts acceptance
2. Later: add/verify `yahpz.com` on Resend when plan allows
3. Set `VITE_GOOGLE_MAPS_API_KEY` in Netlify + `.env.local` for Places autocomplete
4. Smoke phone OTP on production (enable per user → SMS → login / משתמשים gates)
5. ~~Add GitHub repo secret `SUPABASE_ACCESS_TOKEN`~~ — **done and working (verified 2026-09-11).** The secret exists; **Deploy Edge Functions** has succeeded on every `infra/bootstrap` push since 2026-09-08 (it exits 1 when the secret is missing), redeploying all ten functions each run. Any note elsewhere saying live Edge lags the repo is stale.

## Netlify CD

- Linked (2026-08-09): GitHub `omriland/yhpz-2026`, branch `infra/bootstrap`
- **Live prod path (2026-09-09):** Git CD. Do not rely on `npx netlify deploy --prod` (failed JSONHTTPError Not Found that day).
- Build env set: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` (all contexts); `NODE_VERSION=22`
- **Security headers (2026-08-16):** `netlify.toml` sets HSTS, `X-Content-Type-Options`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy` (camera/mic/geo/payment off). CSP deferred (Fonts/Maps/PostHog/Supabase). **LIVE on https://yahpz.com** (merged PR #9 → `infra/bootstrap`; browser smoke PASS, clean console).
- **Edge CORS allowlist (2026-08-16):** functions reject `*`; reflect Origin only for `yahpz.com` / www, `yahpaz-2026.netlify.app`, Netlify `*--yahpaz-2026.netlify.app` previews, and `localhost:5173` / `127.0.0.1:5173`. Shared: `supabase/functions/_shared/cors.ts`. **Code on `infra/bootstrap`; live Edge still `*` until redeploy** (needs `SUPABASE_ACCESS_TOKEN`). Workflow: `.github/workflows/deploy-edge-functions.yml` (skips if secret missing).
- **Dependabot (2026-08-16):** weekly npm updates via `.github/dependabot.yml` on `infra/bootstrap`.


## Auth URLs

- Set (2026-08-09): Site URL `https://yahpz.com`; redirects include yahpz.com, netlify.app, localhost:5173

## Do not

- Hardcode secrets in repo
- English UI strings in product surfaces
- Netlify Functions in v1 (RLS-only client)
- True offline sync in v1
