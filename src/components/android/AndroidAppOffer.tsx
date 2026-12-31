import { Download } from 'lucide-react'
import { ANDROID_BETA_LABEL, isAndroidMobile } from '../../lib/androidDownload'
import { Button } from '../ui/Button'
import { StampChip } from '../ui/StampChip'

/** Offers the Android app to people who browse the site on an Android phone; nothing elsewhere. */
export function AndroidAppOffer({ onOpenAndroid }: { onOpenAndroid: () => void }) {
  if (typeof navigator === 'undefined' || !isAndroidMobile(navigator.userAgent)) return null

  return (
    <div className="android-offer" role="region" aria-label="הורדת אפליקציה">
      <p className="t-body-strong">יש אפליקציה חדשה לאנדרואיד</p>
      <p className="t-caption text-secondary">
        מומלץ להתקין את אבן דרך ולהשתמש באפליקציה במקום בדפדפן.
      </p>
      <Button
        variant="secondary"
        block
        icon={<Download size={20} strokeWidth={1.75} aria-hidden="true" />}
        onClick={onOpenAndroid}
      >
        הורדת האפליקציה
        <StampChip label={ANDROID_BETA_LABEL} tone="pending" />
      </Button>
    </div>
  )
}
