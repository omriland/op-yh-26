import { describe, expect, it, vi } from 'vitest'
import { createNoteSaver } from './noteSaver'

describe('createNoteSaver', () => {
  it('saves nothing when the viewer wrote nothing, even after another manager changed the note', async () => {
    const save = vi.fn(async () => true)
    const saver = createNoteSaver({ saved: '', text: '', save })
    expect(saver.accept('הערה של סער')).toBe(true)
    expect(await saver.flush()).toBe(true)
    expect(save).not.toHaveBeenCalled()
  })

  it('keeps words being written when another note arrives', async () => {
    const save = vi.fn(async () => true)
    const saver = createNoteSaver({ saved: '', text: '', save })
    saver.write('שלי')
    expect(saver.accept('של סער')).toBe(false)
    await saver.flush()
    expect(save).toHaveBeenCalledWith('שלי')
  })

  it('sends one request at a time and ends with the latest words', async () => {
    const answers: ((ok: boolean) => void)[] = []
    const save = vi.fn((_text: string) => new Promise<boolean>((resolve) => answers.push(resolve)))
    const saver = createNoteSaver({ saved: '', text: '', save })
    saver.write('א')
    const first = saver.flush()
    saver.write('אב')
    const second = saver.flush()
    expect(save).toHaveBeenCalledTimes(1)
    answers[0](true)
    await vi.waitFor(() => expect(save).toHaveBeenCalledTimes(2))
    answers[1](true)
    expect(await Promise.all([first, second])).toEqual([true, true])
    expect(save.mock.calls.map(([text]) => text)).toEqual(['א', 'אב'])
    expect(saver.isDirty()).toBe(false)
  })

  it('reports a failed save and tries the same words again next time', async () => {
    const save = vi.fn(async () => true).mockResolvedValueOnce(false)
    const saver = createNoteSaver({ saved: 'ישן', text: 'ישן', save })
    saver.write('חדש')
    expect(await saver.flush()).toBe(false)
    expect(saver.isDirty()).toBe(true)
    expect(await saver.flush()).toBe(true)
  })
})
