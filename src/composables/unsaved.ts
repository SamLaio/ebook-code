import { ref } from 'vue'
import { proceedUnsaved } from '../utils/unsaved'
import type { UnsavedChoice } from '../utils/unsaved'

export const unsavedVisible = ref(false)
let answer: ((choice: UnsavedChoice)=> void) | undefined
let pending: Promise<boolean> | undefined
let saveBook: ()=> Promise<boolean> = async() => false
export function registerBookSaver(save: ()=> Promise<boolean>) { saveBook = save }
export function answerUnsaved(choice: UnsavedChoice) { answer?.(choice) }
export function confirmUnsaved() {
    if (pending) return pending
    unsavedVisible.value = true
    pending = new Promise<UnsavedChoice>(resolve => { answer = resolve })
        .then(choice => {
            unsavedVisible.value = false

            return proceedUnsaved(choice, saveBook)
        })
        .finally(() => { pending = undefined; answer = undefined })

    return pending
}
