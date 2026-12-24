# Screen — Search (חיפוש)

One search for every role: results while typing, Hebrew sentences turned into filters a person can change, and the records. Not a chat. Rows are scoped by RLS; `searchRole.ts` decides which filters and groups a role gets. The old-site archive is for admins only, and other roles see no trace of it.

## Theme context

- Desktop: **Command chrome** (sidebar) + **Field** content, `page--wide`.
- Mobile: **Field**.

## Entry

- Desktop: a `חיפוש` button under the brand at the top of the sidebar (44 px, `1px --stroke-strong`, `--radius-sm`, the shortcut in mono at inline-end). It opens the **search window** over the current screen.
- Phone: a magnifier in the top app bar, before the avatar. It opens `/search`. The bottom tabs and `עוד` do not list search.
- `⌘K` / `Ctrl+K` opens the search window on desktop. On `/search` it focuses and selects the field.
- Route `/search?q=…`. The query is written to the URL only on submit, so back / forward / reload re-run that query.

## Search window (desktop)

Modal `<dialog>`, 680 px wide, near the top of the viewport, `--surface-overlay`, `--shadow-overlay`. Top row 56 px: magnifier, field, close. Below it the panel:

- Empty field: `חיפושים אחרונים` (up to 5, kept on the device, with `נקה`) and `קיצורים`.
- While typing (150 ms pause): `אנשים`, `אירועים` (each with today's stamp), `ארכיון האתר הישן` (admins), then `עמודים ופעולות`. Up to 5 rows a group. Each result says `נמצא לפי`.
- Three words or more also offer `פענוח המשפט למסננים`: the filters show as chips over the matching rows, with `הצגת כל התוצאות`.
- Arrows move, Enter opens the highlighted row or, with none, the results page. Esc or a click on the backdrop closes.

## Results page (desktop)

```
חיפוש                                                     (--type-title)

[🔍  אירוע, אדם, לוחית או משפט                                     ]

הבנתי:  [כביש 531 ✕] [25.10.2026–31.10.2026 ✕] [סוזוקי ✕] [+ הוספת מסנן]

אירועים · נמצאו 3 ───────────────────────────── [ייצוא ל־CSV]
ארכיון האתר הישן · נמצאו 7 ──────────────────── [ייצוא ל־CSV]
אנשים · נמצאו 1 ───────────────────────────────────────────
```

- **Field:** the same search field as the window, 44 px, magnifier at **inline-start**. Its panel floats over the results on desktop and pushes them down on a phone. Enter submits; there is no submit button.
- **Chips are editable:** the label opens its editor, `✕` removes it, `הוספת מסנן` adds one. A name that fits several people is an amber chip until one is picked. A filter this role cannot use is a dashed, inert chip with the reason under the row.
- **CSV:** admins and shift leads. A responder has no export.
- **`הבנתי:` chip row:** `--type-label` label + neutral chips (`1px --stroke-strong`, `--radius-sm`, 36 px tall, 44 px on phones, `--type-caption`, `--text-secondary`). **Never stamps.** Changing a chip re-runs the database search with the new filter, with no second AI call.
- **Lane notes:** direct lane `חיפוש ישיר לפי מספר` (`--type-caption`, `--text-muted`); AI unavailable: info banner `לא הצלחנו לפענח את המשפט, חיפשנו לפי המילים.` with `נסו שוב` and `הוספת מסנן`, and the word results under it.
- **Section rule:** `--type-section` heading `{name} · נמצאו N`, then a hairline filling the row, then (events and archive only) secondary `ייצוא ל־CSV` at inline-end. On mobile the button sits under the heading. Loading: `מייצא…`.
- **Sections and order:** `sectionOrder` — the targeted entity first; for `both`: events, archive, people; a date range that ends before the first new-system event puts the archive first. A section with zero rows is hidden (the page shows the empty state when all are empty).
- **Events:** a responder gets event cards on every width, without events that are not released to them yet. Admins and shift leads on desktop get `EventsTable` with its 7 columns unchanged, plus a full-width meta row under each data row (`colSpan` 7, same anatomy as the completion-queue meta row: dotted hairline above, `--space-2` block padding, no alert rail). The line is `--type-caption`: label `נמצא לפי:` in `--text-secondary`, then the reason in `--text-primary` as plain text (the reason is one string; no separate mono parts). A `הושלם` row's meta row shares its `--status-done-tint`. Hovering either row highlights both; clicking either opens the event. No extra column and no horizontal scroll. Without `foundBy`, `EventsTable` renders exactly as before. Row → event detail.
- **Archive:** standard table recipe with 6 columns that share the width equally (`table-layout: fixed`, so it always fits the content column at a 1280 px viewport), long cells ellipsize with a `HoverTip`. `נמצא לפי` is not a column: it is the same full-width meta row as the events table (`colSpan` 6, dotted hairline above, `--space-2` block padding, `--type-caption`, label in `--text-secondary`, reason in `--text-primary`). Hovering either row highlights both; clicking either opens the report; only the data row takes focus. Date and event number mono; a missing event number shows `—`. No stamps — the archive has no status. Rows are focusable (`Enter` / `Space`). Row → the legacy report (below).
- **People:** the `משתמשים` row style — presence disc at inline-start of the name, או״ק (mono), one highest-role neutral chip, volunteer status, `פעיל לאחרונה` as `DD.MM.YYYY, HH:mm` (mono) or `—`. Rows focusable. For admins a row opens that user's edit dialog on `משתמשים`. Other roles see name, או״ק and status only (plus `משמרת אחרונה` when searching by missing shifts), and a row opens `אנשי קשר` on that name.
- **Cap hit:** a section with exactly 200 rows gets `מוצגות 200 התוצאות הראשונות. צמצמו את החיפוש או ייצאו ל־CSV.` above its table (`--type-caption` / `--text-muted`).
- **Export intent:** when the filter's intent is `export`, the events `ייצוא ל־CSV` (or the archive one when there are no events) becomes the page's single primary. Nothing downloads until it is clicked.

## Archive report

Clicking an archive row replaces the results with the existing `LegacyEventReport` for that `event_fk` (`legacy_report_search('id', fk)`), under the same field: ghost `תוצאות החיפוש` (ChevronRight) at inline-start, secondary `הדפסה / PDF` at inline-end. Printing outputs the report alone (`.legacy-print-root`). While loading: a card of ledger-row skeletons. Failure: toast `טעינת הדוח נכשלה. בדקו את החיבור ונסו שוב.`

## Mobile

Same order, stacked. Chips wrap. Events render as standard event cards with a `--type-caption` line `נמצא לפי: …` under row 3. Archive rows render as cards: road · location (`--type-section`), cars · damage (`--type-body`, `--text-secondary`), date · `אירוע N` · people (`--type-caption`, numbers mono), then `נמצא לפי: …`. People render as user cards (presence disc, avatar 40, name, או״ק; role + status chips; `פעיל לאחרונה …` caption). Whole card is one tap target; pressed = `--surface-sunken`. No tables.

## States

| State | Rendering |
|---|---|
| Before first search | Empty state, icon `Search`, `חפשו אירוע, אדם או עמוד`, caption `אפשר לכתוב כמו שמספרים: ״תאונות בכביש 6 בשבוע שעבר״, מספר אירוע או לוחית.` |
| Searching | Chip-row skeleton (until the interpretation is known) plus 6 row skeletons (desktop) or 5 card skeletons (mobile). |
| No results | `לא נמצאו תוצאות לכל המסננים יחד`, caption `אפשר להסיר מסנן אחד מלמעלה ולנסות שוב, או לבדוק את האיות.` |
| Cap hit | Caption above that table: `מוצגות 200 התוצאות הראשונות. צמצמו את החיפוש או ייצאו ל־CSV.` |
| Too long (> 300 characters) | Alert banner `החיפוש ארוך מדי. נסו לקצר ל־300 תווים לכל היותר.` No results area. |
| Unsupported question | Info banner `החיפוש מוצא רשומות ולא מחשב סכומים.`, `מעבר לדוחות` for roles with reports, ghost `הצגת האירועים המתאימים`. |
| AI unavailable or timed out | The word-search banner above, with word results. |
| Error | Load-error pattern: `החיפוש נכשל. בדקו את החיבור ונסו שוב.` + secondary `רענון`. |
| Export done | Toast `הקובץ יוצא`. Failure: toast `הייצוא נכשל. בדקו את החיבור ונסו שוב.` |

## CSV

`חיפוש-אירועים-YYYY-MM-DD.csv` (events-table columns + `נמצא לפי`, `לוחיות`, `יצרן ודגם`, `כוננים`, `ק״מ`, `פירוט הטיפול`) and `חיפוש-ארכיון-YYYY-MM-DD.csv` (archive-table columns + `פעולות שבוצעו`). Up to 5,000 rows, BOM, Hebrew-safe (`toCsv` / `downloadCsv`). ID numbers never appear.
