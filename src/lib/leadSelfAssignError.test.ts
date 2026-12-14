import { describe, expect, it } from 'vitest'
import { LEAD_SELF_ASSIGN_FAILED, leadSelfAssignErrorText } from './leadSelfAssign'

describe('leadSelfAssignErrorText', () => {
  it('shows a Hebrew refusal from the database as is', () => {
    const refusal = 'אי אפשר להשתבץ ככונן באירוע שבוטל.'
    expect(leadSelfAssignErrorText(refusal)).toBe(refusal)
  })

  it('replaces a technical English error with the generic Hebrew text', () => {
    const technical =
      'Could not find the function public.lead_self_assign_as_responder(p_event_id, p_new_main_id) in the schema cache'
    expect(leadSelfAssignErrorText(technical)).toBe(LEAD_SELF_ASSIGN_FAILED)
  })
})
