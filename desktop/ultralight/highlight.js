import { createHighlighterCore } from 'shiki/core';
import { createJavaScriptRegexEngine } from 'shiki/engine/javascript';
import html from 'shiki/langs/html.mjs';
import xml from 'shiki/langs/xml.mjs';
import css from 'shiki/langs/css.mjs';
import json from 'shiki/langs/json.mjs';
import javascript from 'shiki/langs/javascript.mjs';
import dracula from 'shiki/themes/dracula.mjs';

window.highlightSmoke = async () => {
    const highlighter = await createHighlighterCore({ engine: createJavaScriptRegexEngine(), langs: [html, xml, css, json, javascript], themes: [dracula] });
    const results = [];
    for (const [lang, source] of Object.entries({ html: '<p class="note">正體中文</p>', xml: '<item href="a.xhtml"/>', css: 'p { color: red; }', json: '{"name":"書籍"}', javascript: 'const title = "書籍";' })) {
        const tokens = highlighter.codeToTokens(source, { lang, theme: 'dracula' }).tokens.flat();
        results.push({ lang, pass: tokens.map(t => t.content).join('') === source && new Set(tokens.map(t => t.color)).size > 1 });
    }
    return results;
};
