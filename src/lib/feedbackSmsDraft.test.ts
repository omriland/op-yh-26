import { describe, expect, it, vi } from 'vitest'
import {
  approvedSmsText,
  draftFeedbackSms,
  feedbackSmsContent,
  parseSmsTopic,
  smsDraftRequestBody,
  type FeedbackSmsSource,
} from '../../supabase/functions/_shared/feedbackSmsDraft.ts'
import { FEEDBACK_SMS_MAX as SERVER_SMS_MAX } from '../../supabase/functions/_shared/feedbackTreatedSms.ts'
import { FEEDBACK_SMS_MAX, feedbackSmsDraftFrom, feedbackSmsTextError } from './userFeedback'
import { glideOffset } from './useCardGlide'

const voiceNote: FeedbackSmsSource = {
  kind: 'suggestion',
  body: null,
  transcript: 'היי, אפשר לבחור את הכביש מרשימה?',
  fullName: 'דני כהן',
  hasAudio: true,
}

const answer = (topic: unknown, stop_reason = 'end_turn') => ({
  stop_reason,
  content: [{ type: 'text', text: JSON.stringify({ topic }) }],
})

describe('the SMS draft', () => {
  it('summarises what was said in a voice note, and names it in the SMS', async () => {
    const summarize = vi.fn(async () => 'בחירת כביש מרשימה')
    const draft = await draftFeedbackSms(voiceNote, summarize)
    expect(summarize).toHaveBeenCalledWith('היי, אפשר לבחור את הכביש מרשימה?')
    expect(draft).toEqual({
      source: 'ai',
      message: 'היי, דני,\nרק רצינו לעדכן שהפידבק שנתת על בחירת כביש מרשימה טופל\n"אבן דרך"',
    })
  })

  it('uses the plain wording when the summary fails or is unusable', async () => {
    for (const summarize of [async () => null, async () => Promise.reject(new Error('down'))]) {
      const draft = await draftFeedbackSms(voiceNote, summarize)
      expect(draft.source).toBe('template')
      expect(draft.message).toContain('על ההקלטה טופל')
    }
  })

  it('asks for no summary when there are no words', async () => {
    const summarize = vi.fn(async () => 'משהו')
    const draft = await draftFeedbackSms({ ...voiceNote, transcript: ' ' }, summarize)
    expect(summarize).not.toHaveBeenCalled()
    expect(draft.source).toBe('template')
  })

  it('reads both the note and the recording', () => {
    expect(feedbackSmsContent({ body: 'המפה', transcript: 'לא נטענת' })).toBe('המפה\n\nלא נטענת')
  })

  it('sends the words to the model as feedback, with its kind', () => {
    const [message] = smsDraftRequestBody('המפה לא נטענת', 'bug').messages
    expect(message.content).toBe('<feedback type="bug report">\nהמפה לא נטענת\n</feedback>')
  })
})

describe('parseSmsTopic', () => {
  it('cleans spaces, quotes and a closing full stop', () => {
    expect(parseSmsTopic(answer(' "סינון\n לפי שלוחה." '))).toBe('סינון לפי שלוחה')
  })

  it('rejects a refusal, a cut-off or unmatched answer, and anything that is not a brief phrase', () => {
    for (const reason of ['refusal', 'max_tokens', 'schema_enforcement_failed']) {
      expect(parseSmsTopic(answer('סינון', reason))).toBeNull()
    }
    for (const topic of ['', ' "" ', 7, null, 'א'.repeat(121)]) expect(parseSmsTopic(answer(topic))).toBeNull()
    expect(parseSmsTopic({ stop_reason: 'end_turn', content: [{ type: 'text', text: 'לא JSON' }] })).toBeNull()
    expect(parseSmsTopic({ stop_reason: 'end_turn', content: [{ type: 'text', text: 'null' }] })).toBeNull()
  })
})

describe('the approved text', () => {
  it('is sent as written, without outer spaces', () => {
    expect(approvedSmsText('  היי,\r\nטופל  ')).toBe('היי,\nטופל')
  })

  it('is refused when empty, too long or not text', () => {
    for (const raw of ['', ' \n ', undefined, 5, 'א'.repeat(SERVER_SMS_MAX + 1)]) expect(approvedSmsText(raw)).toBeNull()
  })

  it('has one limit on both sides, checked before sending', () => {
    expect(FEEDBACK_SMS_MAX).toBe(SERVER_SMS_MAX)
    expect(feedbackSmsTextError('א'.repeat(FEEDBACK_SMS_MAX))).toBeUndefined()
    expect(feedbackSmsTextError('א'.repeat(FEEDBACK_SMS_MAX + 1))).toContain('ארוכה מדי')
    expect(feedbackSmsTextError('  ')).toContain('יש לכתוב')
  })
})

describe('feedbackSmsDraftFrom', () => {
  const item = { author_name: 'דני כהן', body: 'המפה לא נטענת', audio_storage_path: null }

  it('passes on the server draft, and that there is no phone', () => {
    expect(feedbackSmsDraftFrom({ has_phone: true, message: 'שלום', source: 'ai' }, item)).toEqual({
      hasPhone: true,
      message: 'שלום',
      source: 'ai',
    })
    expect(feedbackSmsDraftFrom({ has_phone: false }, item)).toEqual({ hasPhone: false })
  })

  it('builds the plain wording when the server did not answer', () => {
    const draft = feedbackSmsDraftFrom(null, item)
    expect(draft).toMatchObject({ hasPhone: true, source: 'template' })
    expect(draft.hasPhone && draft.message).toContain('שהפידבק שנתת על המפה לא נטענת טופל')
  })
})

describe('glideOffset', () => {
  it('slides a moved card from its old place, and nothing else', () => {
    expect(glideOffset({ left: 100, top: 20 }, { left: 40, top: 50 })).toEqual({ x: 60, y: -30 })
    expect(glideOffset({ left: 100, top: 20 }, { left: 100.4, top: 20 })).toBeNull()
    expect(glideOffset(undefined, { left: 0, top: 0 })).toBeNull()
  })
})
