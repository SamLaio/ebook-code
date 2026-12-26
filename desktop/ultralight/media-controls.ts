const nativeMedia = ref<{ source: string, label: string, title: string }[]>([])
const previewFrame = shallowRef<{ revision: number, src: string, chapter?: Document }>()
const preparing = ref(false)
let mediaRevision = 0

async function loadVerticalPreview() {
    const frame = previewFrame.value
    if (!frame || frame.revision !== mediaRevision || !frame.chapter) return
    const target = $iframe.value?.contentDocument
    if (!target || target.URL !== location.origin + frame.src || target.head.querySelector('base')) return
    let corrected = false
    try {
        corrected = await renderVerticalPreview(target, frame.chapter, new URL(url.value))
    }
    catch (error) {
        if (frame.revision === mediaRevision) notif_negative(`無法判斷排版，已使用原預覽：${String(error)}`)
    }
    if (frame.revision !== mediaRevision) return
    if (!corrected) previewFrame.value = { revision: frame.revision, src: url.value }
    preparing.value = false
}

async function loadNativeMedia() {
    const revision = ++mediaRevision
    nativeMedia.value = []
    if (!epub.dir || !preview.id) {
        previewFrame.value = undefined
        preparing.value = false

        return
    }
    let chapter: Document | undefined
    try {
        const [text] = await invoke_get_text(preview.id.split('#')[0], epub.dir)
        if (revision !== mediaRevision) return
        const doc = new DOMParser().parseFromString(text, 'application/xhtml+xml')
        if (doc.querySelector('parsererror')) return
        if (doc.querySelector('link[rel~="stylesheet"], style, [style]')) chapter = doc
        nativeMedia.value = Array.from(doc.querySelectorAll('audio,video')).flatMap((media, index) => {
            const src = media.getAttribute('src') || media.querySelector('source[src]')?.getAttribute('src')
            if (!src) return []
            const source = new URL(src, url.value).href

            return [{ source, label: `${media.localName === 'video' ? '影片' : '音訊'} ${index + 1}`, title: src }]
        })
    }
    catch (error) {
        if (revision === mediaRevision) notif_negative(`無法讀取預覽：${String(error)}`)
    }
    finally {
        if (revision === mediaRevision) {
            preparing.value = !!chapter
            previewFrame.value = { revision, src: chapter ? `/vertical-preview.html?${revision}` : url.value, chapter }
        }
    }
}
function playNativeMedia(source: string) {
    try { Reflect.get(window, 'compatibility').previewMedia(source) }
    catch (error) { notif_negative(`無法播放影音：${String(error)}`) }
}
watch(url, loadNativeMedia, { immediate: true })
