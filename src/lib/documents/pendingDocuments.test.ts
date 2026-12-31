import { beforeEach, describe, expect, it, vi } from 'vitest'
import { loadPendingDocuments, shouldBlockForDocuments } from './pendingDocuments'

const rpc = vi.hoisted(() => vi.fn())

vi.mock('../supabase', () => ({ supabase: { rpc } }))

const PENDING_RPC = 'pending_mandatory_documents'
const VIEW_AS_RPC = 'is_document_signing_view_as_caller'

const PENDING_MESSAGE = {
  id: '6f1c2a4e-9b7d-4c3a-8e21-0d5f7a9b1c2e',
  name: 'נוהל בטיחות',
  kind: 'message' as const,
  storage_path: null,
  body_text: 'קראתי ואני מאשר',
  is_mandatory: true,
  due_date: null,
  audience_kind: 'everyone' as const,
}

type RpcAnswer = { data: unknown; error: { message: string } | null }

const answer = (data: unknown): RpcAnswer => ({ data, error: null })
const failure = (): RpcAnswer => ({ data: null, error: { message: 'network error' } })

function answerRpcs(answers: { pending: RpcAnswer; viewAs: RpcAnswer }) {
  rpc.mockImplementation(async (name: string) => {
    if (name === PENDING_RPC) return answers.pending
    if (name === VIEW_AS_RPC) return answers.viewAs
    throw new Error(`unexpected rpc ${name}`)
  })
}

describe('shouldBlockForDocuments', () => {
  it('blocks while there is something left to sign', () => {
    expect(shouldBlockForDocuments([PENDING_MESSAGE])).toBe(true)
  })

  it('does not block when nothing is left to sign', () => {
    expect(shouldBlockForDocuments([])).toBe(false)
  })

  it('does not block when the list could not be loaded', () => {
    expect(shouldBlockForDocuments(null)).toBe(false)
  })
})

describe('loadPendingDocuments', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
  })

  it("returns the member's own unsigned mandatory items", async () => {
    answerRpcs({ pending: answer([PENDING_MESSAGE]), viewAs: answer(false) })

    expect(await loadPendingDocuments()).toEqual([PENDING_MESSAGE])
  })

  it('reports a failed load as unknown, which does not lock the member out', async () => {
    answerRpcs({ pending: failure(), viewAs: answer(false) })

    const pending = await loadPendingDocuments()

    expect(pending).toBeNull()
    expect(shouldBlockForDocuments(pending)).toBe(false)
  })

  it('lets a "view as" session through although the viewed member owes a signature', async () => {
    answerRpcs({ pending: answer([PENDING_MESSAGE]), viewAs: answer(true) })

    expect(shouldBlockForDocuments(await loadPendingDocuments())).toBe(false)
  })

  it('does not block when it cannot tell whether this is a "view as" session', async () => {
    answerRpcs({ pending: answer([PENDING_MESSAGE]), viewAs: failure() })

    expect(shouldBlockForDocuments(await loadPendingDocuments())).toBe(false)
  })
})
