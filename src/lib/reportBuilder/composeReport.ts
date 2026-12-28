import type { ChatTurn, ComposeRequest } from '../../../supabase/functions/_shared/reportCompose'
import type { ReportVocab } from '../../../supabase/functions/_shared/reportQueries'
import type { Report } from './report'
import { answerStage, readReportAnswer, replyOf } from './reportAnswer'
import { ReportError } from './reportError'

const REPAIR_STAGE = 'מתקן משהו שלא עבד'
const GAVE_UP = 'לא הצלחתי לבנות את זה הפעם, אז השארתי את הדוח כמו שהיה. נסו לנסח אחרת.'
// The repair quotes the answer that failed, and an empty quote is refused.
const EMPTY_ANSWER = '<reply></reply>'
const DEFAULT_REPLY = 'הדוח מוכן.'

/** What the manager sees while Claude works. */
export type ComposeProgress = { reply: string; stage: string }
/** A report drawn out of sight: ready to be shown, or what went wrong in words Claude can act on. */
export type Trial<Drawn> = { drawn: Drawn; problems: [] } | { drawn: null; problems: string[] }

type ComposeReportOptions<Drawn> = {
  request: string
  chat: ChatTurn[]
  current: Report | null
  vocab: ReportVocab
  ask: (request: ComposeRequest, onText: (answer: string) => void) => Promise<string>
  tryReport: (report: Report) => Promise<Trial<Drawn>>
  onProgress: (progress: ComposeProgress) => void
}

/**
 * One turn of the chat. A report that does not work is never shown: Claude hears once what failed
 * and answers again, and after that the report on screen stays. `drawn` is null when the answer
 * changes nothing, such as an answer to a question.
 */
export async function composeReport<Drawn>(options: ComposeReportOptions<Drawn>): Promise<{ reply: string; drawn: Drawn | null }> {
  const { request, chat, current, vocab, ask, tryReport, onProgress } = options
  const base = { request, chat, current: current && { data: JSON.stringify(current.data), page: current.page } }

  const readAndTry = async (answer: string) => {
    const { reply, report, problems } = readReportAnswer(answer, current, vocab)
    if (problems.length > 0) return { reply, drawn: null, problems }
    // Neither words nor a report: the answer did not keep to its form.
    if (!report) return { reply, drawn: null, problems: reply ? [] : ['התשובה ריקה: חסר reply'] }
    return { reply, ...(await tryReport({ ...report, asked: [...report.asked, request] })) }
  }

  const answer = await ask({ ...base, repair: null }, (text) => onProgress({ reply: replyOf(text), stage: answerStage(text) }))
  const first = await readAndTry(answer)
  if (first.problems.length === 0) return { reply: first.reply || DEFAULT_REPLY, drawn: first.drawn }

  onProgress({ reply: first.reply, stage: REPAIR_STAGE })
  const repaired = await ask({ ...base, repair: { answer: answer.trim() || EMPTY_ANSWER, problems: first.problems } }, (text) =>
    onProgress({ reply: replyOf(text), stage: REPAIR_STAGE }),
  )
  const second = await readAndTry(repaired)
  if (second.problems.length > 0) throw new ReportError(GAVE_UP)
  return { reply: second.reply || DEFAULT_REPLY, drawn: second.drawn }
}
