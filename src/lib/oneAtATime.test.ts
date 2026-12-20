import { describe, expect, it } from 'vitest'
import { createOneAtATime } from './oneAtATime'

function pause(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

describe('createOneAtATime', () => {
  it('never runs two tasks at the same time and keeps the order', async () => {
    const run = createOneAtATime()
    const log: string[] = []
    let running = 0
    let mostAtOnce = 0
    const task = (name: string, ms: number) => async () => {
      running += 1
      mostAtOnce = Math.max(mostAtOnce, running)
      log.push(`start ${name}`)
      await pause(ms)
      log.push(`end ${name}`)
      running -= 1
      return name
    }
    const results = await Promise.all([run(task('a', 20)), run(task('b', 1)), run(task('c', 5))])
    expect(results).toEqual(['a', 'b', 'c'])
    expect(mostAtOnce).toBe(1)
    expect(log).toEqual(['start a', 'end a', 'start b', 'end b', 'start c', 'end c'])
  })

  it('keeps going after a task fails and still reports that failure', async () => {
    const run = createOneAtATime()
    const failing = run(async () => {
      throw new Error('out of memory')
    })
    const next = run(async () => 'ok')
    await expect(failing).rejects.toThrow('out of memory')
    await expect(next).resolves.toBe('ok')
  })

  it('runs a task started later, after the line was empty', async () => {
    const run = createOneAtATime()
    await run(async () => 1)
    await expect(run(async () => 2)).resolves.toBe(2)
  })
})
