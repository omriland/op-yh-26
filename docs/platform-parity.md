# Platform parity: web, Android, iPhone

One page that shows which Yahpaz features each app has, and what is missing where.

## Last checked

Date: 2026-11-25

| App | Commit checked | Released version |
|---|---|---|
| Web | `4ffb14c` (origin/infra/bootstrap) | live at yahpz.com |
| Android | `34f5d56` (main) | 0.3.64 (78), 2026-11-16 |
| iPhone | `dece879` (release/build19-icon, local branch) | none public yet; build 1.0.2 (19) sent to App Review 2026-11-19 |

For iPhone, "has it" means "in build 19". origin/main of the iPhone repo is stale.

## Legend

✅ has it · ❌ missing · 🔶 in progress (on a branch, not released) · — not needed on this platform · ? unsure

## Biggest gaps

1. Phones have no event filters or saved views (lead, vehicle type, plate, dates). Web has them since 2026-11-05.
2. Shift hours and the live shift screen (web 2026-11-22) are on neither phone.
3. iPhone cannot fill the shared crew report of a shift-born event. Android can.
4. Android has no push notifications (no device registration). iPhone registers for push.
5. Android has no "delete my account". iPhone and web have it.
6. The trip distance next to the end odometer (web 2026-11-24) is on neither phone.
7. iPhone has no broadcast (תפוצה), fuel quarter tool, closed-lists settings or lead cockpit list. Android has them.
8. Live location sharing is off in the iPhone build (compiled out). Android has it.
9. Phones have no Telegram bot link, phone-code (OTP) sign-in, or reports "activity summary" and "inactive volunteers".
10. Android 0.3.65 (calmer leaders' events tab) is not released yet (branch only).

## Sign-in and account

| Feature | Who | Web | Android | iPhone | Notes |
|---|---|---|---|---|---|
| Email and password sign-in | all | ✅ | ✅ | ✅ | |
| Forgot password (reset link) | all | ✅ | ✅ | ✅ | |
| First password from invite link / forced password change | new members | ✅ | — | ✅ | Android: opens the web set-password page |
| Phone one-time code sign-in (SMS) | all | ✅ | ❌ | ❌ | Android only lets admin switch users to it |
| Remember me, 30 days | all | ✅ | — | — | Apps stay signed in |
| Delete my account | all | ✅ | ❌ | ✅ | iPhone since build 18; web since 2026-11-03 |
| Sign out | all | ✅ | ✅ | ✅ | |
| Change password | all | ✅ | ✅ | ✅ | |
| Forced update screen | all | — | ✅ | ✅ | |
| Optional update prompt | all | — | ✅ | ✅ | Android 0.3.59; iPhone build 19 |
| Prompt to refresh after new deploy | all | ✅ | — | — | |
| Privacy policy page | all | ✅ | ✅ | ✅ | |
| Support page, data-deletion page, store-review demo account, pre-launch gate | public/store | ✅ | — | — | Web-only by nature |

## Navigation and general

| Feature | Who | Web | Android | iPhone | Notes |
|---|---|---|---|---|---|
| Role-based tabs (sidebar on web, bottom bar on phones) | all | ✅ | ✅ | ✅ | |
| Admin "view as" a user / a role | admin | ✅ | ✅ | ✅ | Web: super admin |
| Feedback form (text, voice, files) | all | ✅ | ✅ | ✅ | |
| Feedback inbox and task board | super admin | ✅ | — | — | Web-only; the SMS text is approved before it is sent, since 2027-01-01 |
| Form drafts kept on device | all | ✅ | ✅ | ✅ | |
| Ctrl/Cmd+K search shortcut, sidebar resize, footer | all | ✅ | — | — | Desktop only |
| Session heartbeat (last seen) | all | — | ✅ | ✅ | |
| Remote texts, colours, flags | all | — | ❌ | ✅ | iPhone reads app_config; Android has no such code |

## Events list (אירועים)

| Feature | Who | Web | Android | iPhone | Notes |
|---|---|---|---|---|---|
| Unit events list with search | lead, admin | ✅ | ✅ | ✅ | |
| Filters: lead, on-duty, event number, dates, plate, vehicle type | lead, admin | ✅ | ❌ | ❌ | Web since 2026-11-05; Android has filter chips only |
| Saved named filter views | lead, admin | ✅ | ❌ | ❌ | Web since 2026-11-05 |
| Default to my own events, toggle for others | lead | ✅ | ✅ | ✅ | iPhone: showOthersCreatedEvents toggle in UnitEventsView |
| Show or hide shift-born events | lead | ✅ | ✅ | ❌ | |
| Calmer leaders' events tab | lead | — | 🔶 | — | 0.3.65 branch |
| My events (האירועים שלי) | responder | ✅ | ✅ | ✅ | |
| Search my events | responder | ✅ | ✅ | ✅ | |
| Cancelled events marked | all | ✅ | ✅ | ✅ | Web: a cancelled event that still needs a report shows בוטל, ממתין לתיעוד. Lists still show הושלם and תועד חלקית. Android source has the same label and is not published. iPhone still shows בוטל. |
| Delete an event (owner or admin) | lead, admin | ✅ | ✅ | ✅ | |

## Event create and edit

| Feature | Who | Web | Android | iPhone | Notes |
|---|---|---|---|---|---|
| Create and edit an event | lead | ✅ | ✅ | ✅ | |
| Assign responders (מתנדבים), named confirm to remove | lead | ✅ | ✅ | ✅ | |
| Secondary lead (אחמ״ש משני) | lead | ✅ | ✅ | ✅ | |
| Lead assigns self as responder | lead | ✅ | ❌ | ❌ | A lead who picks themselves in the responder list stops leading the event. A main lead alone picks a new main; a main with secondaries gets the earliest-added secondary pre-selected; a secondary leaves and the main stays. Through RPC `lead_self_assign_as_responder` (2026-12-14). Blocked on events opened from a shift. Phones do not offer it; the database refuses a lead who is also a responder on a regular event. |
| Place search with highway junctions | lead | ✅ | ✅ | ✅ | |
| Optional station (תחנה) | lead | ✅ | ✅ | ✅ | |
| Event notes | lead | ✅ | ✅ | ✅ | |
| Manual event held until number, road and or-ak filled | lead | ✅ | ✅ | ✅ | |
| Same-day event number refused | lead | ✅ | ✅ | ✅ | |
| Cancel / uncancel flag | lead | ✅ | ✅ | ✅ | |
| Mark a shift event (אירוע ממשמרת) as cancelled from the shift page | all | ✅ | ❌ | ❌ | Anyone who can see the shift (its crew, shift leads, admins), within the shift event window, blocked when vehicles were treated. Sets `is_cancelled` and status done through RPC `cancel_shift_event` (2026-12-10). Phones have no live shift screen; they read the result. |
| Lead KM before marking done | lead | ✅ | ✅ | ✅ | |
| KM freeze at 80 | lead, admin | ✅ | ✅ | ✅ | Android: KM_EXCEPTION_THRESHOLD = 80, frozen mark |
| Event form autosave on device | lead | ✅ | ✅ | ✅ | |
| 7-day edit lock for non-admins | lead | ✅ | ✅ | ✅ | |
| מיקום הנת״צ next to נת״צ | lead | ✅ | ✅ | ❌ | Optional short text on the regular event form and the event page (2026-12-02), and in the cockpit form (2026-12-26). Typing in it turns נת״צ on (2027-01-01). Column `events.bus_lane_location` is already on the live database. Android since 0.4.2. iPhone does not show or write it. |

## Event page and photos

| Feature | Who | Web | Android | iPhone | Notes |
|---|---|---|---|---|---|
| Event detail with responders and status | all | ✅ | ✅ | ✅ | |
| Download an event as a PDF report (`ייצוא דוח`) | admin | ✅ | — | — | Web-only |
| Photo and video gallery | all | ✅ | ✅ | ✅ | Phones: inside fill and event view |
| Add photos to a shift event without being on its crew, at any time | admin, super admin | ✅ | not checked | not checked | Web and database 2026-12-27. The database accepts it from the phones too; whether they show the button to a manager off the crew was not checked |
| Take a photo from the event's photo area | all | ✅ | not checked | not checked | Web 2026-12-26: `צילום תמונה` opens the camera on Android browsers; on iPhone the browser's own menu, not checked on a real phone |
| Photo size picked on the phone or computer | all | ✅ up to 50 MB | not checked | not checked | Web 2026-12-20 (was 30 MB, 20 MB before); shrunk to 1600 px, at most 1.5 MB before upload; RAW/DNG refused with a message; videos stay 25 MB |
| Link a photo to a treated vehicle | responder | ✅ | ✅ | ✅ | Web 2026-11-03 |
| Personal-vehicle prompt for photo with no vehicle | responder | ✅ | ✅ | ❌ | Android 0.3.62; no prompt code in build 19 |
| Map pin on highway events | all | ✅ | ✅ | ✅ | |
| העשרות (comments, up to five photos) with gold mark | all | ✅ | ❌ | ❌ | Web 2026-11-27, on the event page; also in the cockpit since 2026-12-25; not yet on the shift-born event screen |
| Event kilometer total on a documented event | all | ✅ | ❌ | ❌ | Web 2026-12-02. `סה״כ ק״מ` on the event page sums each responder's stored lead kilometers. A plain responder sees it once the event is in תועדו. Each person's `ק״מ (אחמ״ש)` stays hidden from them. |

## Responder fill (filling in the event report)

| Feature | Who | Web | Android | iPhone | Notes |
|---|---|---|---|---|---|
| Fill in the app | responder | ✅ | ✅ | ✅ | |
| Fill by emailed link | responder | ✅ | — | — | Web-only by nature |
| Treated plates, several vehicles | responder | ✅ | ✅ | ✅ | |
| Plate types for treated vehicles (yellow, military, police, military police, embassy, צמ״ה) | responder | ✅ | ❌ | ❌ | Web 2026-12-24. Column `event_treated_plates.plate_type`. The phones add yellow plates only and draw every plate yellow. A report saved from a phone keeps the types that were set on the web. |
| Plate read from photo or camera | responder | ✅ | ✅ | ✅ | Experimental on phones |
| Odometer start and end | responder | ✅ | ✅ | ✅ | |
| Trip distance next to end odometer | responder | ✅ | ❌ | ❌ | Web 2026-11-24 |
| Autosave draft | responder | ✅ | ✅ | ✅ | |
| Responder can log a cancelled event | responder | ✅ | ✅ | ✅ | Android 0.3.55; iPhone FillView handles cancelled fills |
| Finish note minimum 25 characters | responder | ✅ | ✅ | ❌ | Android: TREATMENT_DETAIL_MIN_ERROR; no 25-char check in iPhone |
| "סיימת לתעד" when lead KM missing | responder, lead | ✅ | ✅ | ✅ | |
| Document before lead enters KM | responder | ✅ | ✅ | ✅ | |
| Edit own finished report for 12 hours | responder | ✅ | ✅ | ❌ | Web 2026-11-29. Clock starts at the first סיום דיווח and does not move. Android: `עריכת הדיווח` on the event page since 0.4.4. iPhone unchanged. |
| Missing-KM alerts and reminders for lead | lead | ✅ | ✅ | ✅ | Web: the alert opens a list of exactly the events it counts. Phones not checked for that. |

## Shifts (משמרות)

| Feature | Who | Web | Android | iPhone | Notes |
|---|---|---|---|---|---|
| Unit shifts list | shift lead | ✅ | ✅ | ✅ | |
| Create and edit a shift | shift lead | ✅ | ✅ | ✅ | |
| Volunteer edits own shift until 30 days after it ends | crew | ✅ | ❌ | ❌ | Web and database 2026-12-09. After the limit the web shows לא ניתן לערוך משמרת זו היות ובוצעה לפני למעלה מ-30 יום. The phones show their usual no-permission text (the event save shows the server text חלון התיעוד של המשמרת נסגר.), and the server refuses their save. |
| אחמ״ש deletes own shift while nothing is logged | shift lead | ✅ | ❌ | ❌ | Web 2026-11-27; only a shift the lead created |
| My shifts (המשמרות שלי) | responder | ✅ | ✅ | ✅ | |
| Shift hours with overlap checks | shift lead | ✅ | ❌ | ❌ | Web 2026-11-22 |
| Live shift screen, crew completes events | crew | ✅ | ❌ | ❌ | Web 2026-11-22 |
| אירוע חדש inside a shift: from 30 minutes before the start until 30 days after the end | crew, shift lead, admin | ✅ | ❌ | ❌ | Web and database 2026-12-10. The same window for everyone; the server refuses outside it. A shift without hours never offers it, and shifts made on the phones have no hours. Since 2026-12-27 the 30 days do not stop an admin or super admin, here or for סימון כבוטל. |
| Delete an empty event on the shift you are on | crew | ✅ | ❌ | ❌ | Web 2026-12-02. A shift lead on the crew can delete it even when they are not that shift's lead. A filled event stays. |
| Shift-born events: shared crew report | crew | ✅ | ✅ | ❌ | Android 0.3.51; iPhone only lists them |
| Crew enters shift odometer | crew | ✅ | ✅ | ❌ | On a private-car shift only admin and super admin set kilometres (web and database, 2026-12-09). Android's kilometre sheet still shows for others and fails with its generic save-failed text until a release hides it. iPhone writes no shift kilometres. |
| Choose the event אחמ״ש when logging a shift event | responder | ✅ | ❌ | ❌ | Web 2026-11-27; the old main אחמ״ש becomes a secondary |
| ניידת במקום on a live-shift event | crew | ✅ | ❌ | ❌ | Web: optional text, 16 characters, on the shared report. Column `events.on_site_patrol`. Phones read the same table and do not show or write the field yet. |
| מנהל משמרות: change סוג אירוע of a shift event, edit private-car מד אוץ, delete another אחמ״ש's shift event (filled: מנהל משמרות and מנהל־על only) | מנהל משמרות, admin, super admin | ✅ | ❌ | ❌ | Web and database 2026-12-11; web only. Android and iPhone treat the person as an אחמ״ש, so the database refuses these there. |
| Super admin reopens a responder log | super admin | ✅ | — | — | Web-only |
| Manager reopens a finished shift (נסגרה), or one past its 30 days, for the crew | admin, super admin | ✅ | — | — | Web and database 2026-12-20, web only by nature. `פתיחת המשמרת לתיעוד` in the ⋮ menu of the shift screen, at any age of a finished shift: the crew gets a window (1 to 30 days, 7 by default) with the rights of the first 30 days, and the super admin can also put chosen done events back to in progress. Stored in `shifts.crew_reopened_until` (also `crew_reopened_by`, `crew_reopened_at`). The phones call the same database functions, so a save from a phone is accepted during the window. Neither phone has a button for it, and I did not check in the phone repos whether they show anything for a reopened shift or let a volunteer reopen a done event. |

## Volunteer profile and availability

| Feature | Who | Web | Android | iPhone | Notes |
|---|---|---|---|---|---|
| Profile with activity summary | volunteer | ✅ | ✅ | ✅ | |
| Lifetime KM hidden for responder-only | responder | ❌ | ✅ | ✅ | Web shows every user their own KM since 2026-11-27 |
| My KM by month and quarter, frozen events counted | all | ✅ | ❌ | ❌ | Web since 2026-11-27; lifetime KM and the handled-events count now include frozen events in all apps |
| My vehicles: view, star default | responder | ✅ | ✅ | ✅ | Only an admin adds, edits or removes a vehicle; the database refuses anyone else. Android hides these controls from non-admins since 0.4.1; iPhone not checked |
| Availability with return date | responder | ✅ | ✅ | ✅ | Web: not checked in detail |
| Volunteer status from the volunteer system (locked) | all | ✅ | 🔶 | 🔶 | Web: the status follows the volunteer system and the control is locked for linked people. Phones get the synced value; the lock comes in the next phone release |
| Availability from the volunteer system with one-occasion override | responder | ✅ | 🔶 | 🔶 | Web: the source line shows where the availability comes from and a change is an override for one occasion. Phones get the synced value; the source line comes in the next phone release |
| Telegram bot link | volunteer | ✅ | ❌ | ❌ | Web since 2026-09-04 |
| Contacts list with search | all | ✅ | ✅ | ✅ | |
| Call a contact | all | ✅ | ✅ | ✅ | |
| WhatsApp a contact | all | ✅ | ✅ | ✅ | |
| Save a contact to the phone (vCard) | all | ✅ | ❌ | ❌ | Web since 2026-11-25 |

## Leaders and live operations

| Feature | Who | Web | Android | iPhone | Notes |
|---|---|---|---|---|---|
| Cockpit (live board of events) | shift lead | ✅ | ✅ | ❌ | Android: list with map links, hidden from tab bar |
| Cockpit contacts panel and intro | shift lead | ✅ | ❌ | ❌ | Android CockpitScreen has no contacts panel or intro |
| Live location sharing (SMS or app link) | responder | ✅ | ✅ | ❌ | iPhone compiled out since build 17 |
| Live en-route pins for leads | lead | ✅ | ✅ | ✅ | |
| Telegram live trip tracking | responder | ✅ | — | — | Web-only by nature |

## Maps and location

| Feature | Who | Web | Android | iPhone | Notes |
|---|---|---|---|---|---|
| Map of events and units with clusters | all | ✅ | ✅ | ✅ | |
| Map labels colored by volunteer status, with icons | all | ✅ | ❌ | ❌ | Web since 2026-12-24; phone apps not checked for their own colors |
| Police station layer | all | ✅ | ✅ | ✅ | |
| Kilometre posts layer | all | ✅ | ✅ | ✅ | Android: milePosts layer in MapScreen.kt |
| Address search with nearby responders | all | ✅ | ✅ | ✅ | Android: NearbyPanel in MapScreen.kt |
| Nearby responders by road distance | all | ✅ | 🔶 | ❌ | Web since 2026-12-27; needs the `driving-distance` function |
| Fullscreen map in a phone browser | all | ✅ | — | — | Web since 2026-12-24; the map page only, not the cockpit map |

## Reports and fuel

| Feature | Who | Web | Android | iPhone | Notes |
|---|---|---|---|---|---|
| Reports catalogue | lead, admin | ✅ | ✅ | ✅ | |
| Open documentation | lead, admin | ✅ | ✅ | ✅ | |
| Events by responder | lead, admin | ✅ | ✅ | ✅ | |
| KM exceptions | lead, admin | ✅ | ✅ | ✅ | |
| KM discrepancy | lead, admin | ✅ | ✅ | ✅ | |
| Duplicate events | lead, admin | ✅ | ✅ | ✅ | |
| Case count on the cards of open documentation, KM gaps, KM exceptions and duplicates | lead, admin | ✅ | ❌ | ❌ | Web 2026-12-25, KM gaps (admin) and the count box since 2026-12-28. Counts the last 90 days, the period these reports open on |
| Event preview on hover in KM exceptions and duplicates | admin | ✅ | — | — | Desktop only, web since 2026-11-27 |
| Fuel summary table | lead, admin | ✅ | ✅ | ✅ | |
| Fuel quarter and allocation | admin | ✅ | ✅ | ❌ | iPhone has data code, no screen |
| Activity summary report | admin | ✅ | ❌ | ❌ | Web 2026-11-24 |
| Inactive volunteers report | admin | ✅ | ❌ | ❌ | Web 2026-11-24 |
| Reports in chat: a manager asks in words and Claude builds the report | admin | ✅ | ❌ | ❌ | Web 2026-12-28. Works on a phone's browser too. The fixed reports stay beside it. Saving, sharing with other managers, a link to a report and PDF were added the same day, and a map and a photo gallery inside a report on 2026-12-29. Since 2026-12-30 the report has one bar with menus for its name, versions and files |
| Smart search: results while typing, sentences as filters, people and events | all | ✅ | — | — | Web-only. Old-site archive for admins, on request; CSV for lead, admin. Since 2026-12-25 one sentence can combine conditions |
| Call or WhatsApp a person from the search results | all | ✅ | ? | ? | Web since 2027-01-01. Finds every active contact by name or או״ק, for every role. Phones not checked |
| Legacy archive, partner API, Telegram partner bot, iOS device approval | admin | ✅ | — | — | Web-only by nature |

## Admin

| Feature | Who | Web | Android | iPhone | Notes |
|---|---|---|---|---|---|
| Users list, roles, archive | admin | ✅ | ✅ | ✅ | |
| Invite a user | admin | ✅ | ✅ | ✅ | |
| Resend invite | admin | ✅ | ✅ | ✅ | |
| Create user, hard delete, change login email, reset password | super admin | ✅ | — | — | Web-only |
| Closed lists settings (הגדרות) | admin | ✅ | ✅ | ❌ | |
| Broadcast (תפוצה) to volunteers | admin | ✅ | ✅ | ❌ | |
| Give the מנהל משמרות role (an אחמ״ש with the shift powers of a super admin) | admin | ✅ | ❌ | ❌ | Web and database 2026-12-11, web only. Android reads roles as plain text and ignores a name it does not know, so a מנהל משמרות shows there as an אחמ״ש and keeps every אחמ״ש power. Android's users screen builds its role boxes from its own list: saving that user there removes `shift_manager`. An Android release has to come before the web users screen goes live. iPhone not checked (paused). |
| Set a vehicle to count ק״מ or miles; reports and shifts typed in miles are saved in km (×1.61) | admin sets, all | ✅ | ❌ | ❌ | Web and database 2026-12-27. The database converts, so a phone that sends the raw readings saves correct km. Until a phone release, its labels, live totals and Android's gap report still call miles km. |
| Remove a volunteer's vehicle | admin | ✅ | ✅ | ✅ | Android: "הסרת רכב" button in AdminUsersScreen.kt |
| Bulk invite script, SMS provider, locations queue, junction aliases | admin | ✅ | — | — | Web-only |
| Personal file (תיקים אישיים) | people on the access list | ✅ | ❌ | ❌ | Web. Each note has eight checkboxes, then free text. Phones have no page and read none of the tables. |
| Mandatory document signing (admin publishes a PDF or a typed message to sign; members sign by drawing or by typing their name; dashboard of who signed and who is overdue; mandatory items block the app on login until signed) | admin publishes, all sign | ✅ | ✅ | ❌ | Web and database 2026-12-30. New tables, private storage and reporting queries, all additive. Android since 0.4.2: members sign and managers see who signed; publishing stays on the web. In the app a mandatory item can be put off once, for two hours. iPhone has no signing screen. |

## Notifications

| Feature | Who | Web | Android | iPhone | Notes |
|---|---|---|---|---|---|
| Push permission and device registration | all | — | ❌ | ✅ | Android has no push code |
| Receive broadcast push | all | — | ❌ | ✅ | Web sends it |

## Change log

- 2027-01-02: Android 0.4.4 (94): in the volunteer report, where each treated vehicle was left is written right under it, the manufacturer shows while the plate number is typed, and the report can be saved from the photos tab. A sent report says it was saved and sent, and can be edited from the event page for 12 hours. Older versions must update to it.
- 2027-01-01: Android 0.4.3 (92): the download bar of an app update moves with what has really arrived, instead of staying at 0%. It shows when updating from 0.4.3. Optional: 0.4.2 keeps working, older versions must update.
- 2027-01-01: Android 0.4.2 (91): members read and sign documents in the app, mandatory ones hold the app until signed (each can be put off once, for two hours), and managers see who signed. Leads fill in מיקום הנת״צ. The shift bar leaves as soon as everything is logged. The reports list only what still waits for a manager, as on the web. Requests sent on return to the app wait for the sign-in. Older versions must update to it.
- 2027-01-01: web: the search finds every active contact by name or או״ק, for every role, and each person in the results has call and WhatsApp buttons. The call, WhatsApp and save buttons of אנשי קשר work again: a press only opened their tooltip. Android and iPhone not checked.
- 2027-01-01: web and edge function: on the feedback board, a right click on a card (or its menu) marks it טופל, moves it or assigns it. Before an SMS goes out, the manager reads its text, can edit it, and approves it. Claude writes in a few words what was asked, from the text or the voice recording; when it cannot, the regular wording is shown. Cards slide to their new place, the internal note saves by itself, and the board refreshes quietly on return to the tab. Android and iPhone have no such screen.
- 2027-01-01: web: typing in מיקום הנת״צ turns נת״צ on by itself, on the regular event form and in the cockpit. Clearing the text does not turn it off. Android is done in its own project.
- 2027-01-01: web and database: the on-shift bar no longer shows for 48 hours after every shift. Once the shift has ended, it leaves as soon as everything is logged (the shift is נסגרה, or, in a private car, all its events are done, because a manager enters the kilometres there). A shift with no events and no kilometres keeps its bar. Android's bar reads the same database function, `my_current_shift`, so the installed version follows the rule when the app opens or returns to the foreground. iPhone not checked.
- 2027-01-01: web: changing the hours of a shift no longer replaces the whole page with an error message. It broke on 2026-12-24.
- 2027-01-01: Android 0.4.1 (89): in the profile, only a מנהל sees the controls that add, edit, remove or restore a vehicle, as on the web. Everyone else sees their vehicles and picks the רכב ראשי. Older versions must update to it.
- 2026-12-31: web: people on an Android phone see the app download on the sign-in screen again, and also in their profile. Android 0.4.0 (88) is the version on yahpz.com/android, and older versions must update to it.
- 2026-12-30: web and edge function: tables inside the managers' chat reports look like the table in the list that opens from a number or a map: the same rows, spacing and heading strip, every column aligned at its start, and a light mark on the row under the mouse. A manager can still ask for another look. Reports whose table was styled on request keep that style. Android and iPhone have no such screen.
- 2026-12-30: web and edge function: the managers' chat reports got a bar like that of an artifact in Claude: a menu on the report's name (rename, copy link, make a copy), a menu of all its versions with what was asked for each, and one download menu for PDF and CSV. Folding and opening the chat is animated, and while a report changes a light passes over it with the current step. When events asked for on a map have no point, the page and the chat say how many are shown and how many are missing, or that there is no map to show. Android and iPhone have no such screen.
- 2026-12-30: web and database: admins can publish items that volunteers must read and sign — a PDF (signed by drawing) or a typed message (signed by typing your name after reading to the end). Mandatory items block the app on login until signed, and an admin dashboard shows who has signed and who is overdue. New tables, private storage and three reporting queries, all additive; merging applies the database change automatically through the deploy workflow. Signatures are kept after account deletion as proof of signing. Android and iPhone have no such screens and do not read these tables.
- 2026-12-29: web and edge function: a report built in the chat can hold a map of its events and a gallery of its photos. The map can be zoomed and dragged, a click lists the events behind a mark, and a line under it says how many events have no point and are missing from it. The gallery opens photos twelve at a time, and a click enlarges one. Both keep to the report's dates and filters and are part of the PDF. Android and iPhone have no such screen.
- 2026-12-28: web: a report made in chat can be saved, renamed, deleted, shared with chosen managers or with all of them, and opened again by a link, always with the numbers of now. Someone it is shared with can look and make a copy; only its creator changes the original. A flexible report can be saved as a PDF through the browser's print window. The database tables were already there. Android and iPhone have no such screen.
- 2026-12-28: web, database and edge function: on the reports page a manager writes what they want to see, and Claude builds a report beside the chat: numbers, charts and tables over events, shifts, photos and people. Any change is asked for in words, the last change can be undone, a click on a number lists what it counts, and every table can be saved as CSV. The system computes the numbers, not Claude. The other roles keep the fixed reports only. Android and iPhone have no such screen.
- 2026-12-28: web: the card of the km gap report (admin only) also shows how many cases wait, and all counts moved to a box in the corner of the card, filled only when something waits. The km gap report now also reads past the first 1,000 events. Android and iPhone have no such count.
- 2026-12-27: web and edge function: the map's `מתנדבים קרובים` list shows and sorts by ק״מ by road instead of a straight line. The new `driving-distance` function asks OSRM's public server and sends it coordinates only. While waiting, a small loader says `מחשב מרחקי נסיעה…` and each distance is marked אווירי; the same mark stays when the server does not answer within 6 seconds. The list still covers 30 ק״מ in a straight line. Android: built, waits for a release. iPhone still shows a straight line.
- 2026-12-27: web and database: a מנהל can mark a vehicle as counted in miles on the user form (every vehicle starts as ק״מ). The volunteer types what the odometer shows and sees the ק״מ; the event page, the shift page, the PDF and the km gap report show ק״מ only. A finished report keeps the unit it was typed in. Android and iPhone: no screen yet, saved km are right.
- 2026-12-27: web: on the shift page, a manager's actions (edit, new event on a finished shift, reopen, end the reopening, delete) sit in one ⋮ menu beside the stamp. The crew keeps its buttons. Android and iPhone unchanged.
- 2026-12-27: web and database: a מנהל and a מנהל־על can always work on a shift. They add photos to any event of a shift without being on its crew, and add an event or mark one cancelled after the 30 days. `פתיחת המשמרת לתיעוד` now also shows to a מנהל, and also on a shift whose 30 days passed before its events were filled. Android and iPhone not changed, no phone release needed.
- 2026-12-26: web: מיקום הנת״צ also shows in the cockpit form. Picking a junction in מיקום no longer replaces a כביש the person chose; it fills the road only when it is empty, עירוני, or was filled in by an earlier junction. Android and iPhone not checked for the road rule.
- 2026-12-26: web: in an Android browser, the event's photo area has `צילום תמונה`, which opens the phone's camera, next to `בחירה מהגלריה`, which opens the gallery as before. Android's own picker stopped offering the camera. iPhone and computers keep the one button. The Android and iPhone apps not changed.
- 2026-12-25: web: a search sentence can combine conditions: my part in the event, who led or volunteered, shift or regular events, kind and number of treated vehicles, ק״מ (leads and admins), what is missing in the report, weekday and hours. Search covers the new site by default; admins add the old site with `הרחבת החיפוש לאתר הישן`.
- 2026-12-25: web: the cockpit shows the event's העשרות under the form, to read and to add, and picks up an העשרה added on a phone within about 20 seconds. The paperclip in the events list now also marks an event whose only photo is in an העשרה. A new empty event with an העשרה is no longer dropped when the person leaves it. Android and iPhone not changed.
- 2026-12-25: web: a new צהריים shift starts with the hours 15:00 to 21:00 instead of 15:00 to 23:00. The hours can still be changed, and saved shifts keep theirs. Android and iPhone do not set shift hours.
- 2026-12-25: web: on phones and tablets, `סיום דיווח` and `שמירת טיוטה` sit side by side at the bottom of the two report screens (a regular event and an event from a shift), so more of the report shows. `פתיחה מחדש`, when it appears, keeps its own row below. Computers do not change. Android and iPhone not changed, not checked for the same layout.
- 2026-12-25: web: the reports page shows how many cases wait in open documentation, KM exceptions and duplicate events, for the last 90 days; the open documentation report now opens on 90 days instead of the current month; a pair or trio of duplicates is one case. The three reports now also read past the first 1,000 events, so older cases in a long period are no longer missed. Android and iPhone have no such count, not checked for the 1,000 limit.
- 2026-12-24: web: on phones and tablets the map page has a `מפה במסך מלא` button that opens the map over the whole screen. It closes with `יציאה ממסך מלא` or the phone's back button. On Android the browser's own bars hide too; an iPhone keeps them, because its browser does not let a page hide them. Computers and the cockpit map keep Google's fullscreen button. The Android and iPhone apps are not changed.
- 2026-12-24: web: on the map and the cockpit map, the whole volunteer label carries the status in color, with an icon: active, private-car training and phone training each differ, unavailable is dashed gray, and the legend matches. A volunteer on the way has a solid green label that no other volunteer label covers. Android and iPhone not changed.
- 2026-12-24: web: resetting a password no longer shows `שמירת הסיסמה נכשלה` when that password is already saved (second tab, or a retry after a lost reply); it says `זו כבר הסיסמה שלכם` and offers to go on or choose another, and a reset link works after the 30 days of `זכור אותי` ran out. Android and iPhone not checked for the same problem.
- 2026-12-24: web and database: on a ניידת shift the kilometres are optional. The shift becomes נסגרה once every event in it is documented, with or without מד אוץ, and the shift form says `לא חובה בניידת`. A closed ניידת shift without a reading offers `הוספת ק״מ` on its card for the 30 days the crew can edit. A ניידת shift with no events still needs both readings, and רכב פרטי shifts do not change. While the hours of a shift are still running, the web does not show נסגרה without both readings. The stored status that Android and iPhone read follows the rule without a release, except that wait; not checked in the phone repos: whether a phone computes the stamp itself.
- 2026-12-24: web: the missing ק״מ alert has a button, `הצגת האירועים`, that shows exactly the events it counts, from all dates; the button in the sign-in popup opens the same list. Nothing changes in the database. Android and iPhone were not checked for such a list.
- 2026-12-24: web: while a super admin views as another user, the bar back to their own account also shows in new tabs, after reopening the app and on the download, support and delete-data pages, and it stays when the return fails. Android and iPhone not changed, not checked for the same problem.
- 2026-12-24: web: plate types for treated vehicles.
- 2026-12-24: web: a מנהל can download any event as a formal Hebrew PDF with `ייצוא דוח` on the event page and on תיעוד אירוע ממשמרת. It holds the saved details, the volunteers, the treated vehicles and the treatment, then the photos on their own pages. Videos and the event status are left out. Android and iPhone have no such button.
- 2026-12-20: web and database: a super admin can reopen a finished shift (stamp נסגרה) for logging with `פתיחת המשמרת לתיעוד`, inside the 30 days or after. The crew then edits as in the first 30 days until the window ends, a done event on a shift without hours can be reopened during it, and the shift shows `המשמרת נפתחה לתיעוד עד …`. New columns on `shifts` and two functions, `reopen_shift_for_crew` and `close_shift_reopen`; the window functions the phones also call (`shift_open_for_crew`, `can_edit_shift_as_assigned`, `crew_may_write_event`, `save_shift_born_event_fill`) follow the window. Android and iPhone have no button and show no notice.
- 2026-12-15: web and database: volunteer status and availability now come from the volunteer system every 5 minutes. A linked person's status is locked on the users page and the profile, and the availability shows its source with a one-occasion override. Android and iPhone get the synced values through the shared database, but have no lock and no source line until the next phone release.
- 2026-12-14: web and database: a lead can add themselves as a responder on an event they lead. A prompt asks who leads instead: a main lead alone must pick a new main, a main with secondaries gets the earliest-added secondary pre-selected, a secondary just leaves and the main stays. New RPC `lead_self_assign_as_responder`; triggers now refuse one person as both lead and responder on a regular event, shift-born events are exempt, and on them the form keeps self-assignment blocked with a short message. Android and iPhone have no such prompt; a save that adds the lead as responder fails with their generic save error.
- 2026-12-11: web: a personal-file note opens with eight checkboxes (הופעה, נהיגה, בטיחות, מקצועיות, תנועה נשלטת, איחורים למשמרות, העדרות מהדרכות, אחרים) and then free text. The ticked boxes and the text are saved with the note. Android and iPhone have no such page and read none of its tables.
- 2026-12-11: web: the shift screens now show the מנהל משמרות powers (and the same for every מנהל and the super admin): `סוג אירוע` is a select on תיעוד אירוע ממשמרת, private-car מד אוץ is editable, an empty event opened during another אחמ״ש's shift can be deleted with the bin on the shift screen and a filled one with מחיקה on תיעוד אירוע ממשמרת (only a מנהל משמרות or a מנהל־על sees that button). The private-car hint reads `ברכב פרטי רק מנהל או מנהל משמרות מעדכנים את מד האוץ.`. Android and iPhone show a מנהל משמרות as an אחמ״ש, with no new power on the phone.
- 2026-12-11: web and database: new role מנהל משמרות (`shift_manager`), stored next to `shift_lead` and `responder`. A מנהל can give it on משתמש חדש and עריכת משתמש, the users list and the profile show it, and the super admin can view the app as it with צפייה בתפקיד אחר. The database lets it change a shift event's סוג אירוע, enter private-car kilometres, delete an event opened during another אחמ״ש's shift, and change the אחמ״ש of an old shift; every מנהל has the same four powers. The private-car refusal text is now `ברכב פרטי רק מנהל או מנהל משמרות מעדכנים את מד האוץ.`. Android and iPhone cannot give the role and do not know it (see the Admin table).
- 2026-12-10: web and database: on a shift, anyone who can see the shift (its crew, shift leads and admins) can mark an event created during it as cancelled with סימון כבוטל next to its title (live shift and shift page). It also counts as logged (status done, crew participations done), so it leaves the crew inbox and shows בוטל. Blocked when vehicles were treated: the button is greyed, with the reason on hover or, on a phone, in a toast. Only a shift lead or admin can undo it, through the event form. New RPC `cancel_shift_event`; saving treated vehicles on, or reopening, a cancelled shift event is now refused (Android shows its generic save error then). Android and iPhone have no shift-event cancel button and read the result as before.
- 2026-12-10: web and database: אירוע חדש inside a shift shows from 30 minutes before the start until 30 days after the end (it was start until 48 hours after), for crew, shift leads and admins alike, and the server refuses outside that window, managers included. Crew can also edit their shift and its events from 30 minutes before the start. Android and iPhone have no live shift screen and do not call the changed functions; they create shifts without hours, so those shifts never offer it.
- 2026-12-09: web: the sign-in screen no longer shows the Android app download box on Android phones; the /android download page stays. On a narrow event form, סוג אירוע and מספר אירוע stack when the אירוע יחידתי toggle is shown, so it no longer spills out. The Android and iPhone apps are not affected.
- 2026-12-09: web and database: on private-car shifts only admin and super admin set kilometres; a database trigger refuses everyone else, shift leads included, and kilometres already saved stay. Android's kilometre sheet still shows for others and fails with its generic save-failed text until a release hides it. iPhone writes no shift kilometres.
- 2026-12-09: web and database: a volunteer edits their shift, its kilometres and its events until 30 days after the shift ends (end of the shift date for a shift without hours), then sees the 30-day message. Android and iPhone do not show the 30-day message; the server refuses their save after the limit and they show their usual no-permission text.
- 2026-12-07: web: personal file (תיק אישי) notes for people on a hand-kept access list, opened from the users page menus (admins) or the side-menu list תיקים אישיים (anyone on the list). Android and iPhone have no such page and read none of its tables.
- 2026-12-06: web: the km gap report (admin only) no longer lists gaps under 10 km between the shift lead's km and the volunteer's odometer km; the database approves the higher number automatically. Phones have no such report; the database rule also applies to their saves, and nothing they read was renamed or removed.
- 2026-12-03: web: on the km gap report (admin only), the action buttons no longer ask for a confirmation. A click runs the action, the row leaves the list, and an undo button stays for 5 seconds; after that the action stands. Other reports still confirm. Phones have no such report and no change to saved data.
- 2026-12-03: web: on the km gap report (admin only), the button `השארת ק״מ אחמ״ש` keeps the shift lead's km and hides that event from the report. Phones have no such report. New table `km_gap_hidden_events`, which the phones do not read.
- 2026-12-02: web: ניידת במקום, optional short text on an event opened during a live shift. Android and iPhone do not show it. The column is on `events`, which the phones read.
- 2026-12-02: web: a person on a shift can delete an empty event of that shift, including a shift lead who is on the crew but is not the shift's lead. A filled event stays. Android and iPhone have no live shift screen.
- 2026-12-02: web: optional מיקום הנת״צ beside נת״צ on the regular event form, and on the event page when a value is saved. Phones do not have it. The database column is already live.
- 2026-12-02: web: a documented event shows `סה״כ ק״מ` on the event page, including to a plain responder. Android and iPhone do not.
- 2026-11-30: web: a cancelled event that still needs a report shows בוטל, ממתין לתיעוד. Lists still show הושלם and תועד חלקית. Android source has the same label and is not published. iPhone unchanged.
- 2026-11-29: web: a volunteer can edit their own finished report for 12 hours after the first time they finished it. The Android source has the same window and is not published. iPhone unchanged.
- 2026-11-27: web: a shift lead can delete a shift they created while nothing is logged on it.
- 2026-11-27: web: the crew can choose the event אחמ״ש while logging a shift event.
- 2026-11-27: web: העשרות (comments) on the event page, with a gold mark anyone who sees the event can set.
- 2026-11-27: web: my KM by month and quarter on the profile, shown to every user; lifetime KM and the handled-events count include frozen events.
- 2026-11-27: web: event preview on hover in the KM exceptions and duplicate events reports.
- 2026-11-25: web: save a contact to the phone from the contacts page.
- 2026-12-20: web: photos up to 50 MB when logging an event (was 30 MB, 20 MB before), RAW/DNG refused with a clear message; Android and iPhone limits not checked.
- 2026-12-24: web: one search for every role, from the side menu, ⌘K or the phone's top bar. Results while typing, and sentences become filters that can be changed. Each role finds only what it may see. Android and iPhone keep their own searches.
- 2026-11-25: first full sweep of all three apps.
- 2026-11-24: web: trip next to end odometer, activity summary and inactive volunteers reports.
- 2026-11-22: web: shift hours and live shift screen.
- 2026-11-19: iPhone: build 19 to App Review (optional update prompt, remote config, new icon).
- 2026-11-16: Android 0.3.64 released; 0.3.65 (calmer leaders' tab) on a branch.
- 2026-11-14: web and Android 0.3.63: single save and delete buttons on event form.
- 2026-11-05: web: event filters and saved views.
- 2026-11-03: web, Android 0.3.50 to 0.3.53, iPhone build 18: photo linked to vehicle, hide lifetime KM from responders; iPhone and web: delete my account.
- 2026-11-03: web and Android: shift-born events with a shared crew report.
- 2026-10-29: iPhone build 17 to App Store: map, autosave, edit lock, held manual events.
- 2026-09-10: web and iPhone: KM freeze at 80.
- 2026-09-05: iPhone: Android parity build (shifts, reports, admin, contacts, feedback).
- 2026-09-04: web: Telegram bot link in profile; Android 0.3.25 in-app install.
- 2026-08-18: Android: first full app (events, reports, admin).
- 2026-08-17: iPhone: first native app. Web: live location tracking.
- 2026-08-09: web: first release.

## How to keep it current

- When a web change people can see is shipped, add or update its row (web ✅ once merged; phones ❌ unless they already have it) and add a change-log line.
- When a phone release goes out, or someone asks what is missing where, read that repo's history since the "Last checked" commit, update the rows and the change log, and move "Last checked" (commits and released versions).
- Features that only make sense on web (admin tools, partner API, emailed links, store-review items) get — on the phones.
- Something on a branch but not released is 🔶. For iPhone, "has it" means in the latest build sent to review.
- If you cannot confirm a row by searching that app's code, mark it ? with a short note.
- Keep this file in one place: the web repo (`docs/platform-parity.md`).
