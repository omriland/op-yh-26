import type { OtpPurpose } from './phoneOtp'

export function otpGateLede(input: {
  purpose: OtpPurpose
  maskedPhone: string | null
  sentOnce: boolean
  /** False when the gate opened without a code on its way (status check failed). */
  autoSend?: boolean
}): {
  securityNote: string | null
  deliveryNote: string
  /** Full fallback line when no masked phone is available. */
  fallbackLine: string | null
  /** Hebrew prefix before the LTR phone span. */
  phonePrefix: string | null
  maskedPhone: string | null
} {
  const securityNote =
    input.purpose === 'users_page'
      ? 'מטעמי אבטחה נדרש אימות ב-SMS לפני גישה לעמוד זה.'
      : null
  const deliveryNote = 'ההודעה עשויה להגיע תוך עד 90 שניות.'

  if (input.maskedPhone) {
    return {
      securityNote,
      deliveryNote,
      fallbackLine: null,
      phonePrefix: 'נשלח קוד ל־',
      maskedPhone: input.maskedPhone,
    }
  }

  const waitingForRequest = input.autoSend === false && !input.sentOnce
  return {
    securityNote,
    deliveryNote,
    fallbackLine: input.sentOnce
      ? 'נשלח קוד לנייד שלכם'
      : waitingForRequest
        ? 'לא הצלחנו לבדוק את המכשיר. לחצו על ״שלח קוד״ כדי לקבל קוד ב-SMS.'
        : 'שולחים קוד לנייד שלכם…',
    phonePrefix: null,
    maskedPhone: null,
  }
}
