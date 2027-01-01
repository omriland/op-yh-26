import { Phone } from 'lucide-react'
import { toTelHref, toWhatsAppHref } from '../../lib/contacts'
import { WhatsAppIcon } from '../ui/WhatsAppIcon'

/** Call and WhatsApp for one person. Each shows only when the phone number fits it. */
export function ContactQuickLinks({
  name,
  phone,
  labeled = false,
}: {
  name: string
  phone: string | null | undefined
  /** Wide buttons with words, for a card. Otherwise icons only. */
  labeled?: boolean
}) {
  const telHref = toTelHref(phone)
  const whatsAppHref = toWhatsAppHref(phone)
  if (!telHref && !whatsAppHref) return null
  const buttonClass = labeled ? 'btn btn--secondary' : 'btn btn--ghost btn--icon'
  return (
    <div className={labeled ? 'contact-actions contact-actions--stack' : 'contact-actions'}>
      {telHref ? (
        <a className={buttonClass} href={telHref} aria-label={`חיוג ל${name}`}>
          <Phone size={20} strokeWidth={1.75} aria-hidden="true" />
          {labeled ? 'התקשרות' : null}
        </a>
      ) : null}
      {whatsAppHref ? (
        <a
          className={buttonClass}
          href={whatsAppHref}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`שליחת וואטסאפ אל ${name}`}
        >
          <WhatsAppIcon />
          {labeled ? 'וואטסאפ' : null}
        </a>
      ) : null}
    </div>
  )
}
