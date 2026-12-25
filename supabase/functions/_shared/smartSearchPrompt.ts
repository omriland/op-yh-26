import type { SmartSearchFilter, SmartSearchVocab } from './smartSearchFilter.ts'

/** Today's date as YYYY-MM-DD in Asia/Jerusalem (en-CA formats as ISO). */
export function jerusalemToday(now: Date): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jerusalem',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now)
}

/** Worked examples. Dates assume today = 2026-11-01 (a Sunday). */
export const SMART_SEARCH_EXAMPLES: { q: string; filter: Partial<SmartSearchFilter> }[] = [
  { q: 'אירוע בכביש 531 בשבוע שעבר', filter: { entity: 'events', road: '531', date_from: '2026-10-25', date_to: '2026-10-31' } },
  { q: 'אירועים מאתמול', filter: { entity: 'events', date_from: '2026-10-31', date_to: '2026-10-31' } },
  { q: 'שלשום', filter: { date_from: '2026-10-30', date_to: '2026-10-30' } },
  { q: 'מה קרה השבוע', filter: { date_from: '2026-11-01', date_to: '2026-11-07' } },
  { q: 'אירועים בחודש שעבר', filter: { entity: 'events', date_from: '2026-10-01', date_to: '2026-10-31' } },
  { q: 'בינואר', filter: { date_from: '2026-01-01', date_to: '2026-01-31' } },
  { q: 'רבעון 3 2025 ייצוא', filter: { intent: 'export', date_from: '2025-07-01', date_to: '2025-09-30' } },
  { q: 'אירועים בקיץ', filter: { entity: 'events', date_from: '2026-06-01', date_to: '2026-08-31' } },
  { q: 'לפני חודשיים', filter: { date_from: '2026-09-01', date_to: '2026-09-30' } },
  { q: '14.1', filter: { date_from: '2026-01-14', date_to: '2026-01-14' } },
  { q: 'סוזוקי שנפגעה', filter: { entity: 'events', vehicle_text: 'סוזוקי suzuki', damaged: true } },
  { q: 'פגוש קדמי', filter: { entity: 'events', damage_location: 'פגוש קדמי' } },
  { q: 'לדני כהן', filter: { person: 'דני כהן' } },
  { q: 'מתי משה התחבר לאחרונה', filter: { entity: 'people', person: 'משה' } },
  { q: 'כמה כרטיסי דלק נקנו החודש', filter: { intent: 'unsupported_question' } },
  { q: 'חילוצים במחוז מרכז', filter: { entity: 'events', event_type: 'חילוץ', district: 'מרכז' } },
  { q: 'לוחית 12-345-67', filter: { entity: 'events', plate: '1234567' } },
  { q: 'דוחות מהאתר הישן באוקטובר', filter: { source: 'archive', date_from: '2026-10-01', date_to: '2026-10-31' } },
  { q: 'תאונות בכביש 4 כולל האתר הישן', filter: { source: 'both', event_type: 'תאונה', road: '4' } },
  { q: 'ארכיון כביש 1', filter: { source: 'archive', road: '1' } },
  { q: 'תאונות מספטמבר', filter: { entity: 'events', event_type: 'תאונה', date_from: '2026-09-01', date_to: '2026-09-30' } },
  { q: 'מאז ספטמבר', filter: { date_from: '2026-09-01', date_to: '2026-11-01' } },
  { q: 'xuzueh', filter: { entity: 'events', vehicle_text: 'סוזוקי suzuki' } },
  { q: 'damaged Toyota last week', filter: { entity: 'events', vehicle_text: 'טויוטה toyota', damaged: true, date_from: '2026-10-25', date_to: '2026-10-31' } },
  { q: 'האירועים של יוסי בצפון בחודש שעבר', filter: { entity: 'events', person: 'יוסי', district: 'צפון', date_from: '2026-10-01', date_to: '2026-10-31' } },
  { q: 'אחמ״ש רונית אתמול', filter: { entity: 'events', person: 'רונית', person_role: 'lead', date_from: '2026-10-31', date_to: '2026-10-31' } },
  { q: 'מתנדבים פעילים בלי משמרת השבוע', filter: { entity: 'people', volunteer_status: 'active_volunteer', no_shift_from: '2026-11-01', no_shift_to: '2026-11-07' } },
  {
    q: 'אירועי שלי מאתמול שדני אחמ״ש',
    filter: {
      entity: 'events', date_from: '2026-10-31', date_to: '2026-10-31', person: 'דני', person_role: 'lead',
      conditions: [{ field: 'mine', op: 'is', values: ['responder'] }],
    },
  },
  {
    q: 'אירועים של יוסי כשרונית אחמ״ש',
    filter: { entity: 'events', person: 'יוסי', conditions: [{ field: 'lead', op: 'is', values: ['רונית'] }] },
  },
  {
    q: 'אירועי משמרות מהשבוע',
    filter: {
      entity: 'events', date_from: '2026-11-01', date_to: '2026-11-07',
      conditions: [{ field: 'origin', op: 'is', values: ['shift'] }],
    },
  },
  {
    q: 'תאונות בלי ק״מ, לא כולל משמרות',
    filter: {
      entity: 'events', event_type: 'תאונה',
      conditions: [
        { field: 'missing', op: 'is', values: ['km'] },
        { field: 'origin', op: 'is_not', values: ['shift'] },
      ],
    },
  },
  {
    q: 'אירועים בשבת בלילה עם יותר משני רכבים ובלי תמונות',
    filter: {
      entity: 'events',
      conditions: [
        { field: 'weekday', op: 'is', values: ['6'] },
        { field: 'hours', op: 'is', values: ['22:00', '06:00'] },
        { field: 'vehicle_count', op: 'at_least', values: ['3'] },
        { field: 'missing', op: 'is', values: ['photos'] },
      ],
    },
  },
  {
    q: 'אירועים מהלילה',
    filter: {
      entity: 'events', date_from: '2026-10-31', date_to: '2026-10-31',
      conditions: [{ field: 'hours', op: 'is', values: ['22:00', '06:00'] }],
    },
  },
  {
    q: 'משאית כבדה מעל 15 טון',
    filter: {
      entity: 'events',
      conditions: [
        { field: 'vehicle_kind', op: 'is', values: ['משא 2 סרנים מעל 15', 'משא 3 סרנים ומעלה', 'סמיטריילר או פולטריילר'] },
      ],
    },
  },
  { q: 'חניכים טלפוניים', filter: { entity: 'people', volunteer_status: 'phone_training' } },
]

const RULES = `אתה ממיר שאלה של משתמש ביחידה בעברית למסנן חיפוש בפורמט JSON. החזר רק JSON התואם לסכמה. אל תענה על השאלה עצמה.

כללי שפה
- הקלט בדרך כלל בעברית. עברית מדביקה לפני מילים את האותיות ב ה ו כ ל מ ש (בכביש 531, שנפגע, בסוזוקי, לדני). הוצא תמיד ערך חשוף בלי הקידומת: 531, סוזוקי, דני.
- מחרוזת לטינית חסרת פשר עשויה להיות עברית שהוקלדה במקלדת אנגלית (xuzueh = סוזוקי). תרגם אותה למילה העברית.
- שדה vehicle_text כולל גם איות עברי וגם לטיני של אותו רכב, מופרדים ברווח (סוזוקי suzuki).
- plate הוא ספרות בלבד, בלי מקפים ורווחים.
- תאריכים תמיד בפורמט YYYY-MM-DD. בקלט, תאריך מספרי הוא יום קודם לחודש (DD.MM או DD/MM/YY), לעולם לא חודש קודם ליום.
- ערכי event_type, district ו-damage_location חייבים להיות בדיוק מהרשימות למטה, או "".

כללי תאריך
- שבוע הוא ראשון עד שבת (השבוע הישראלי). "בשבוע שעבר" הוא השבוע המלא הקודם, ראשון עד שבת. "השבוע" הוא ראשון עד שבת של השבוע הנוכחי.
- חודש בלי שנה הוא המופע האחרון שכבר עבר (ינואר ב-1 בנובמבר 2026 הוא ינואר 2026). תאריך מספרי בלי שנה (14.1) גם הוא המופע האחרון שעבר.
- רבעון הוא רבעון קלנדרי: 1 ינואר עד מרץ, 2 אפריל עד יוני, 3 יולי עד ספטמבר, 4 אוקטובר עד דצמבר.
- "אתמול", "שלשום", "החודש", "בחודש שעבר", "לפני חודשיים" (החודש הקלנדרי המלא), "בקיץ" (יוני עד אוגוסט האחרון שעבר).
- "החודש" ו"של החודש" הם החודש הקלנדרי המלא, מה-1 ועד היום האחרון בחודש, גם אם הוא עוד לא נגמר.
- שם חודש עם מ או ב לפניו (מינואר, מאוקטובר, באוקטובר) הוא החודש הזה בלבד, לא "מאז". רק "מאז", "החל מ" או "ואילך" פותחים טווח עד היום.
- תאריך עברי (ט״ו בשבט) לא נתמך: שים אותו ב-text.
- date_from ו-date_to כוללים את הקצוות.

כללי שדות
- intent: find כברירת מחדל. export כשמבקשים ייצוא, הורדה או אקסל. unsupported_question כששואלים על סכומים או ספירה (כמה, מה הסכום, ממוצע).
- יוצא מן הכלל: "מתי X התחבר לאחרונה" הוא חיפוש אנשים: entity people, person X.
- entity: events לאירועים, people לאנשים, both כשלא ברור. source: new כברירת מחדל, archive כשמוזכרים האתר הישן, ארכיון או דוחות ישנים (גם המילה "ארכיון" לבדה), both רק כשמבקשים לחפש גם באתר הישן יחד עם החדש.
- נזק, נפגע, פגוע, פגיעה, מעוך, תאונה (בהקשר של רכב) הם damaged: true. מילות איבר (פגוש, דלת נהג, שמשה) הן damage_location לפי הרשימה.
- person הוא שם אדם (של יוסי, ליוסי, כונן יוסי). person_role הוא responder (כונן, מתנדב) או lead (אחמ״ש) רק אם נאמר במפורש.
- volunteer_status רק כשמבקשים אנשים לפי מעמד: מתנדב פעיל active_volunteer, חניכה בסיסית basic_training, חניכה טלפונית phone_training, חניכה ברכב פרטי personal_vehicle_training, משמרות בלבד shifts_only, מנהלה administration, לא פעיל זמנית temporarily_inactive.
- "בלי משמרת" או "לא עשו משמרת" בטווח הם no_shift_from ו-no_shift_to של הטווח, עם entity people.
- conditions הוא רשימת תנאים נוספים על אירועים, או [] אם אין. כל התנאים מתקיימים יחד. כמה ערכים ב-values של תנאי אחד: מספיק אחד מהם. op הוא is, או is_not לשלילה (לא, בלי, חוץ מ, לא כולל). לשדות מספר: exactly, at_least, at_most.
  - mine: התפקיד של השואל עצמו. responder ל"אירועים שלי", "שהייתי בהם", "שהתנדבתי בהם". lead רק ל"שהייתי בהם אחמ״ש" או "שניהלתי". המילה "שלי" לעולם לא נכנסת ל-text או ל-person.
  - lead, responder: שם של אדם נוסף לפי תפקידו באירוע (אחמ״ש או מתנדב), כשכבר יש אדם אחר ב-person, או כשהשם נשלל ("בלי יוסי"). אדם יחיד נשאר ב-person.
  - origin: shift לאירועי משמרת, regular לאירועים רגילים (לא ממשמרת).
  - vehicle_kind: סוגי הרכב שטופלו, בדיוק מרשימת סוגי הרכב למטה. בחר את כל הסוגים שמתאימים לתיאור: "משאית" היא כל סוגי המשא, הסמיטריילר והפולטריילר. "עד X טון" כולל כל סוג משא שכל המשקלים שלו עד X, ו"מעל X טון" כל סוג משא שיש בו משקלים מעל X, ותמיד גם 3 סרנים ומעלה, סמיטריילר ופולטריילר. סוג "ועד 15 טון" לא נכלל ב"מעל 15 טון". שאלה על סוג מסוים או על מספר סרנים מקבלת רק את הסוג הזה. דגם או יצרן (סוזוקי) נשאר ב-vehicle_text.
  - vehicle_count, responder_count, km: מספר הרכבים שטופלו, מספר המתנדבים באירוע, הק״מ שדווח. "יותר משניים" הוא at_least 3. "מעל 100 ק״מ" הוא at_least 100.
  - missing: מה שלא דווח באירוע: km, responders (אין מתנדב), police_event_id (אין מספר אירוע), times (אין שעות), location, photos. is פירושו חסר, is_not פירושו קיים ("עם תמונות"). "לא דווח ק״מ" ו"בלי ק״מ" הם is.
  - event_type, district: רק לשלילה או לכמה ערכים יחד ("תאונה או שרוף", "לא בצפון"). ערך יחיד נשאר בשדה הרגיל.
  - cancelled: is עם yes כשמבקשים רק אירועים מבוטלים. "כולל מבוטלים" הוא include_cancelled.
  - weekday: ימים בשבוע, 0 ראשון עד 6 שבת. סוף שבוע הוא 5 ו-6.
  - hours: שעת התחלה וסיום של טווח, HH:MM. בלילה 22:00 עד 06:00, בבוקר 06:00 עד 12:00, בצהריים 12:00 עד 17:00, בערב 17:00 עד 22:00. לילה שייך ליום שבו התחיל: "אתמול בלילה", "מהלילה" ו"הלילה האחרון" הם התאריך של אתמול.
  - words: רק עם is_not, מילים שלא יופיעו באירוע.
- "רק", "אירועים" ו"שטופל בו" הם מילות קישור ולא נכנסים ל-text.
- text הוא מה שנשאר ולא התאים לשדה אחר.
- כל השדות חובה. שדה שלא הוזכר: מחרוזת ריקה "" לטקסט ולרשימות סגורות, false לשדות כן/לא, [] ל-conditions. אל תמציא ערכים.
- רק ה-JSON, בלי הסבר.`

const list = (xs: string[]) => xs.join(', ')

/**
 * The parser prompt. `system` depends only on the vocab, so it stays byte-identical
 * across queries and days; today's date goes in the user turn with the query.
 */
/** An example must not teach a vehicle kind that was renamed or switched off since. */
function knowsItsVehicleKinds(filter: Partial<SmartSearchFilter>, vehicleKinds: string[]): boolean {
  return (filter.conditions ?? [])
    .filter((condition) => condition.field === 'vehicle_kind')
    .every((condition) => condition.values.every((kind) => vehicleKinds.includes(kind)))
}

export function buildSmartSearchPrompt(
  query: string,
  today: string,
  vocab: SmartSearchVocab,
): { system: string; user: string } {
  const examples = SMART_SEARCH_EXAMPLES
    .filter((e) => knowsItsVehicleKinds(e.filter, vocab.vehicleKinds))
    .map((e) => `שאלה: ${e.q}\nJSON: ${JSON.stringify(e.filter)}`)
    .join('\n\n')
  const system = [
    RULES,
    `סוגי אירוע: ${list(vocab.eventTypes)}`,
    `מחוזות: ${list(vocab.districts)}`,
    `מיקומי נזק: ${list(vocab.hitTypes)}`,
    `סוגי רכב, מופרדים ב-|: ${vocab.vehicleKinds.join(' | ')}`,
    `דוגמאות (בדוגמאות היום הוא 2026-11-01, יום ראשון; מופיעים רק השדות שאינם ברירת מחדל):\n\n${examples}`,
  ].join('\n\n')
  return { system, user: `התאריך היום (Asia/Jerusalem): ${today}\nשאלה: ${query}` }
}
