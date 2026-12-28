import { validateReportData } from '../../../supabase/functions/_shared/reportQueries'
import type { ReportVocab } from '../../../supabase/functions/_shared/reportQueries'
import type { MissingQuery, Report } from './report'

const MAX_REPLY_CHARS = 800
const EDIT = /<edit>\s*<old>([\s\S]*?)<\/old>\s*<new>([\s\S]*?)<\/new>\s*<\/edit>/g
const EDIT_START = /<edit>/g

/** `report` is null when the answer changes nothing. `problems` say what could not be used, in words Claude can act on. */
export type ReportAnswer = { reply: string; report: Report | null; problems: string[] }

/** The text of one part of the answer, up to its last closing tag, or null when it is missing or cut. */
function partOf(answer: string, name: string): string | null {
  const start = answer.indexOf(`<${name}>`)
  const end = answer.lastIndexOf(`</${name}>`)
  return start < 0 || end < start ? null : answer.slice(start + name.length + 2, end)
}

function applyEdits(answer: string, page: string, problems: string[]): string {
  const edits = [...answer.matchAll(EDIT)]
  if (edits.length < (answer.match(EDIT_START) ?? []).length) problems.push('אחד מה-edit לא שלם')
  return edits.reduce((current, [, old, replacement]) => {
    const found = old ? current.split(old).length - 1 : 0
    if (found === 1) return current.replace(old, () => replacement)
    problems.push(`הקטע הזה ${found > 1 ? 'מופיע יותר מפעם אחת' : 'לא נמצא'} בדף: ${old.slice(0, 120)}`)
    return current
  }, page)
}

function readData(text: string, vocab: ReportVocab, problems: string[]): Report['data'] | null {
  try {
    const checked = validateReportData(JSON.parse(text.replace(/^\s*```(?:json)?|```\s*$/g, '')), vocab)
    problems.push(...checked.problems)
    return checked.data
  } catch {
    problems.push('ה-data אינו JSON תקין')
    return null
  }
}

/** What Claude has said to the manager so far, also while the answer is still being written. */
export function replyOf(answer: string): string {
  const [, afterStart = ''] = answer.split('<reply>')
  return afterStart.split('</reply>')[0].replace(/<[^>]*$/, '').trim().slice(0, MAX_REPLY_CHARS)
}

const STAGES = [['<edit>', 'משנה את הדוח'], ['<page>', 'מעצב את הדוח'], ['<data>', 'בוחר את הנתונים']] as const

/** Which part of the report Claude is writing now. */
export function answerStage(answer: string): string {
  return STAGES.find(([tag]) => answer.includes(tag))?.[1] ?? 'חושב'
}

/** Whether a page names a query, as in "fuel.0" or R.data.fuel. In "sum.fuel" it is a measure. */
const speaksOf = (page: string, id: string) => new RegExp(`(?:^|[^\\w.]|\\bdata\\??\\.)${id.replace(/\W/g, '\\$&')}(?!\\w)`).test(page)

/** Reads Claude's answer and applies it to the report on screen. */
export function readReportAnswer(answer: string, current: Report | null, vocab: ReportVocab): ReportAnswer {
  const problems: string[] = []
  const reply = replyOf(answer)
  // The code of the page may hold any text, so the data is looked for only before it and after it.
  const [beforePage] = answer.split('<page>')
  const pageEnd = answer.lastIndexOf('</page>')
  const outsidePage = beforePage + (pageEnd < 0 ? '' : answer.slice(pageEnd))
  const dataText = partOf(outsidePage, 'data')
  const wholePage = partOf(answer, 'page')
  if (outsidePage.includes('<data>') && dataText === null) problems.push('ה-data נקטע באמצע')
  if (answer.includes('<page>') && wholePage === null) problems.push('ה-page נקטע באמצע')

  const data = dataText === null ? (current?.data ?? null) : readData(dataText, vocab, problems)
  const page = (wholePage ?? applyEdits(answer, current?.page ?? '', problems)).trim()
  const isChanged = dataText !== null || page !== (current?.page ?? '')
  if (!isChanged || problems.length > 0) return { reply, report: null, problems }
  if (!page) return { reply, report: null, problems: ['חסר page'] }
  if (!data) return { reply, report: null, problems: ['חסר data'] }
  // A missing query is forgotten once Claude took it off the page, or wrote another by its name.
  const isTakenOff = (id: string) => speaksOf(current?.page ?? '', id) && !speaksOf(page, id)
  const isStillMissing = ({ id }: MissingQuery) => !isTakenOff(id) && !data.queries.some((query) => query.id === id)
  const missing = current?.missing?.filter(isStillMissing) ?? []
  return { reply, report: { data, page, asked: current?.asked ?? [], ...(missing.length > 0 && { missing }) }, problems }
}
