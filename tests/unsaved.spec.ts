import { expect, it, vi } from 'vitest'
import { proceedUnsaved, unsavedKey } from '../src/utils/unsaved'

it('saves only for Y, discards for N and preserves the book on cancel or save failure', async() => {
    const save = vi.fn(async() => true)
    expect(await proceedUnsaved('save', save)).toBe(true)
    expect(save).toHaveBeenCalledOnce()
    save.mockResolvedValue(false)
    expect(await proceedUnsaved('save', save)).toBe(false)
    expect(await proceedUnsaved('discard', save)).toBe(true)
    expect(await proceedUnsaved('cancel', save)).toBe(false)
    expect(save).toHaveBeenCalledTimes(2)
})
it('recognizes unmodified Y/N/Escape without accepting held or modified shortcuts', () => {
    expect(unsavedKey('y')).toBe('save')
    expect(unsavedKey('N')).toBe('discard')
    expect(unsavedKey('Escape')).toBe('cancel')
    expect(unsavedKey('y', true)).toBeUndefined()
    expect(unsavedKey('n', false, true)).toBeUndefined()
})
