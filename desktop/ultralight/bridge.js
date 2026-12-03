// 只注入受信任的主介面。EPUB 預覽使用另一個來源，不能存取這個原生 API。
let serial = 1;
const callbacks = new Map(), events = new Map(), pending = new Map();
// 主介面使用隨機 loopback 埠；將既有 localStorage 偏好設定保存到固定的可攜目錄。
let preferences = Object.create(null), preferencesWritable = true;
try { Object.assign(preferences, JSON.parse(nativeHost.preferencesRead())); }
catch (error) { preferencesWritable = false; nativeHost.record(JSON.stringify({ test: 'preferences-read', pass: false, detail: String(error) })); }
const storage = {
    get length() { return Object.keys(preferences).length; },
    key(index) { return Object.keys(preferences)[index] ?? null; },
    getItem(key) { return Object.hasOwn(preferences, String(key)) ? preferences[String(key)] : null; },
    setItem(key, value) { preferences[String(key)] = String(value); if (preferencesWritable) nativeHost.preferencesWrite(JSON.stringify(preferences)); },
    removeItem(key) { delete preferences[String(key)]; if (preferencesWritable) nativeHost.preferencesWrite(JSON.stringify(preferences)); },
    clear() { preferences = Object.create(null); if (preferencesWritable) nativeHost.preferencesWrite('{}'); },
};
Object.defineProperty(window, 'localStorage', { configurable: true, get: () => storage });
window.__compatEmit = (event, payload) => {
    let emitted = false;
    for (const item of events.values()) if (item.event === event) {
        emitted = true;
        window['_' + item.handler]?.({ event, id: item.id, payload });
    }
    return emitted;
};
window.__compatDrop = paths => window.__compatEmit('tauri://drop', { paths });
window.__compatResolve = response => {
    if (response.backendClosed) {
        for (const p of pending.values()) p.reject(Error('Rust 後端已停止；未儲存內容仍留在編輯器，請保留文字後重新啟動程式。'));
        pending.clear(); return;
    }
    const p = pending.get(response.id);
    if (!p) return;
    pending.delete(response.id);
    if (!response.ok) { p.reject(Error(response.error)); return; }
    const result = response.result;
    if (result.event) window.__compatEmit(result.event, result.payload);
    if (result.event?.endsWith('error')) p.reject(Error(String(result.payload)));
    else p.resolve(result.event ? result.payload : result.data);
};
function backend(command, args) {
    return new Promise((resolve, reject) => {
        const id = serial++;
        // 儲存／批次修改不能在後端仍執行時提前回報失敗；斷線另由宿主明確通知。
        pending.set(id, { resolve, reject });
        try { nativeHost.request(JSON.stringify({ id, command, args })); }
        catch (e) { pending.delete(id); reject(e); }
    });
}
let previewPort = 0;
const encodePath = path => path.replace(/\\/g, '/').split('/').map(encodeURIComponent).join('/');
window.__TAURI_EVENT_PLUGIN_INTERNALS__ = { unregisterListener: (_event, id) => events.delete(id) };
window.__TAURI_INTERNALS__ = {
    metadata: { currentWindow: { label: 'main' }, currentWebview: { label: 'main', windowLabel: 'main' } },
    transformCallback(callback, once = false) {
        const id = serial++;
        window['_' + id] = value => { if (once) { delete window['_' + id]; callbacks.delete(id); } callback(value); };
        callbacks.set(id, callback); return id;
    },
    convertFileSrc(path) {
        const work = nativeHost.workRoot.replace(/\\/g, '/') + '/';
        const normalized = path.replace(/\\/g, '/');
        if (!normalized.toLowerCase().startsWith(work.toLowerCase())) throw Error('預覽來源超出工作目錄');
        return `http://127.0.0.1:${previewPort}/static/${encodePath(normalized.slice(work.length))}`;
    },
    async invoke(command, args = {}) {
        nativeHost.record(JSON.stringify({ test: 'ipc-command', command }));
        if (command === 'plugin:event|listen') { const id = serial++; events.set(id, { ...args, id }); return id; }
        if (command === 'plugin:event|unlisten') { events.delete(args.eventId); return; }
        if (command === 'plugin:event|emit' || command === 'plugin:event|emit_to') { window.__compatEmit(args.event, args.payload); return; }
        if (command === 'plugin:app|version') return nativeHost.version;
        if (command.startsWith('plugin:window|')) {
            const action = command.split('|')[1];
            return nativeHost.windowAction(action);
        }
        if (command.startsWith('plugin:window-state|')) return;
        // 實驗版不接正式更新服務，避免測試過程替換成正式程式。
        if (command === 'plugin:updater|check') return { available: false };
        if (command === 'plugin:dialog|open' || command === 'plugin:dialog|save') {
            const options = args.options || {};
            const result = JSON.parse(nativeHost.dialog(command.endsWith('|save') ? 'save' : 'open', options.defaultPath || '', Boolean(options.multiple)));
            nativeHost.record(JSON.stringify({ test: 'dialog-result', kind: command, type: typeof result, selected: result !== null }));
            if (command.endsWith('|open') && result !== null) {
                const file = path => ({ path, name: path.replace(/\\/g, '/').split('/').pop() });
                return Array.isArray(result) ? result.map(file) : file(result);
            }
            return result;
        }
        if (command.startsWith('plugin:dialog|')) return nativeHost.message(String(args.message || ''), !command.endsWith('|message'));
        const value = await backend(command, args);
        if (command === 'get_port') { previewPort = value; window.__compatEmit('port', value); }
        return value;
    },
};

// Monaco 使用 Clipboard API；原生引擎本身的 Ctrl+C/V 仍由 AppCore 處理。
class NativeClipboardItem {
    constructor(items) { this.items = items; this.types = Object.keys(items); }
    async getType(type) { if (!(type in this.items)) throw Error('不支援的剪貼簿類型'); return this.items[type]; }
    static supports(type) { return type === 'text/plain' || type === 'text/html'; }
}
if (!window.ClipboardItem) window.ClipboardItem = NativeClipboardItem;
const clipboard = {
    async writeText(text) { nativeHost.clipboardWrite(String(text), ''); },
    async readText() { return nativeHost.clipboardRead(); },
    async write(items) {
        if (items.length !== 1) throw Error('剪貼簿一次須提供一份文字／HTML 資料');
        const item = items[0];
        const text = item.types.includes('text/plain') ? await (await item.getType('text/plain')).text() : '';
        const html = item.types.includes('text/html') ? await (await item.getType('text/html')).text() : '';
        if (!item.types.some(t => t === 'text/plain' || t === 'text/html')) throw Error('不支援的剪貼簿格式');
        nativeHost.clipboardWrite(text, html);
    },
    async read() { return [new ClipboardItem({ 'text/plain': new Blob([nativeHost.clipboardRead()], { type: 'text/plain' }) })]; },
};
Object.defineProperty(navigator, 'clipboard', { configurable: true, value: clipboard });

function mediaPath(source) {
    const url = new URL(source, location.href);
    if (url.origin !== `http://127.0.0.1:${previewPort}` || !url.pathname.startsWith('/static/')) throw Error('只允許播放目前工作副本的影音');
    const path = decodeURIComponent(url.pathname.slice(8));
    if (path.split('/').some(p => p === '..' || p === '.') || path.includes('\\') || path.includes(':')) throw Error('無效的影音路徑');
    return nativeHost.workRoot + '/' + path;
}
function previewMedia(source) { return nativeHost.mediaOpen(mediaPath(source)); }
window.addEventListener('message', e => {
    if (e.origin !== `http://127.0.0.1:${previewPort}` || e.data?.type !== 'ebook-native-media') return;
    try { previewMedia(e.data.source); } catch (error) { nativeHost.message(String(error), false); }
});
function bindMedia() {
    for (const media of document.querySelectorAll('audio,video')) {
        if (media.dataset.nativePreview) continue;
        media.dataset.nativePreview = '1';
        const button = document.createElement('button');
        button.className = 'q-btn q-btn-item q-btn--standard';
        button.textContent = media.localName === 'video' ? '播放影片（原生預覽）' : '播放音訊（原生預覽）';
        button.addEventListener('click', () => { try { previewMedia(media.currentSrc || media.src); } catch (e) { nativeHost.message(String(e), false); } });
        media.after(button);
    }
}
addEventListener('DOMContentLoaded', () => {
    bindMedia();new MutationObserver(bindMedia).observe(document.body, { childList: true, subtree: true });
    document.title = `Ebook Code v${nativeHost.version} — Ultralight`;
});
addEventListener('error', e => nativeHost.record(JSON.stringify({ test: 'javascript-error', pass: false, detail: e.message })));
addEventListener('unhandledrejection', e => nativeHost.record(JSON.stringify({ test: 'promise-error', pass: false, detail: String(e.reason) })));
window.compatibility = { backend, previewMedia };
