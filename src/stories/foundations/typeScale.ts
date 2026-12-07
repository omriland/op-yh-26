// Values come from design-system-design-instructions/03-typography.md (desktop column).
// The sizes are documentation, not design tokens; families come from CSS variables.
export interface TypeStyle {
  token: string
  use: string
  fontFamily: 'var(--font-ui)' | 'var(--font-mono)' | 'var(--font-brand)'
  weight: number
  size: number
  lineHeight: number
  mobileSize: number
  letterSpacing?: string
  sample: string
}

export const TYPE_STYLES: TypeStyle[] = [
  { token: '--type-display', use: 'קנה מידה שמור (ישן)', fontFamily: 'var(--font-ui)', weight: 700, size: 32, lineHeight: 38, mobileSize: 26, sample: 'יומן אירועים' },
  { token: '--type-title', use: 'כותרת מסך (אחת בכל מסך)', fontFamily: 'var(--font-ui)', weight: 700, size: 26, lineHeight: 32, mobileSize: 22, sample: 'אירועים פתוחים לתיעוד' },
  { token: '--type-section', use: 'כותרת כרטיס וסעיף בטופס', fontFamily: 'var(--font-ui)', weight: 600, size: 18, lineHeight: 26, mobileSize: 17, sample: 'פרטי הרכב והנהג' },
  { token: '--type-body', use: 'גוף טקסט, ערכי שדות', fontFamily: 'var(--font-ui)', weight: 400, size: 16, lineHeight: 24, mobileSize: 16, sample: 'הכונן הגיע לאירוע והשלים את הטיפול בזירה.' },
  { token: '--type-body-strong', use: 'ערך מודגש, תווית כפתור', fontFamily: 'var(--font-ui)', weight: 600, size: 16, lineHeight: 24, mobileSize: 16, sample: 'שמירת אירוע' },
  { token: '--type-label', use: 'תוויות שדה, כותרות טבלה', fontFamily: 'var(--font-ui)', weight: 500, size: 13, lineHeight: 18, mobileSize: 13, letterSpacing: '0.01em', sample: 'מספר אירוע' },
  { token: '--type-caption', use: 'חותמות זמן, טקסט עזר, מונים', fontFamily: 'var(--font-ui)', weight: 400, size: 12, lineHeight: 16, mobileSize: 12, sample: 'עודכן לפני שעתיים' },
  { token: '--type-stamp', use: 'חותמות סטטוס בלבד', fontFamily: 'var(--font-ui)', weight: 700, size: 12, lineHeight: 16, mobileSize: 12, letterSpacing: '0.06em', sample: 'הושלם' },
  { token: '--type-numeric', use: 'מספרים תפעוליים בתוך שורה', fontFamily: 'var(--font-mono)', weight: 400, size: 16, lineHeight: 24, mobileSize: 16, sample: '12-345-67' },
  { token: '--type-numeric-lg', use: 'מספרים בולטים (סך ק״מ)', fontFamily: 'var(--font-mono)', weight: 500, size: 22, lineHeight: 28, mobileSize: 20, sample: '142,350' },
]

export interface FontFamilySpecimen {
  token: string
  role: string
  fontFamily: string
  sample: string
  isolateLtr: boolean
}

export const FONT_FAMILIES: FontFamilySpecimen[] = [
  { token: '--font-ui', role: 'ממשק וגוף טקסט (IBM Plex Sans Hebrew)', fontFamily: 'var(--font-ui)', sample: 'כל מה שנקרא ונלחץ במסך', isolateLtr: false },
  { token: '--font-display', role: 'כותרות (אותה משפחה כמו הממשק)', fontFamily: 'var(--font-display)', sample: 'כותרת מסך', isolateLtr: false },
  { token: '--font-brand', role: 'סימן המותג בלבד (Suez One)', fontFamily: 'var(--font-brand)', sample: 'אבן דרך', isolateLtr: false },
  { token: '--font-mono', role: 'ספרות ורישום בלבד (IBM Plex Mono, ללא עברית)', fontFamily: 'var(--font-mono)', sample: '0123456789', isolateLtr: true },
]
