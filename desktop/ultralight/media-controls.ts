const nativeMedia = ref<{ source: string, label: string, title: string }[]>([])
let mediaRevision = 0
async function loadNativeMedia() {
    const revision = ++mediaRevision
    nativeMedia.value = []
    if (!epub.dir || !preview.id) return
    try {
        const [text] = await invoke_get_text(preview.id, epub.dir)
        if (revision !== mediaRevision) return
        const doc = new DOMParser().parseFromString(text, 'application/xhtml+xml')
        if (doc.querySelector('parsererror')) return
        nativeMedia.value = Array.from(doc.querySelectorAll('audio,video')).flatMap((media, index) => {
            const src = media.getAttribute('src') || media.querySelector('source[src]')?.getAttribute('src')
            if (!src) return []
            const source = new URL(src, url.value).href
            return [{ source, label: `${media.localName === 'video' ? '影片' : '音訊'} ${index + 1}`, title: src }]
        })
    }
    catch (error) { notif_negative(`無法讀取影音預覽：${String(error)}`) }
}
function playNativeMedia(source: string) {
    try { Reflect.get(window, 'compatibility').previewMedia(source) }
    catch (error) { notif_negative(`無法播放影音：${String(error)}`) }
}
watch(url, loadNativeMedia, { immediate: true })
