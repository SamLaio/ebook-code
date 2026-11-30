export type UnsavedChoice = 'cancel' | 'discard' | 'save'
export function unsavedKey(key: string, modified = false, repeat = false): UnsavedChoice | undefined {
    if (modified || repeat) return
    if (key.toLowerCase() === 'y') return 'save'
    if (key.toLowerCase() === 'n') return 'discard'
    if (key === 'Escape') return 'cancel'
}
export async function proceedUnsaved(choice: UnsavedChoice, save: ()=> Promise<boolean>) {
    return choice === 'save' ? save() : choice === 'discard'
}
