/**
 * One request in the reports chat: what the browser may send, and how Claude reads it.
 * Shared with the browser's types and tests, so it holds no Deno code.
 */
import { WEEKDAY_LABELS } from './reportCatalog.ts'

/** The model is one setting. Compared on 2026-12-28: Haiku was wrong in 4 of 15 reports, Sonnet in none. */
export const REPORT_MODEL = 'claude-sonnet-5-6'
export const REPORT_EFFORT = 'medium'
export const REPORT_MAX_TOKENS = 20_000

export const REPORT_REQUESTS_PER_MINUTE = 6
/** All managers together. About 4 cents a request, so this stops near 60 dollars. */
export const REPORT_REQUESTS_PER_MONTH = 1500

export const MAX_REQUEST_CHARS = 2000
const MAX_CHAT_TURNS = 12
const MAX_TURN_CHARS = 2000
const MAX_PAGE_CHARS = 200_000
const MAX_DATA_CHARS = 60_000
const MAX_PROBLEMS = 6
const MAX_PROBLEM_CHARS = 300

export type ChatTurn = { role: 'user' | 'assistant'; text: string }
export type ComposeRequest = {
  request: string
  /** What was said before, oldest first, without the code of older versions. */
  chat: ChatTurn[]
  /** The report on screen: its data as JSON text, and its page. */
  current: { data: string; page: string } | null
  /** Set when the last answer did not work: the answer and what went wrong with it. */
  repair: { answer: string; problems: string[] } | null
}
export type ComposeError = 'invalid_body' | 'too_long'

/** One line of the streamed answer. The last line has `stop` or `error`. */
export type ComposeLine = { text: string } | { stop: 'complete' | 'cut' | 'refused' } | { error: string }

type Fields = Record<string, unknown>
const isFields = (value: unknown): value is Fields => Boolean(value) && typeof value === 'object' && !Array.isArray(value)

function readChat(raw: unknown): ChatTurn[] {
  if (!Array.isArray(raw)) return []
  const turns = raw.slice(-MAX_CHAT_TURNS).flatMap((turn): ChatTurn[] => {
    if (!isFields(turn) || typeof turn.text !== 'string' || !turn.text.trim()) return []
    if (turn.role !== 'user' && turn.role !== 'assistant') return []
    return [{ role: turn.role, text: turn.text.trim().slice(0, MAX_TURN_CHARS) }]
  })
  // Claude reads a conversation that a person begins.
  const firstAsk = turns.findIndex((turn) => turn.role === 'user')
  return firstAsk < 0 ? [] : turns.slice(firstAsk)
}

export function readComposeRequest(raw: unknown): ComposeRequest | { error: ComposeError } {
  if (!isFields(raw) || typeof raw.request !== 'string' || !raw.request.trim()) return { error: 'invalid_body' }
  if (raw.request.length > MAX_REQUEST_CHARS) return { error: 'too_long' }
  let current: ComposeRequest['current'] = null
  if (isFields(raw.current)) {
    const { data, page } = raw.current
    if (typeof data !== 'string' || typeof page !== 'string') return { error: 'invalid_body' }
    if (data.length > MAX_DATA_CHARS || page.length > MAX_PAGE_CHARS) return { error: 'too_long' }
    current = { data, page }
  }
  let repair: ComposeRequest['repair'] = null
  if (isFields(raw.repair)) {
    const { answer, problems } = raw.repair
    if (typeof answer !== 'string' || !answer || !Array.isArray(problems)) return { error: 'invalid_body' }
    if (answer.length > MAX_PAGE_CHARS + MAX_DATA_CHARS) return { error: 'too_long' }
    repair = { answer, problems: problems.slice(0, MAX_PROBLEMS).map((problem) => String(problem).slice(0, MAX_PROBLEM_CHARS)) }
  }
  return { request: raw.request.trim(), chat: readChat(raw.chat), current, repair }
}

function weekdayName(day: string): string {
  const weekday = String(new Date(`${day}T00:00:00Z`).getUTCDay()) as keyof typeof WEEKDAY_LABELS
  return WEEKDAY_LABELS[weekday]
}

export type ModelMessage = { role: 'user' | 'assistant'; content: string }

/** The conversation after the fixed rules: what was said, the report as it is now, and the request. */
export function buildReportMessages({ request, chat, current, repair }: ComposeRequest, today: string): ModelMessage[] {
  const now = `היום: ${today}, יום ${weekdayName(today)}.`
  const report = current ? `הדוח הקיים:\n<data>${current.data}</data>\n<page>${current.page}</page>` : 'אין עדיין דוח.'
  const messages: ModelMessage[] = [
    ...chat.map(({ role, text }): ModelMessage => ({ role, content: role === 'assistant' ? `<reply>${text}</reply>` : text })),
    { role: 'user', content: `${now}\n${report}\n\nבקשת המנהל:\n${request}` },
  ]
  if (!repair) return messages
  return [
    ...messages,
    { role: 'assistant', content: repair.answer },
    {
      role: 'user',
      content: `התשובה לא עבדה:\n- ${repair.problems.join('\n- ')}\n\nהחזר את התשובה כולה מחדש, מתוקנת, עם <reply>, <data> ו-<page> מלאים. ב-reply כתוב מה עשית לבקשת המנהל, ואל תזכיר את התקלה.`,
    },
  ]
}
