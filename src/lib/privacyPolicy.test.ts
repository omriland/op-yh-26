import { describe, expect, it } from 'vitest'
import {
  PRIVACY_FOOTER_LINK,
  PRIVACY_POLICY,
  privacyPolicyPlainText,
} from './privacyPolicy'

describe('PRIVACY_FOOTER_LINK', () => {
  it('uses the Hebrew label next to the Snyk badge', () => {
    expect(PRIVACY_FOOTER_LINK.label).toBe('מדיניות פרטיות')
  })
})

describe('PRIVACY_POLICY', () => {
  it('names the service and an effective date', () => {
    expect(PRIVACY_POLICY.title).toBe('מדיניות פרטיות')
    expect(PRIVACY_POLICY.productLine).toContain('אבן דרך')
    expect(PRIVACY_POLICY.effectiveDate).toMatch(/^\d{2}\.\d{2}\.\d{4}$/)
  })

  it('keeps the volunteer / non-commercial disclaimer', () => {
    expect(PRIVACY_POLICY.disclaimer).toMatch(/התנדבות/)
    expect(PRIVACY_POLICY.disclaimer).toMatch(/ללא תמורה/)
  })

  it('covers identity, contact, operational, and vehicle data — not leftover Responders fields', () => {
    const text = privacyPolicyPlainText()
    expect(text).toMatch(/שם מלא/)
    expect(text).toMatch(/או״ק|אות קריאה/)
    expect(text).toMatch(/דוא״ל|אימייל/)
    expect(text).toMatch(/טלפון/)
    expect(text).toMatch(/אירוע/)
    expect(text).toMatch(/משמרת/)
    expect(text).toMatch(/לוחית/)
    expect(text).toMatch(/כתובת בית/)
    expect(text).not.toMatch(/בגד|חולצה|נשק|רישיון נשק/)
  })

  it('covers what the mobile apps collect: media, voice notes, push token, app version', () => {
    const text = privacyPolicyPlainText()
    expect(text).toMatch(/תמונות וסרטונים קצרים/)
    expect(text).toMatch(/הקלטות קול/)
    expect(text).toMatch(/אסימון התראות/)
    expect(text).toMatch(/גרסת האפליקציה/)
    expect(text).toMatch(/מי נדרש עדכון/)
  })

  it('says that signatures are collected and kept after the account is deleted', () => {
    const text = privacyPolicyPlainText()
    expect(text).toMatch(/חתימות על מסמכים והודעות: .* ומועד החתימה/)
    expect(text).toMatch(/רשומות החתימה .* נשמרות גם אחרי מחיקת החשבון/)
  })

  it('says that address coordinates go to an outside routing server, without names', () => {
    const text = privacyPolicyPlainText()
    expect(text).toMatch(/נקודות הציון של הכתובות .* נשלחות לשרת ניווט ציבורי/)
    expect(text).toMatch(/בלי שמות/)
  })

  it('describes first-tier providers and unnamed cyber monitoring', () => {
    const text = privacyPolicyPlainText()
    expect(text).toMatch(/ספקי שירות מהשורה הראשונה/)
    expect(text).toMatch(/נהלי אבטחה מחמירים/)
    expect(text).toMatch(/פעילות הבסיסית של המערכת/)
    expect(text).toMatch(/חברת צד שלישי/)
    expect(text).toMatch(/הגנת סייבר/)
    expect(text).toMatch(/פגיעויות/)
    expect(text).not.toMatch(
      /Supabase|Netlify|Resend|Soprano|PostHog|Google Analytics|Snyk|Cloudflare|Twilio/,
    )
  })

  it('describes layered transport and access safeguards without promising absolute security', () => {
    const text = privacyPolicyPlainText()
    expect(text).toMatch(/Row Level Security/)
    expect(text).toMatch(/HTTPS \/ SSL/)
    expect(text).toMatch(/שרשרת אישורים/)
    expect(text).toMatch(/HSTS/)
    expect(text).toMatch(/כותרות אבטחה/)
    expect(text).toMatch(/סיסמת המשתמש אינה נשמרת/)
    expect(text).not.toMatch(/AES-256/)
    expect(text).toMatch(/אנו נוקטים את כל האמצעים המקובלים והסבירים/)
    expect(text).toMatch(/אין אמצעי אבטחה המבטיח הגנה מוחלטת/)
  })

  it('uses short hyphens instead of em dashes', () => {
    expect(privacyPolicyPlainText()).not.toMatch(/—/)
    expect(PRIVACY_POLICY.productLine).toContain(' - ')
  })

  it('cites Israeli privacy law and a contact path', () => {
    const text = privacyPolicyPlainText()
    expect(text).toMatch(/חוק הגנת הפרטיות/)
    expect(PRIVACY_POLICY.contact.email).toBe('omriland@gmail.com')
    expect(PRIVACY_POLICY.contact.address).toMatch(/כפר סבא/)
  })
})
