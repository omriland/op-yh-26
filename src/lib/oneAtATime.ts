/**
 * A line for heavy work: tasks run one after another, never together. Opening
 * several big photos at once is what runs a phone browser out of memory.
 */
export function createOneAtATime(): <T>(task: () => Promise<T>) => Promise<T> {
  let tail: Promise<unknown> = Promise.resolve()
  return <T>(task: () => Promise<T>): Promise<T> => {
    const result = tail.then(task)
    tail = result.catch(() => undefined)
    return result
  }
}
