import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
let dialog = '"D:/test/book.epub"', clipboard = '', rich = '', played = '', preferences = '{}';
const context = { window: {}, navigator: {}, Blob, URL, Map, Error, Object, Boolean, String, Array, JSON, encodeURIComponent, decodeURIComponent, setTimeout, clearTimeout, addEventListener() {}, location: { href: 'http://127.0.0.1:9000/index.html' } };
context.window.addEventListener = () => {};
context.nativeHost = {
    root: 'D:/test', workRoot: 'D:/test/work', version: '1.0.0', record() {}, dialog() { return dialog; },
    preferencesRead() { return preferences; }, preferencesWrite(value) { preferences = value; },
    clipboardWrite(text, html) { clipboard = text; rich = html; }, clipboardRead() { return clipboard; },
    mediaOpen(path) { played = path; return true; },
    request(line) { const r = JSON.parse(line); context.window.__compatResolve({ id: r.id, ok: true, result: { data: r.command === 'get_port' ? 8123 : null } }); },
};
vm.createContext(context);
vm.runInContext(readFileSync(new URL('./bridge.js', import.meta.url), 'utf8'), context);
context.ClipboardItem = context.window.ClipboardItem;
const api = context.window.__TAURI_INTERNALS__;
assert.equal(await api.invoke('plugin:app|version'),'1.0.0');
context.window.localStorage.setItem('theme','dracula');
assert.equal(JSON.parse(preferences).theme,'dracula');
assert.equal(context.window.localStorage.getItem('theme'),'dracula');
context.window.localStorage.removeItem('theme');assert.equal(context.window.localStorage.getItem('theme'),null);
assert.equal((await api.invoke('plugin:dialog|open')).path, 'D:/test/book.epub');
dialog = '["D:/test/a.png","D:/test/b.ttf"]';
assert.equal((await api.invoke('plugin:dialog|open', { options: { multiple: true } }))[1].name, 'b.ttf');
dialog = 'null';assert.equal(await api.invoke('plugin:dialog|open'), null);
dialog = '"D:/test/out.epub"';assert.equal(await api.invoke('plugin:dialog|save'), 'D:/test/out.epub');
await context.navigator.clipboard.writeText('正體中文 🦊');assert.equal(await context.navigator.clipboard.readText(), '正體中文 🦊');
await context.navigator.clipboard.write([new context.ClipboardItem({ 'text/plain': new Blob(['文字']), 'text/html': new Blob(['<b>文字</b>']) })]);
assert.equal(clipboard, '文字');assert.equal(rich, '<b>文字</b>');
let emittedPort=0;
const portHandler=api.transformCallback(event=>{emittedPort=event.payload;});
await api.invoke('plugin:event|listen',{event:'port',handler:portHandler});
await api.invoke('get_port');
assert.equal(emittedPort,8123,'預覽啟動必須收到既有 port 事件');
assert.equal(api.convertFileSrc('D:/test/work/book/圖.png'), 'http://127.0.0.1:8123/static/book/%E5%9C%96.png');
assert.throws(() => api.convertFileSrc('C:/private/book.epub'));
assert.throws(() => context.window.compatibility.previewMedia('https://example.com/video.mp4'));
context.window.compatibility.previewMedia('http://127.0.0.1:8123/static/book/video.mp4');
assert.equal(played, 'D:/test/work/book/video.mp4');
// 以既有前端接收器及開檔保護流程驗證原生拖曳入口，避免兩端事件名稱再度失配。
const loadTs = path => {
    const exports = {};
    vm.runInNewContext(ts.transpileModule(readFileSync(new URL(path, import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, { exports });
    return exports;
};
const { listenEpubDrop } = loadTs('../../src/utils/native-drop.ts');
const { createEpubDropHandler, createEpubOpener } = loadTs('../../src/utils/open-epub.ts');
let dirty = false, confirmed = 0, allow = false, opened = [], multiple = 0, inFlight;
const guardedOpen = createEpubOpener({
    isDirty: () => dirty, isBusy: () => false,
    confirm: async () => { confirmed++; return allow; },
    open: async path => { opened.push(path); return true; }, opened: () => { dirty = false; }, busy() {},
});
const handleDrop = createEpubDropHandler({ hover() {}, open: guardedOpen, multiple: () => { multiple++; } });
await listenEpubDrop(async (event, fn) => {
    const handler = api.transformCallback(fn);
    const id = await api.invoke('plugin:event|listen', { event, handler });
    return () => api.invoke('plugin:event|unlisten', { eventId: id });
}, payload => { inFlight = handleDrop(payload); });
context.window.__compatDrop(['D:/書籍/拖曳甲.epub']); await inFlight;
assert.deepEqual(opened, ['D:/書籍/拖曳甲.epub']); assert.equal(confirmed, 0);
dirty = true;
context.window.__compatDrop(['D:/書籍/拖曳乙.epub']); await inFlight;
assert.equal(confirmed, 1); assert.equal(opened.length, 1); assert.equal(dirty, true);
allow = true;
context.window.__compatDrop(['D:/書籍/拖曳乙.epub']); await inFlight;
assert.equal(opened.length, 2); assert.equal(dirty, false);
context.window.__compatDrop(['D:/notes.txt']); await inFlight; assert.equal(opened.length, 2);
context.window.__compatDrop(['D:/one.epub','D:/two.epub']); await inFlight; assert.equal(multiple, 1);
const timers=[];
context.setTimeout=callback=>{timers.push(callback);return timers.length;};
let waitingRequest,finished=false;
context.nativeHost.request=line=>{waitingRequest=JSON.parse(line);};
const slowSave=api.invoke('save_epub').then(()=>{finished=true;},error=>{finished=error;});
for(const callback of timers)callback();
await Promise.resolve();await Promise.resolve();
assert.equal(finished,false,'長時間儲存仍需等待後端完成，不可讓 UI 提前回報失敗');
context.window.__compatResolve({id:waitingRequest.id,ok:true,result:{data:true}});
await slowSave;assert.equal(finished,true);
console.log('對話框契約、剪貼簿與影音來源邊界測試通過');
console.log('原生拖曳開檔、未儲存取消／繼續及多檔案保護測試通過');
