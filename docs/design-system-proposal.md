# Design-system reorganisation: proposal

Status: **proposal only**. Nothing in this document has been applied. No component, page, style or lib file moves until a pull request in the roadmap (section 7) is approved.

Written after the Storybook stories (T1 to T12) were finished, so it uses what writing them taught us. The Storybook sidebar already uses the proposed grouping (`Foundations/*`, `Primitives/*`, `Features/<Area>/*`), without any file having moved.

## 0. Where we are today

- **Components:** 100 components: 25 Primitives, 19 Patterns, 56 Features.
  Today `src/components/ui/` holds 29 shared pieces, and the rest sit in feature folders (`events/`, `shifts/`, `admin/`, `shell/`, `reports/`, `search/`, `map/`, ...) plus two loose files at the top level.
- **Styles:** one `src/styles/components.css` of about 10,440 lines, with about 30 banner sections, loaded after `tokens.css` and `base.css`. Components use plain class names (`.btn`, `.btn--primary`, `.avatar--lg`), not CSS modules.
- **HeroUI:** used in only two components, `ui/AlertDialog.tsx` and `ui/Toast.tsx` (plus their small override files `heroui-alert-dialog.css` and `heroui-toast.css`). Every other primitive, including `Dialog`, is hand-built.
- **Strengths to keep:** semantic tokens (`tokens.css` for `field` and `command`), logical properties, pure logic in `src/lib/` with tests, and the binding spec in `design-system-design-instructions/`.
- **Pain:** a new component has nowhere obvious to put its CSS, so it is appended to `components.css`. Primitives and feature pieces share one folder style. Some feature components fetch their own data, so they cannot be shown alone (section 6).

## 1. Inventory by tier

Tiers:

- **Foundations:** tokens and base styles. No React. Today `src/styles/tokens.css`, `base.css`, `fonts.css`.
- **Primitives:** the smallest reusable pieces with no product knowledge: button, fields, dialog, toast, stamp, avatar, ledger, skeleton. They take props and never fetch.
- **Patterns:** compositions of primitives that still carry no feature data: grouped lists, filter chips, notices, segment bars, status trail. They may be used by more than one feature.
- **Features:** screens' pieces that know about events, shifts, users, reports and so on. They live next to their area.

Foundations (CSS only):

| Foundation | Current path | Proposed path |
|---|---|---|
| Tokens (palette and semantic tokens, both themes) | `src/styles/tokens.css` | `src/design-system/tokens/tokens.css` |
| Base (reset, typography, themed subtree rule) | `src/styles/base.css` | `src/design-system/tokens/base.css` |
| Fonts | `src/styles/fonts.css` | `src/design-system/tokens/fonts.css` |
| HeroUI overrides | `src/styles/heroui-alert-dialog.css`, `heroui-toast.css` | next to `AlertDialog` and `Toast` (section 3) |

Every PascalCase component under `src/components` (the proposed path assumes the one-folder-per-component layout from section 2; a Feature keeps a flat file inside its feature folder):

| Component | Current path | Tier | Proposed path |
|---|---|---|---|
| `DeleteAccountSection` | `src/components/DeleteAccountSection.tsx` | Feature | `src/features/profile/components/DeleteAccountSection.tsx` |
| `ProfileKmBreakdown` | `src/components/ProfileKmBreakdown.tsx` | Feature | `src/features/profile/components/ProfileKmBreakdown.tsx` |
| `AdminSegmentBar` | `src/components/admin/AdminSegmentBar.tsx` | Pattern | `src/design-system/patterns/AdminSegmentBar/AdminSegmentBar.tsx` |
| `AndroidInstallMark` | `src/components/admin/AndroidInstallMark.tsx` | Feature | `src/features/admin/components/AndroidInstallMark.tsx` |
| `CardNumbersField` | `src/components/admin/CardNumbersField.tsx` | Feature | `src/features/admin/components/CardNumbersField.tsx` |
| `FuelQuarterWorkbook` | `src/components/admin/FuelQuarterWorkbook.tsx` | Feature | `src/features/admin/components/FuelQuarterWorkbook.tsx` |
| `FuelRefundSegmentBar` | `src/components/admin/FuelRefundSegmentBar.tsx` | Pattern | `src/design-system/patterns/FuelRefundSegmentBar/FuelRefundSegmentBar.tsx` |
| `FuelUsagePanel` | `src/components/admin/FuelUsagePanel.tsx` | Feature | `src/features/admin/components/FuelUsagePanel.tsx` |
| `PeriodPicker` | `src/components/admin/PeriodPicker.tsx` | Pattern | `src/design-system/patterns/PeriodPicker/PeriodPicker.tsx` |
| `UserPresenceDot` | `src/components/admin/UserPresenceDot.tsx` | Pattern | `src/design-system/patterns/UserPresenceDot/UserPresenceDot.tsx` |
| `AvailabilityControl` | `src/components/availability/AvailabilityControl.tsx` | Feature | `src/features/availability/components/AvailabilityControl.tsx` |
| `AvailabilityDot` | `src/components/availability/AvailabilityDot.tsx` | Pattern | `src/design-system/patterns/AvailabilityDot/AvailabilityDot.tsx` |
| `AvailabilityEditor` | `src/components/availability/AvailabilityEditor.tsx` | Feature | `src/features/availability/components/AvailabilityEditor.tsx` |
| `AssignedVolunteerEditBlockedDialog` | `src/components/events/AssignedVolunteerEditBlockedDialog.tsx` | Feature | `src/features/events/components/AssignedVolunteerEditBlockedDialog.tsx` |
| `CarLogo` | `src/components/events/CarLogo.tsx` | Pattern | `src/design-system/patterns/CarLogo/CarLogo.tsx` |
| `EventAttachmentMark` | `src/components/events/EventAttachmentMark.tsx` | Feature | `src/features/events/components/EventAttachmentMark.tsx` |
| `EventCard` | `src/components/events/EventCard.tsx` | Feature | `src/features/events/components/EventCard.tsx` |
| `EventEnrichments` | `src/components/events/EventEnrichments.tsx` | Feature | `src/features/events/components/EventEnrichments.tsx` |
| `EventFilters` | `src/components/events/EventFilters.tsx` | Feature | `src/features/events/components/EventFilters.tsx` |
| `EventFrozenMark` | `src/components/events/EventFrozenMark.tsx` | Feature | `src/features/events/components/EventFrozenMark.tsx` |
| `EventFrozenNotice` | `src/components/events/EventFrozenNotice.tsx` | Pattern | `src/design-system/patterns/EventFrozenNotice/EventFrozenNotice.tsx` |
| `EventListLeadCaption` | `src/components/events/EventListLeadCaption.tsx` | Feature | `src/features/events/components/EventListLeadCaption.tsx` |
| `EventLocationsList` | `src/components/events/EventLocationsList.tsx` | Feature | `src/features/events/components/EventLocationsList.tsx` |
| `EventMediaGallery` | `src/components/events/EventMediaGallery.tsx` | Feature | `src/features/events/components/EventMediaGallery.tsx` |
| `EventSaveRulesDialog` | `src/components/events/EventSaveRulesDialog.tsx` | Feature | `src/features/events/components/EventSaveRulesDialog.tsx` |
| `EventShiftLeadsFields` | `src/components/events/EventShiftLeadsFields.tsx` | Feature | `src/features/events/components/EventShiftLeadsFields.tsx` |
| `EventStatusTrail` | `src/components/events/EventStatusTrail.tsx` | Pattern | `src/design-system/patterns/EventStatusTrail/EventStatusTrail.tsx` |
| `EventTypeLabel` | `src/components/events/EventTypeLabel.tsx` | Feature | `src/features/events/components/EventTypeLabel.tsx` |
| `EventsTable` | `src/components/events/EventsTable.tsx` | Feature | `src/features/events/components/EventsTable.tsx` |
| `FilterPopover` | `src/components/events/FilterPopover.tsx` | Pattern | `src/design-system/patterns/FilterPopover/FilterPopover.tsx` |
| `FuelFrozenEventsMark` | `src/components/events/FuelFrozenEventsMark.tsx` | Feature | `src/features/events/components/FuelFrozenEventsMark.tsx` |
| `IncompleteFieldsNotice` | `src/components/events/IncompleteFieldsNotice.tsx` | Pattern | `src/design-system/patterns/IncompleteFieldsNotice/IncompleteFieldsNotice.tsx` |
| `JointEventConfirmDialog` | `src/components/events/JointEventConfirmDialog.tsx` | Feature | `src/features/events/components/JointEventConfirmDialog.tsx` |
| `JointEventLedgerRow` | `src/components/events/JointEventLedgerRow.tsx` | Feature | `src/features/events/components/JointEventLedgerRow.tsx` |
| `LocationPlacesField` | `src/components/events/LocationPlacesField.tsx` | Feature | `src/features/events/components/LocationPlacesField.tsx` |
| `MineInboxTabs` | `src/components/events/MineInboxTabs.tsx` | Pattern | `src/design-system/patterns/MineInboxTabs/MineInboxTabs.tsx` |
| `MineLoggedEventRow` | `src/components/events/MineLoggedEventRow.tsx` | Feature | `src/features/events/components/MineLoggedEventRow.tsx` |
| `MineShiftEventGroup` | `src/components/events/MineShiftEventGroup.tsx` | Feature | `src/features/events/components/MineShiftEventGroup.tsx` |
| `OdometerEndValue` | `src/components/events/OdometerEndValue.tsx` | Feature | `src/features/events/components/OdometerEndValue.tsx` |
| `TreatedPlateSpecs` | `src/components/events/TreatedPlateSpecs.tsx` | Feature | `src/features/events/components/TreatedPlateSpecs.tsx` |
| `TreatedPlateStack` | `src/components/events/TreatedPlateStack.tsx` | Feature | `src/features/events/components/TreatedPlateStack.tsx` |
| `TreatedPlatesField` | `src/components/events/TreatedPlatesField.tsx` | Feature | `src/features/events/components/TreatedPlatesField.tsx` |
| `ExceptionsSegmentBar` | `src/components/exceptions/ExceptionsSegmentBar.tsx` | Pattern | `src/design-system/patterns/ExceptionsSegmentBar/ExceptionsSegmentBar.tsx` |
| `BoardCardMenu` | `src/components/feedback/BoardCardMenu.tsx` | Feature | `src/features/feedback/components/BoardCardMenu.tsx` |
| `FeedbackFab` | `src/components/feedback/FeedbackFab.tsx` | Feature | `src/features/feedback/components/FeedbackFab.tsx` |
| `MapLayersControl` | `src/components/map/MapLayersControl.tsx` | Feature | `src/features/map/components/MapLayersControl.tsx` |
| `MapPinLegend` | `src/components/map/MapPinLegend.tsx` | Feature | `src/features/map/components/MapPinLegend.tsx` |
| `OpsMapPanel` | `src/components/map/OpsMapPanel.tsx` | Feature | `src/features/map/components/OpsMapPanel.tsx` |
| `OtpGate` | `src/components/otp/OtpGate.tsx` | Feature | `src/features/auth/components/OtpGate.tsx` |
| `PersonalVehiclePrompt` | `src/components/profile/PersonalVehiclePrompt.tsx` | Feature | `src/features/profile/components/PersonalVehiclePrompt.tsx` |
| `EventPreviewCard` | `src/components/reports/EventPreviewCard.tsx` | Feature | `src/features/reports/components/EventPreviewCard.tsx` |
| `LegacyEventReport` | `src/components/reports/LegacyEventReport.tsx` | Feature | `src/features/reports/components/LegacyEventReport.tsx` |
| `LegacyReportArchive` | `src/components/reports/LegacyReportArchive.tsx` | Feature | `src/features/reports/components/LegacyReportArchive.tsx` |
| `ReportCatalogCard` | `src/components/reports/ReportCatalogCard.tsx` | Feature | `src/features/reports/components/ReportCatalogCard.tsx` |
| `ReportRunner` | `src/components/reports/ReportRunner.tsx` | Feature | `src/features/reports/components/ReportRunner.tsx` |
| `ArchiveResultsTable` | `src/components/search/ArchiveResultsTable.tsx` | Feature | `src/features/search/components/ArchiveResultsTable.tsx` |
| `PeopleResults` | `src/components/search/PeopleResults.tsx` | Feature | `src/features/search/components/PeopleResults.tsx` |
| `SearchChips` | `src/components/search/SearchChips.tsx` | Feature | `src/features/search/components/SearchChips.tsx` |
| `AppShell` | `src/components/shell/AppShell.tsx` | Feature | `src/features/shell/components/AppShell.tsx` |
| `CobrowseSupport` | `src/components/shell/CobrowseSupport.tsx` | Feature | `src/features/shell/components/CobrowseSupport.tsx` |
| `ImpersonationBar` | `src/components/shell/ImpersonationBar.tsx` | Pattern | `src/design-system/patterns/ImpersonationBar/ImpersonationBar.tsx` |
| `ImpersonationPickerDialog` | `src/components/shell/ImpersonationPickerDialog.tsx` | Feature | `src/features/shell/components/ImpersonationPickerDialog.tsx` |
| `RolePreviewBar` | `src/components/shell/RolePreviewBar.tsx` | Pattern | `src/design-system/patterns/RolePreviewBar/RolePreviewBar.tsx` |
| `RolePreviewPickerDialog` | `src/components/shell/RolePreviewPickerDialog.tsx` | Feature | `src/features/shell/components/RolePreviewPickerDialog.tsx` |
| `SnykBadge` | `src/components/shell/SnykBadge.tsx` | Feature | `src/features/shell/components/SnykBadge.tsx` |
| `UpdateAvailableNotice` | `src/components/shell/UpdateAvailableNotice.tsx` | Pattern | `src/design-system/patterns/UpdateAvailableNotice/UpdateAvailableNotice.tsx` |
| `NewShiftEventSheet` | `src/components/shifts/NewShiftEventSheet.tsx` | Feature | `src/features/shifts/components/NewShiftEventSheet.tsx` |
| `OnShiftBar` | `src/components/shifts/OnShiftBar.tsx` | Feature | `src/features/shifts/components/OnShiftBar.tsx` |
| `ShiftCard` | `src/components/shifts/ShiftCard.tsx` | Feature | `src/features/shifts/components/ShiftCard.tsx` |
| `ShiftOdometerFields` | `src/components/shifts/ShiftOdometerFields.tsx` | Feature | `src/features/shifts/components/ShiftOdometerFields.tsx` |
| `ShiftsTable` | `src/components/shifts/ShiftsTable.tsx` | Feature | `src/features/shifts/components/ShiftsTable.tsx` |
| `AlertDialog` | `src/components/ui/AlertDialog.tsx` | Primitive | `src/design-system/primitives/AlertDialog/AlertDialog.tsx` |
| `Avatar` | `src/components/ui/Avatar.tsx` | Primitive | `src/design-system/primitives/Avatar/Avatar.tsx` |
| `Button` | `src/components/ui/Button.tsx` | Primitive | `src/design-system/primitives/Button/Button.tsx` |
| `Checkbox` | `src/components/ui/Checkbox.tsx` | Primitive | `src/design-system/primitives/Checkbox/Checkbox.tsx` |
| `CounterStepper` | `src/components/ui/CounterStepper.tsx` | Primitive | `src/design-system/primitives/CounterStepper/CounterStepper.tsx` |
| `DateField` | `src/components/ui/DateField.tsx` | Primitive | `src/design-system/primitives/DateField/DateField.tsx` |
| `DateGroups` | `src/components/ui/DateGroups.tsx` | Pattern | `src/design-system/patterns/DateGroups/DateGroups.tsx` |
| `Dialog` | `src/components/ui/Dialog.tsx` | Primitive | `src/design-system/primitives/Dialog/Dialog.tsx` |
| `EmptyState` | `src/components/ui/EmptyState.tsx` | Primitive | `src/design-system/primitives/EmptyState/EmptyState.tsx` |
| `FieldLabel` | `src/components/ui/FieldLabel.tsx` | Primitive | `src/design-system/primitives/FieldLabel/FieldLabel.tsx` |
| `FieldNote` | `src/components/ui/FieldNote.tsx` | Primitive | `src/design-system/primitives/FieldNote/FieldNote.tsx` |
| `FilterChips` | `src/components/ui/FilterChips.tsx` | Pattern | `src/design-system/patterns/FilterChips/FilterChips.tsx` |
| `FormStickyFooter` | `src/components/ui/FormStickyFooter.tsx` | Primitive | `src/design-system/primitives/FormStickyFooter/FormStickyFooter.tsx` |
| `HoverTip` | `src/components/ui/HoverTip.tsx` | Primitive | `src/design-system/primitives/HoverTip/HoverTip.tsx` |
| `Ledger` | `src/components/ui/Ledger.tsx` | Primitive | `src/design-system/primitives/Ledger/Ledger.tsx` |
| `LicensePlate` | `src/components/ui/LicensePlate.tsx` | Primitive | `src/design-system/primitives/LicensePlate/LicensePlate.tsx` |
| `NewEventButtonShell` | `src/components/ui/NewEventButtonShell.tsx` | Pattern | `src/design-system/patterns/NewEventButtonShell/NewEventButtonShell.tsx` |
| `OverflowMenu` | `src/components/ui/OverflowMenu.tsx` | Primitive | `src/design-system/primitives/OverflowMenu/OverflowMenu.tsx` |
| `PointerContextMenu` | `src/components/ui/PointerContextMenu.tsx` | Primitive | `src/design-system/primitives/PointerContextMenu/PointerContextMenu.tsx` |
| `SelectField` | `src/components/ui/SelectField.tsx` | Primitive | `src/design-system/primitives/SelectField/SelectField.tsx` |
| `Skeleton` | `src/components/ui/Skeleton.tsx` | Primitive | `src/design-system/primitives/Skeleton/Skeleton.tsx` |
| `StampChip` | `src/components/ui/StampChip.tsx` | Primitive | `src/design-system/primitives/StampChip/StampChip.tsx` |
| `StampWithNote` | `src/components/ui/StampWithNote.tsx` | Pattern | `src/design-system/patterns/StampWithNote/StampWithNote.tsx` |
| `TextAreaField` | `src/components/ui/TextAreaField.tsx` | Primitive | `src/design-system/primitives/TextAreaField/TextAreaField.tsx` |
| `TextField` | `src/components/ui/TextField.tsx` | Primitive | `src/design-system/primitives/TextField/TextField.tsx` |
| `TimeField` | `src/components/ui/TimeField.tsx` | Primitive | `src/design-system/primitives/TimeField/TimeField.tsx` |
| `Toast` | `src/components/ui/Toast.tsx` | Primitive | `src/design-system/primitives/Toast/Toast.tsx` |
| `Toggle` | `src/components/ui/Toggle.tsx` | Primitive | `src/design-system/primitives/Toggle/Toggle.tsx` |
| `WhatsAppIcon` | `src/components/ui/WhatsAppIcon.tsx` | Primitive | `src/design-system/primitives/WhatsAppIcon/WhatsAppIcon.tsx` |

Notes on the tiering:

- Components that live in `ui/` today but are really Patterns: `DateGroups`, `FilterChips`, `StampWithNote`, `NewEventButtonShell`.
- Components that live in feature folders but are Patterns because more than one feature can use them: the three `*SegmentBar` components (same anatomy, three data sources), `PeriodPicker`, `UserPresenceDot`, `AvailabilityDot`, `CarLogo`, `FilterPopover`, `EventStatusTrail`, `MineInboxTabs`, the notices and the impersonation and role-preview bars. Moving them is the last step of the roadmap, because it is the one that needs a judgement call per component.
- `LicensePlate` is a Primitive even though it is Israel-specific: it is a physical mark with no data, drawn from props.
- Pages (`src/pages/*Page.tsx`) are out of scope. They stay thin and keep composing Features.

## 2. Target folder structure and import conventions

```
src/
  design-system/
    tokens/            tokens.css, base.css, fonts.css, (later) token names as TypeScript
    primitives/
      Button/
        Button.tsx
        Button.css
        Button.stories.tsx
        Button.test.ts          (only when it has pure logic)
        index.ts
      ...
    patterns/
      FilterChips/ ... (same shape)
    index.ts                    one public barrel
  features/
    events/   components/  (feature components)  + lib stays in src/lib for now
    shifts/
    admin/
    shell/
    reports/
    search/
    map/
    availability/  exceptions/  feedback/  profile/  auth/
  lib/                          unchanged: all pure logic with tests
  pages/                        unchanged: thin screens
  stories/                      fixtures and the Foundations docs pages
```

Import conventions:

1. A feature imports the design system only through its barrel: `import { Button, TextField } from '@/design-system'`. It never reaches into `design-system/primitives/Button/Button.tsx`.
2. The design system never imports from `features/`, `pages/` or `lib/` modules that talk to Supabase. It may import pure helpers from `lib/` (for example `monoClass` in `lib/format.ts`). This is what makes a primitive showable alone.
3. A feature may import another feature only through that feature's `index.ts`. Cross-feature needs are a sign the piece is a Pattern.
4. Add a `@/` path alias (`vite.config.ts`, `tsconfig`, `.storybook/main.ts`) in the first code PR so that moves do not rewrite relative `../../` chains twice.
5. Enforce rules 2 and 3 with an oxlint rule or a small vitest "architecture test" that scans imports (the same style as `scripts/storybook-coverage.repo.test.mjs`).
6. Moves are done with `git mv`, so history follows. The stories file moves with its component, and the story `title` does not change, so Storybook links stay stable.

## 3. Plan to split `components.css`

Goal: each component owns its CSS file, loaded by the component itself, with **no visual change**.

### 3.1 Section-by-section mapping

Line numbers are from today's file and will drift; they identify the section by its banner.

| Lines (approx.) | Banner section | Destination |
|---|---|---|
| 1 to 110 | Buttons | `primitives/Button/Button.css` |
| 111 to 545 | Fields (text, select, date, counter, note) | split: `TextField.css`, `SelectField.css`, `DateField.css`, `TimeField.css`, `TextAreaField.css`, `FieldLabel.css`, `FieldNote.css`, `CounterStepper.css` |
| 546 to 577 | Inline alert | `patterns/InlineAlert/InlineAlert.css` (today a bare `<p class="alert">`; becomes a tiny component, see section 5) |
| 578 to 645 | Stamp chip | `primitives/StampChip/StampChip.css` |
| 646 to 823 | Event status trail | `patterns/EventStatusTrail/EventStatusTrail.css` |
| 824 to 1156 | Cards | `events/EventCard.css`, `shifts/ShiftCard.css` and shared `patterns/Card/Card.css` |
| 1157 to 1607 | Ledger row, license plate, treated plates | `primitives/Ledger/Ledger.css`, `primitives/LicensePlate/LicensePlate.css`, `events/TreatedPlate*.css` |
| 1608 to 1647 | Form section | `patterns/FormSection/FormSection.css` |
| 1648 to 1725 | Filter chips | `patterns/FilterChips/FilterChips.css` |
| 1726 to 1967 | Avatar (and small neighbours) | `primitives/Avatar/Avatar.css` and per-neighbour files |
| 1968 to 3164 | Application shell | `features/shell/AppShell.css` (sidebar, bottom bar, top bar, create CTA), further split by sub-block |
| 3165 to 4123 | Page furniture (event list filters, list headers, sticky groups) | `features/events/EventFilters.css`, `EventsList.css`, `patterns/DateGroups/DateGroups.css` |
| 4124 to 4664 | Table (Command desktop) | `patterns/DataTable/DataTable.css` plus `EventsTable.css`, `ShiftsTable.css`, `HoverTip.css` (the hover tip lives inside this block) |
| 4665 to 4909 | Event detail (the record) | `features/events/EventDetail.css` |
| 4910 to 4964 | Empty state and skeletons | `primitives/EmptyState/EmptyState.css`, `primitives/Skeleton/Skeleton.css` |
| 4965 to 5318 | Login (portal stage) | `features/auth/Login.css` (page-level; moves with the sign-in page, not a component) |
| 5319 to 5529 | Toast and update notice | `primitives/Toast/Toast.css` (absorbs `heroui-toast.css`), `patterns/UpdateAvailableNotice/...css` |
| 5530 to 5641 | Dialog and bottom sheet | `primitives/Dialog/Dialog.css` (AlertDialog absorbs `heroui-alert-dialog.css`) |
| 5642 to 5688 | Checkbox row | `primitives/Checkbox/Checkbox.css`, `primitives/Toggle/Toggle.css` |
| 5689 to 6463 | Admin users | `features/admin/AdminUsers.css` and the segment bar and availability pieces |
| 6464 to 6703 | Fuel quarter workbook | `features/admin/FuelQuarterWorkbook.css` |
| 6704 to 6934 | Fuel usage period picker | `patterns/PeriodPicker/PeriodPicker.css` and `FuelUsagePanel.css` |
| 6935 to 7910 | Event form | `features/events/EventForm.css` |
| 7911 to 7984 | Profile lifetime stats | `features/profile/ProfileKmBreakdown.css` |
| 7985 to 8924 | Shift-lead cockpit | `features/events/Cockpit.css` (page-level) |
| 8925 to 8964 | Live track (unauthenticated beacon) | `features/shifts/LiveTrack.css` |
| 8965 to 9292 | Event media annex | `features/events/EventMediaGallery.css` |
| 9293 to 9633 | In-app feedback | `features/feedback/FeedbackFab.css` |
| 9634 to 10051 | Feedback board | `features/feedback/FeedbackBoard.css`, `BoardCardMenu.css` |
| 10052 to 10340 | Search | `features/search/Search.css` (results table, chips, people) |
| 10341 to 10440 | Event comments (העשרות) | `features/events/EventEnrichments.css` |

Some banners hold several components, and some components (the event form, the cockpit) are page-level. Those become feature-level CSS files first, and are split further only when a component is extracted.

### 3.2 How to move CSS without changing what users see

CSS order matters here: later rules win at equal specificity, and the file has many deliberate overrides ("beats `.event-form__grid` at 720px and up").

1. **Add a visual safety net first.** Before any CSS moves, add visual regression tests (section 7, PR 2) on the Storybook stories, in both themes and both viewports. Until that exists, only do the order-preserving steps below.
2. **Move in banner order, top to bottom,** so the relative order of the moved rules stays the same. Each new file is imported from `src/index.css` in the same sequence the sections had.
3. **One section per commit,** a pure cut and paste. No renames, no "while I am here" cleanups. A reviewer can check with `git diff --color-moved`.
4. **Prove the result is identical.** After each PR, build the production CSS and compare the concatenated, normalised output of the old and new files (same rules, same order). Script this once (`scripts/css-split-check.mjs`) and keep it for the whole migration. The Storybook screenshots are the second check.
5. **Only then move imports into components.** Each component imports its own `.css`. Because Vite emits CSS in import order, do this component by component and re-run the comparison. Cross-component overrides found on the way become explicit modifier classes, not source-order accidents.
6. **Keep class names unchanged** through the whole split. Renaming to a prefix convention (section 4) is a separate, later PR per component.
7. **Run `npm run contrast`** if any colour line is touched, and update `scripts/contrast-check.mjs` in the same PR.
8. Leave the 14 raw colour values and 4 physical `left`/`right` rules (section 5) where they are during the split; fix them in their own PR so that a visual change is never hidden inside a move.

## 4. Naming, props and token rules

### 4.1 Naming

- Component: PascalCase noun, one component per file, file name equals component name. A folder per design-system component (`Button/Button.tsx`).
- Class names: BEM-like, as today (`.btn`, `.btn--primary`, `.btn__icon`). The block name is the component name in kebab-case; new components follow that. Existing short names (`.btn`, `.avatar`) are kept as documented aliases.
- Stories: `Primitives/<Name>`, `Patterns/<Name>`, `Features/<Area>/<Name>`. The sidebar already follows this.
- Pure logic: `src/lib/<name>.ts` with `<name>.test.ts` next to it. Components keep decisions out.

### 4.2 Props

- Variants are a single string-union prop named `variant` (`'primary' | 'secondary' | 'ghost' | 'destructive'`). Sizes are `size` (`'sm' | 'md' | 'lg'`), and the size names map to the spec numbers in one place (for example `Avatar`: sm 28, md 32, lg 40, matching `06-components.md`).
- State is a boolean prop with the standard name: `disabled`, `loading` (plus `loadingLabel`), `invalid` or `error` (pick one; today forms mix both), `selected`, `readOnly`. Hover, focus and active are CSS only, never props.
- Spread the native attributes (`ButtonHTMLAttributes` style) onto the root element, and merge `className` last. A primitive never takes `style` for layout; layout belongs to its parent.
- Every field primitive takes the same trio: `label`, `hint` (or `note`), `error`. Today `TextField`, `SelectField`, `DateField`, `TimeField`, `TextAreaField` are close but not identical; align them.
- Copy is passed in by the caller. A primitive owns no Hebrew sentence except fixed spec words (for example the loading verb is the caller's `loadingLabel`).
- A primitive never fetches, never reads `AuthContext`, never reads `import.meta.env`. Data and permissions arrive as props, computed in `src/lib/`.
- Test only pure logic with vitest. Behaviour that needs a DOM is covered by Storybook interaction tests (section 7).

### 4.3 Tokens

- Components use **semantic tokens only** (`--surface-*`, `--text-*`, `--stroke-*`, `--accent*`, `--status-*`, `--space-*`, `--radius-*`, `--type-*`, `--duration-*`). Palette values never appear in component CSS.
- Every component must render in both `data-theme="field"` and `"command"`. A themed subtree owns its text colour.
- Logical properties only. `left`, `right`, `margin-left` and similar are forbidden in layout CSS (maps and images excepted).
- Stamps are for statuses only. The neutral tag (`.tag`) is for roles and categories.
- Mono values go through `monoClass()`.
- Add a lint step (a small script, like `contrast-check.mjs`) that fails on a raw hex, a raw palette variable, or a physical direction property in a component's CSS. Start it as a warning with an allow-list of today's violations, then tighten.

### 4.4 HeroUI usage rules

- Today HeroUI is used only for confirmations (`AlertDialog`) and toasts (`Toast`). Keep HeroUI **behind our own wrappers**: nobody outside `design-system/primitives/AlertDialog` and `.../Toast` imports `@heroui/*`.
- A wrapper fixes what the spec fixes: `AlertDialog` placement `auto`, size `md`, forced `dir="rtl"` and `lang="he"`, `status` from the allowed set. Callers pass only the status and the copy.
- Our wrappers move their override CSS next to them (the two `heroui-*.css` files) so the whole dependency is in one folder.
- Use HeroUI only where it gives accessibility behaviour we would otherwise rebuild (focus trap, portals, stacking toasts). Do not add HeroUI for plain styled elements; use our tokens.
- HeroUI overlays render in portals, so the theme and direction attributes must also exist on `document.documentElement` (the Storybook theme decorator does this).
- Revisit once: if a new HeroUI component is wanted, decide it in a PR with a short note in `docs/`, not ad hoc.

## 5. Gaps against `06-components.md` found while writing stories

These are findings, not fixes. Each one is a candidate for the "safe fixes" PR in the roadmap.

| # | Gap | Where | Suggested fix |
|---|---|---|---|
| 1 | `components.css` has 14 raw colour values: `#ef4444` and `#3b82f6` (service-card palette), `#fff`, `#000` in shadow and wash mixes, `var(--paper-0, #fff)` fallbacks. The spec says semantic tokens only. | `components.css` around lines 2413, 3230, 3503, 4714 to 4716, 6091 to 6108, 7286, 7781 | Add semantic tokens (for example `--status-info-fill`) or document the exception in `02-color.md`; remove the hex fallbacks. Update `contrast-check.mjs` if a pair changes. |
| 2 | Physical direction properties remain in layout CSS: `text-align: left` (line ~190, password reveal), and `right:` / `left: 50%` in the live-track block (lines ~8610, 8707, 8762). The spec forbids them. | `components.css` | Use `text-align: start`, `inset-inline-*`; keep an `LTR` exception only where the content is truly LTR (the password field). |
| 3 | `Skeleton` takes only `height` and `width`. The spec says shapes mirror the real component, with card and ledger-row skeletons. Today there are card, rows and list skeletons but no ledger-row skeleton for the detail screen. | `ui/Skeleton.tsx` | Add `LedgerRowSkeleton`, and a `variant` prop. |
| 4 | Inline alert is a bare `<p class="alert">`, not a component, so its tones and the "alert-on-tint" pairing are only learned by reading CSS. | `components.css` "Inline alert" | Extract `InlineAlert` with a `tone` prop and a story. |
| 5 | Several shared pieces have no entry in `06-components.md`: `HoverTip`, `OverflowMenu`, `PointerContextMenu`, `FilterChips`, `DateGroups`, `FormStickyFooter`, `StampWithNote`, `FilterPopover`, the segment bars. They exist and are used, but their anatomy and states are unwritten. | `ui/*`, `admin/*` | Add a section per piece to `06-components.md` when it is moved, with its states, so the story and the spec say the same thing. |
| 6 | Field primitives do not share one error and hint prop pair (section 4.2). | `TextField`, `SelectField`, `DateField`, `TimeField`, `TextAreaField` | Align the prop names and add an `invalid` story state to each. |
| 7 | The Dialog spec lists a drag handle on the mobile bottom sheet and a hover tip described as "Command overlay chrome". Both depend on real viewport and portal behaviour, so a story alone cannot prove them. | `ui/Dialog.tsx`, `HoverTip` | Cover with a visual test at the phone viewport (section 7). |
| 8 | The Toast spec has its colours in the doc (Command navy chrome in both themes) but the Toast story needs HeroUI's provider, so the "always navy in both themes" rule can only be confirmed by looking at it. | `ui/Toast.tsx` | Visual regression test in both themes. |
| 9 | Loading and disabled states exist on `Button` but are not uniformly offered by other controls (`Toggle`, `Checkbox`, `CounterStepper`, `OverflowMenu`). The spec says every interactive element has every state. | `ui/*` | Audit each primitive against the checklist in `00-how-to-use.md`, add missing states and a story for each. |
| 10 | Spec sizes and component sizes use different words (`28 / 32 / 40` in the spec, `sm / md / lg` in `Avatar`). Correct today, but only discoverable by reading CSS. | `ui/Avatar.tsx` | Document the mapping in the component and in `06-components.md`. |

## 6. Components that could not be isolated

Rule used: a component is **isolated** when it renders from props alone. Four kinds of coupling blocked that in the stories: (a) it talks to Supabase, (b) it reads the signed-in user, (c) it loads an outside SDK, (d) it needs Google Maps. For (a) and (b) the stories use the offline mock and a fake auth context. That works, but it hides the coupling, so each is listed here with the refactor that would remove it.

### 6.1 Not shown at all (the T12 exceptions list)

| Component | Why it cannot be shown | Proposed refactor |
|---|---|---|
| `shell/CobrowseSupport` | Loads the external cobrowse SDK script and opens a support session over the network. There is nothing to render without the SDK, and a fake would show a state that cannot happen. | Split into a **hook/service** in `src/lib/cobrowse.ts` (load SDK, start session, expose `status`) and a **presentational** consent dialog and badge that take `status`, `onAccept`, `onDecline` as props. Stories show the presentational part in every status. The SDK stays untested in Storybook, as it should. |

### 6.2 Shown only with the mock or a limited view

| Component | What limits it | Proposed refactor |
|---|---|---|
| `shell/AppShell` | Reads `AuthContext`, builds navigation per role, loads shell data, and mounts the Cobrowse consent. The story passes a placeholder page and shows responder and shift-lead navigation only. Admin and super-admin navigation needs data loaded by `App.tsx`. | Extract data fetching into a `useShellData()` hook in `lib/` and make `AppShell` a pure layout that takes `navItems`, `user`, `onNavigate`, `children`. Move "which items does this role see" into `lib/` (it largely is already) with a test per role. |
| `admin/FuelQuarterWorkbook` | Loads and saves quarter rows with Supabase directly; the story plants rows in the mock and every save fails. | Extract `useFuelQuarter(quarter)` returning `rows`, `status`, `save`, `lock`. The workbook becomes `FuelQuarterWorkbookView` with props, and shows save, lock and error states for real. |
| `events/JointEventLedgerRow` | Looks up the partner event itself (an RPC) and reads auth; the story overrides `supabase.rpc` per story to hand it a partner. | Pass the partner lookup result in as a prop (`partner`, `status`); the lookup becomes a hook used by the parent. The story's per-test RPC override disappears. |
| `shifts/NewShiftEventSheet` | Fetches event types from Supabase on open; the mock returns none, so the story shows only the hint and footer. | Pass `eventTypes` in as a prop (loaded by the page or a hook), so the form can be shown fully with a fixture list. |
| `DeleteAccountSection` | Calls the delete edge function and reads auth; the mock rejects the call, so only the confirmation steps and a failure message can be shown. | Take `onConfirmDelete(): Promise<void>` as a prop; the page wires it to `lib/deleteAccount.ts`. Stories can then show success and failure, and the real call stays out of the view. |
| `otp/OtpGate` | Sends and verifies codes through an edge function on mount; the story only reaches the error line. | Same split: `onSend` and `onVerify` props, with the edge function calls in `lib/`. |
| `map/OpsMapPanel`, `map/MapPinLegend`, `events/LocationPlacesField` | Need Google Maps (and Places), whose key allows port 5175 only. Storybook shows the "map unavailable" and no-key states. The live map, pins and address search cannot be shown. | Hide Maps behind a `MapProvider` / `PlacesProvider` interface in `lib/` with a fake implementation for stories (static tiles or a canvas stub), and keep the real one for the app. |
| `events/EventMediaGallery` | Upload, compression, plate scan and storage all happen inside the component. The stories show a gallery with sample photos but not uploads or scan results. | Move upload and scan into a hook (`useEventMedia`) and keep the gallery presentational. |
| `reports/ReportRunner` | Runs report queries itself; stories show limited states. | Hand it `run(params)` and `result` as props; the report logic already lives in `src/lib/reports/`. |
| `events/EventFilters` | Coupled to list state and the rule query; the story needs a host component that holds state. | Make it controlled (`value`, `onChange`) and keep the rule query in `lib/`. |

The pattern behind all rows is the same: **a component that fetches, reads auth, or loads an SDK is split into a hook (in `lib/`) and a view (props only)**. The view is what goes in the design system or the feature folder and gets stories; the hook is what gets unit tests. This is also what lets the `.storybook/mocks/supabase.ts` stub be deleted later.

## 7. Phased roadmap and pull request cuts

Each PR is safe to merge alone and ships no change to what users see on yahpz.com. Order matters: later PRs rely on the safety nets from earlier ones. Risk is the chance of an unnoticed visual or behaviour change.

| # | Pull request | What changes | Risk | Safe to merge alone because |
|---|---|---|---|---|
| 1 | **Path alias and import rules** | Add `@/` alias to Vite, TypeScript and Storybook. Add the architecture test (design system must not import features, pages or Supabase code), as a warning with today's violations allow-listed. | Low | No file moves; the alias is unused until later. |
| 2 | **Visual and interaction testing** | Add a visual-regression runner over the Storybook stories (both themes, phone and desktop) and Storybook interaction tests with the test runner; run in CI. Out of scope for the first Storybook pull requests on purpose. | Low | Test-only. Needs a decision on tool and where baselines are stored. |
| 3 | **CSS split check script** | Add `scripts/css-split-check.mjs` that proves the built CSS is identical (same rules, same order) before and after. | Low | Tooling only. |
| 4 | **Foundations move** | `git mv` `tokens.css`, `base.css`, `fonts.css` to `src/design-system/tokens/`; update imports and `.storybook` and `contrast-check.mjs` paths. | Low | Pure move; CSS-split check and `npm run contrast` prove it. |
| 5 | **Split `components.css`, top-level sections** | One commit per banner section (section 3.1), cut and paste into per-area files imported from `index.css` in the same order. | Medium | Order preserved and proven identical by the check script and the screenshots. Split in two or three PRs (primitives; shell and tables; features) if it is too large to review. |
| 6 | **Move Primitives** | `git mv` the 25 Primitives into `design-system/primitives/<Name>/`, add `index.ts` barrel, switch each component to import its own CSS, rewrite imports. Do it in batches of about 8. | Medium | Mechanical; type-check and story coverage catch every broken import. Stories keep their titles. |
| 7 | **Move Patterns** | Same for Patterns, including the ones that currently sit in feature folders. | Medium | Mechanical, same checks. |
| 8 | **Move Features into `src/features/<area>/`** | `git mv` per area, one PR per area (events, shifts, admin, shell, reports, search, map, others). Update the story coverage script's path rules and the exceptions list in the same PR. | Medium | Mechanical; one area at a time keeps each diff small. |
| 9 | **Safe fixes from section 5** | Tokenise the raw colours, replace the physical `left`/`right` rules, add the missing states and the `InlineAlert` and ledger skeleton. | Medium to high | These are real visual changes, each with a before/after screenshot and a contrast run. Kept apart from the moves on purpose. |
| 10 | **Prop and naming alignment** | Align field props (`label`, `hint`, `error`), variant and size names (section 4.2). Update every caller. | Medium | Type-checked; one primitive per commit. |
| 11 | **Isolation refactors (section 6)** | One PR per component: extract the hook, make the view props-only, replace the mock-based story with real states. Order: `DeleteAccountSection`, `OtpGate`, `NewShiftEventSheet`, `JointEventLedgerRow`, `FuelQuarterWorkbook`, `ReportRunner`, `EventFilters`, `EventMediaGallery`, `AppShell`, `CobrowseSupport`, maps. | Medium to high | Each is behaviour-preserving, with a vitest test for the new hook and the old behaviour covered by the story. `AppShell` and `CobrowseSupport` go last because they touch every screen and sign-in. |
| 12 | **Spec catch-up** | Add the missing sections to `06-components.md` (section 5, gap 5) and tighten the token lint from warning to error. | Low | Docs and lint only. |

### Phone-app impact

None expected. The Android and iPhone apps read the same Supabase tables, RPCs and edge functions, and this work is web UI structure only. The isolation refactors (PR 11) keep every call to Supabase and every edge function exactly as it is; they only change which file makes the call. If a later PR is ever tempted to rename or remove a table, RPC or edge function, stop: that needs a phone release first. `public/android/`, `public/ios/` and `docs/platform-parity.md` are not touched, because nothing users see changes.

### Open decisions for the team

1. Visual-regression tool and where baseline images live (PR 2).
2. Whether the `@/` alias is acceptable, or the team prefers relative imports with barrels (PR 1).
3. Whether `Patterns` should be a separate folder from `primitives` now, or merged until there are more than about 20 Patterns.
