import { useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { versionLines, versionNumber } from '../../../lib/reportBuilder/versionList'
import type { ListedVersion } from '../../../lib/reportBuilder/versionList'
import { OverflowMenu } from '../../ui/OverflowMenu'
import type { ReportVersion } from './useReportBuilder'

type VersionMenuProps = {
  versions: ListedVersion<ReportVersion>[]
  shown: ReportVersion
  isBusy: boolean
  onOpenVersion: (version: ReportVersion) => void
}

/** Every version of the report, with what was asked for it, and a tick on the one on the screen. */
export function VersionMenu({ versions, shown, isBusy, onOpenVersion }: VersionMenuProps) {
  const [isOpen, setIsOpen] = useState(false)
  const name = `גרסה ${versionNumber(versions, shown.report)}`
  return (
    <OverflowMenu
      open={isOpen}
      onOpenChange={setIsOpen}
      label={`${name}, כל הגרסאות`}
      triggerClassName="report-menu report-menu--quiet"
      width={300}
      trigger={
        <>
          {name}
          <ChevronDown size={16} strokeWidth={2} aria-hidden="true" />
        </>
      }
      items={versionLines(versions, shown.report).map(({ version, number, cause, isShown }) => ({
        label: `גרסה ${number}`,
        hint: cause,
        checked: isShown,
        disabled: isBusy,
        onSelect: () => onOpenVersion(version),
      }))}
    />
  )
}
