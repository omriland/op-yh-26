import { describe, expect, it } from 'vitest'
import { createDialogStack } from './dialogStack'

describe('dialogStack', () => {
  it('lets only the last opened dialog answer the keyboard', () => {
    const stack = createDialogStack()
    const form = {}
    const signingGate = {}
    stack.add(form)
    expect(stack.isTop(form)).toBe(true)
    stack.add(signingGate)
    expect(stack.isTop(form)).toBe(false)
    expect(stack.isTop(signingGate)).toBe(true)
  })

  it('gives the keyboard back to the dialog below when the top one closes', () => {
    const stack = createDialogStack()
    const form = {}
    stack.add(form)
    const closeGate = stack.add({})
    closeGate()
    expect(stack.isTop(form)).toBe(true)
  })

  it('keeps the top dialog on top when one below it closes', () => {
    const stack = createDialogStack()
    const closeForm = stack.add({})
    const signingGate = {}
    stack.add(signingGate)
    closeForm()
    expect(stack.isTop(signingGate)).toBe(true)
  })
})
