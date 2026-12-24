# Screen — Event Detail (פרטי אירוע)

The record itself. This screen is where the document metaphor is strongest: an event block (the letterhead + event fields) followed by one responder card per assigned responder.

## Theme context

- Mobile: **Field**.
- Desktop shift-lead/admin: **Command chrome** (app bar + sidebar) + **Field** content.
- Desktop responder: **Field**, max-width 720 centered.

## Layout

### Header (the letterhead)

- Back navigation: ghost icon-button (chevron, mirrored) + `אירועים`.
- Title row: `אירוע 12345` (`--type-title`; the number in Frank Ruhl Libre is acceptable here — it's part of the letterhead) with the **header stamp** (large, rotated −8°, per `06-components.md`) at inline-end showing the viewer-relative status.
- Sub-line (`--type-caption`, `--text-muted`): `09.08.2026 · כביש 6 · מחלף שורק`.
- Actions (per role): shift-lead/admin get secondary `עריכת אירוע`. Admin only: secondary `ייצוא דוח` (`FileDown`; `מפיק דוח…` while it is made), which downloads the event as an A4 PDF headed by the אבן דרך logo and the unit's own logo (`public/unit-logo.png`); also under the title of `תיעוד אירוע ממשמרת`. Toasts: `הדוח הורד`, `הדוח הורד ללא השינויים שלא נשמרו`, `חלק מהטקסט כתוב בשפה שהדוח לא תומך בה, והאותיות הוחלפו בסימני שאלה.`, `הפקת הדוח נכשלה. בדקו את החיבור, רעננו את הדף ונסו שוב.` Destructive-ghost `מחיקה` inside an overflow menu (kebab, `aria-label="פעולות נוספות"`) for admin / Super Admin (any event) and for an אחמ״ש on an event they created (`shift_lead_id`).
- **Map hero (coords only):** when `location_lat`/`location_lng` exist, a full-bleed Static Map hero under the app bar (edge-to-edge of `main`), natural map colors at reduced opacity + darkening scrim (no hue filters); letterhead overlays the band; display-only. Spec: `docs/superpowers/specs/2026-08-11-yahpaz-event-detail-map-hero-design.md`.

### Event block (פרטי האירוע)

Card with form-section heading `פרטי האירוע` sitting on its rule. Content = **ledger rows** (dl/dt/dd):

`אחמ״ש` (or `אחמ״ש ראשי` when secondaries exist) · one `אחמ״ש משני` ledger row per secondary · `תאריך` · `מספר אירוע` (mono) · `שלוחה` · `או״ק ניידת` (mono) · `סוג אירוע` · `כביש` · `מיקום` · `נת״צ` (`כן`/`לא`) · `מיקום הנת״צ` (only when a value is saved) · `סה״כ ק״מ` · `הערות` (notes render full-width below the ledger as a paragraph, `--type-body`, with label above).

**`סה״כ ק״מ`:** the sum of every assigned responder's stored lead `total_km` (0 counts; a null is left out; מד אוץ never counts). Format `142 ק״מ`, the number in mono. A plain כונן sees the row only once their own participation is in תועדו (fill done and their `total_km` is stored). אחמ״ש and מנהל see it whenever any kilometers are stored. The row is absent when nothing is stored, and on a shift-born event. It is not the per-responder `ק״מ (אחמ״ש)` row, and it is not the odometer trip `(124 ק״מ סה״כ)`.

**מדיה** sits on this event block after notes (crew-wide, including shift-born): two contact-sheet bands `לפני הטיפול` / `במהלך/לאחר הטיפול`, 3-up square thumbs; a video thumb shows its first frame with a small play badge (Lucide `Play`, `--surface-raised` disc) at the bottom inline-start corner. Photos and short videos (MP4 / MOV / WebM, up to 25 MB, stored as uploaded) share the 20-item cap. HEIC / HEIF photos (Samsung high-efficiency pictures, iPhone originals) are converted to JPEG in the browser as soon as they are picked; until then the draft thumb reads `מכין תמונה…` and `מתי צולמה` is locked, and a file that cannot be read shows `לא הצלחנו לקרוא את התמונה. שמרו כ-JPEG או PNG ונסו שוב.` Desktop: files can be dragged onto the section; while dragging, a dashed `--accent` frame reads `שחררו כאן כדי לצרף`, with the hint `אפשר גם לגרור לכאן תמונות וסרטונים קצרים.` under the add button. Empty → `אין תמונות או סרטונים לאירוע זה.` Assigned responders may add after their fill is done; admin / shift-lead view without being assigned. Cancelled events are view-only. Desktop lightbox is wide (`--content-max`): photo or video player (native controls) at inline-start, `תיאור` + assigned vehicles at inline-end. One add button `הוספת תמונות וסרטונים` opens the phone's native picker (camera or gallery, no `capture`); there is no separate `צילום תמונה` button. **Tile tap:** read-only, or a photo / video someone else uploaded → opens the lightbox. In write mode, a tile the viewer uploaded opens a small menu instead (the overflow-menu panel, portaled, anchored under the tile flush with its inline-start edge, `aria-label` `פעולות לתמונה` / `פעולות לסרטון`; the tile carries `aria-haspopup="menu"` + `aria-expanded`): `צפייה` → lightbox · `הסרה` (destructive) → the same delete confirm as the lightbox (`למחוק את התמונה?` / `למחוק את הסרטון?`, `לא ניתן לשחזר.`); `ביטול` there returns to the grid, not the lightbox. Focus moves to the first item; Escape, a tap outside, or choosing an item closes it and returns focus to the tile. Delete permission is unchanged: uploader only, while the event is writable (matches the `event_media_delete` policy). Pending drafts keep their own `הסרה` button.

**Shift-born only:** ledger row `מספרי כלי רכב` on this event block (shared crew list) — vertical stack of Israeli plate marks + optional model · color captions; empty → `—`. Not repeated on כונן cards.

**Shift-born events (`origin = 'shift'`):** אחמ״ש, מנהל and every crew member are handed the shared report `תיעוד אירוע ממשמרת` (`responder-fill.md`) instead of this page. Anyone else who reaches this page sees one stamp only — the header's `shiftBornFillStamp` — and no `לוחית רישוי`, `מד אוץ`, `קילומטרים`, `נתיב נסיעה`, per-card stamps, done-fraction or missing-time marks. This page never writes a geocode pin under the shared report.

Missing values → `—` muted (per ledger spec). Draft events show the dotted fill-in line on missing required rows for the lead viewing their own draft.

### Responder cards (כוננים)

Section heading `כוננים (3)` with the done-fraction at inline-end in mono (`2/3 הושלמו`, `--type-caption`).

One **responder card** per `event_responders` row (per `06-components.md`):

- Collapsed header (default for every card that is not the viewer’s own כונן row): avatar + full name + callsign (mono caption) + stamp (viewer-relative: own open row → `ממתין לתיעוד שלך`; other's open row → `ממתין לכונן`; done → `הושלם`) + chevron. Whole header is the toggle (`aria-expanded`).
- Default open: viewer’s own assignment only. אחמ״ש / מנהל, and events the viewer is not assigned to: all cards start collapsed.
- Expanded body: ledger rows `לוחית רישוי` (mono, LTR isolate) · `מד אוץ התחלה` · `מד אוץ סיום` (כונן sees these two only on their own card; hidden on other כוננים. אחמ״ש / מנהל see them on every card. When both readings exist and the end is not smaller, the end value adds the responder's own trip in parentheses, end − start: `55,983 (124 ק״מ סה״כ)`. The whole trip phrase, the number and ק״מ סה״כ, stays inside the parentheses. That number is never the lead `total_km`, and it is never the event `סה״כ ק״מ`.) · `קילומטרים` (hidden for כונן-only viewers — the per-responder lead `total_km` stays אחמ״ש / מנהל only, labeled `ק״מ (אחמ״ש)`. A plain כונן sees the event sum on `פרטי האירוע` instead, once the event is in תועדו.) · `נתיב נסיעה` · `אמצעים` (`כן`/`לא`) · `רכבים שטופלו` (comma list `גרר × 2, פרטי × 1`) · **standalone only:** `מספרי כלי רכב` immediately after `רכבים שטופלו` (plate-mark stack; empty → `—`) · `פירוט הטיפול` + `הערות לטיפול` as paragraphs.
- Footer (expanded only):
  - Viewer's own open card → full-width primary `השלמת התיעוד שלי` → responder fill flow.
  - Shift-lead on any card → ghost `עריכת שדות אחמ״ש`.

Desktop: event block and responder column side by side — event block 5/12 at inline-start (sticky), responder cards stacked in the remaining 7/12. Mobile: single column, event block first.

### העשרות (comments)

Under the responder cards, in the main column: heading `העשרות (N)`, then the comments oldest first. Each row is a raised card with a hairline border: author `שם (אות קריאה)` (`משתמש שנמחק` when the account is gone), the time as `DD.MM.YYYY, HH:mm` in Israel time (mono caption), a star icon button (Lucide `Star`, 44px target) and the text as typed (plain text, line breaks kept, `dir="auto"`). A gold comment (העשרת זהב) has the `--status-partial` border, the `--enrichment-gold-bg` wash, bold text, a filled `--enrichment-gold-star` star and its time in `--text-secondary`. Anyone who can see the event may add a comment and set or clear the star (`סמנו כהעשרת זהב` / `בטלו העשרת זהב`); there is no edit or delete. Below the list: a labelled textarea `הוספת העשרה` that grows with the text up to 240px, and the primary button `הוספה` (`מוסיף…` while saving). Empty → `עדיין אין העשרות`. Loading → `טוען העשרות…`. Load failure → `לא הצלחנו לטעון את ההעשרות. נסו שוב.` with secondary `נסו שוב`. Toasts: `ההעשרה נוספה`, `ההעשרה לא נשמרה. הטקסט נשאר בתיבה, נסו שוב.`, `לא הצלחנו לעדכן את העשרת הזהב. נסו שוב.` Not shown on the shift-born event screen yet.

## Live status behavior

When the last open responder completes (or the viewer completes their own section and returns), the header stamp updates with the **stamp-press animation** (`07-motion.md`). Event flips to `הושלם` automatically when all responders are done — no manual "close event" button exists.

## States

- **Loading:** ledger-row skeletons in the event block + 2 card skeletons.
- **Not found / no permission:** empty state `אין לך הרשאה לצפות באירוע זה או שהאירוע אינו קיים.` + secondary `חזרה לאירועים`. (RLS denials are explicit — never render an empty record.)
- **Fill screens that fail to load** (per-responder fill, shared shift report): say so — `טעינת הדיווח נכשלה. בדקו את החיבור ונסו שוב.` / `טעינת האירוע נכשלה. בדקו את החיבור ונסו שוב.` — never the permission copy.
- **Delete confirm (admin / owning אחמ״ש):** dialog `למחוק את האירוע 12345?`. With assigned volunteers, body `יש מתנדבים משובצים באירוע. הפעולה תמחק גם את הנתונים שלהם. האם למחוק? לא ניתן לשחזר.`; without assignments, `לא ניתן לשחזר את האירוע לאחר המחיקה.` — destructive `מחיקה` / secondary `ביטול`. Success toast `האירוע נמחק`. An אחמ״ש may delete only an event they created.
