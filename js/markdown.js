// 描述专用富文本/Markdown 渲染器（支持多字色、背景色、下划线、对齐、B站视频、站内中文名链接）
// + B 站专栏风格所见即所得（WYSIWYG）独立编辑器

const MD_SAFE_COLOR_RE = /^(#[0-9a-fA-F]{3}|#[0-9a-fA-F]{6}|red|orange|gold|green|teal|blue|purple|pink|gray|grey)$/;

function mdInline(raw, forEditor = false) {
    const codeTokens = [];
    let s = String(raw || '').replace(/`([^`\n]+)`/g, (_, code) => {
        const idx = codeTokens.length;
        codeTokens.push(`<code>${escapeHtml(code)}</code>`);
        return `\u0000CODE${idx}\u0000`;
    });

    s = escapeHtml(s);

    // 图片 ![alt](url)
    s = s.replace(/!\[([^\]]*)\]\((https?:\/\/[^\s)<>"]+)\)/g, (_, alt, url) => {
        const cleanUrl = url.replace(/&amp;/g, '&');
        return `<img class="md-img" src="${escapeHtml(cleanUrl)}" alt="${alt}" loading="lazy" referrerpolicy="no-referrer">`;
    });

    // 自定义链接 [label](url) 与裸露链接
    const linkRe = /\[([^\]]+)\]\(((?:https?:\/\/|#item\/)[^\s)<>"]+)\)|(https?:\/\/[^\s<>"']+)/g;
    s = s.replace(linkRe, (match, mdLabel, mdUrl, bareUrl) => {
        if (mdUrl) return renderLinkHtml(mdUrl, mdLabel);
        const decoded = bareUrl.replace(/&amp;/g, '&');
        const bili = parseBilibiliEmbed(decoded);
        if (bili) {
            if (forEditor) {
                return `<div class="md-bili-chip" contenteditable="false" data-bili-url="${escapeHtml(bili.webUrl)}">📺 B 站视频：${escapeHtml(bili.webUrl)}</div>`;
            }
            return `<div class="ip-video-card"><div class="ip-video-embed"><iframe src="${bili.embedSrc}" scrolling="no" frameborder="0" allowfullscreen="true" loading="lazy" referrerpolicy="no-referrer" sandbox="allow-top-navigation allow-same-origin allow-forms allow-scripts allow-popups"></iframe></div><div class="ip-video-bar"><span class="ip-video-label">📺 哔哩哔哩视频</span><button type="button" class="ip-video-open" data-bili-web="${escapeHtml(bili.webUrl)}" data-bili-app="${escapeHtml(bili.appUrl)}">前往 B 站观看 ↗</button></div></div>`;
        }
        return renderLinkHtml(bareUrl, '');
    });

    // 多字色与背景色
    s = s.replace(/\{color:([^}\s]+)\}([\s\S]*?)\{\/color\}/g, (m, color, inner) =>
        MD_SAFE_COLOR_RE.test(color) ? `<span style="color:${color}">${inner}</span>` : inner
    );
    s = s.replace(/\{bg:([^}\s]+)\}([\s\S]*?)\{\/bg\}/g, (m, bg, inner) =>
        MD_SAFE_COLOR_RE.test(bg) ? `<span style="background-color:${bg};padding:0 3px;border-radius:4px">${inner}</span>` : inner
    );
    s = s.replace(/&lt;span\s+style=&quot;color:\s*([^;&quot;\s]+);?&quot;&gt;([\s\S]*?)&lt;\/span&gt;/gi, (m, color, inner) =>
        MD_SAFE_COLOR_RE.test(color) ? `<span style="color:${color}">${inner}</span>` : inner
    );

    // 粗体 / 下划线 / 删除线 / 斜体
    s = s.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>');
    s = s.replace(/__([^_\n]+)__/g, '<u>$1</u>');
    s = s.replace(/~~([^~\n]+)~~/g, '<del>$1</del>');
    s = s.replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, '$1<em>$2</em>');

    s = s.replace(/\u0000CODE(\d+)\u0000/g, (_, idx) => codeTokens[Number(idx)] || '');
    return s;
}

function renderMarkdown(text, forEditor = false) {
    const lines = String(text || '').replace(/\r\n?/g, '\n').split('\n');
    const out = [];
    let i = 0;

    while (i < lines.length) {
        const line = lines[i];

        // 块级对齐 :::center 或 :::right
        const alignStart = /^:::\s*(center|right)\s*$/i.exec(line.trim());
        if (alignStart) {
            const dir = alignStart[1].toLowerCase();
            const inner = [];
            i++;
            while (i < lines.length && lines[i].trim() !== ':::') {
                inner.push(lines[i]);
                i++;
            }
            if (i < lines.length) i++;
            out.push(`<div class="md-align-${dir}" style="text-align:${dir}">${renderMarkdown(inner.join('\n'), forEditor)}</div>`);
            continue;
        }

        // 单行对齐 {center}...{/center} / {right}...{/right}
        const singleAlign = /^\{(center|right)\}([\s\S]*)\{\/\1\}$/i.exec(line.trim());
        if (singleAlign) {
            const dir = singleAlign[1].toLowerCase();
            out.push(`<div class="md-align-${dir}" style="text-align:${dir}"><p class="md-p">${mdInline(singleAlign[2], forEditor)}</p></div>`);
            i++;
            continue;
        }

        // 代码块
        if (/^```/.test(line.trim())) {
            const codeLines = [];
            i++;
            while (i < lines.length && !/^```/.test(lines[i].trim())) {
                codeLines.push(lines[i]);
                i++;
            }
            if (i < lines.length) i++;
            out.push(`<pre class="md-pre"><code>${escapeHtml(codeLines.join('\n'))}</code></pre>`);
            continue;
        }

        if (!line.trim()) { i++; continue; }

        if (/^\s*(?:---+|___+|\*\*\*+)\s*$/.test(line)) {
            out.push('<hr class="md-hr">');
            i++;
            continue;
        }

        const hm = /^(#{1,4})\s+(.+)$/.exec(line);
        if (hm) {
            const lvl = Math.min(4, hm[1].length);
            out.push(`<h${lvl} class="md-h md-h${lvl}">${mdInline(hm[2], forEditor)}</h${lvl}>`);
            i++;
            continue;
        }

        if (/^>\s?/.test(line)) {
            const qLines = [];
            while (i < lines.length && /^>\s?/.test(lines[i])) {
                qLines.push(lines[i].replace(/^>\s?/, ''));
                i++;
            }
            out.push(`<blockquote class="md-quote">${qLines.map(l => mdInline(l, forEditor)).join('<br>')}</blockquote>`);
            continue;
        }

        if (/^\s*[-*+]\s+/.test(line)) {
            const itemsHtml = [];
            while (i < lines.length && /^\s*[-*+]\s+/.test(lines[i])) {
                itemsHtml.push(`<li>${mdInline(lines[i].replace(/^\s*[-*+]\s+/, ''), forEditor)}</li>`);
                i++;
            }
            out.push(`<ul class="md-list">${itemsHtml.join('')}</ul>`);
            continue;
        }

        if (/^\s*\d+\.\s+/.test(line)) {
            const itemsHtml = [];
            while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
                itemsHtml.push(`<li>${mdInline(lines[i].replace(/^\s*\d+\.\s+/, ''), forEditor)}</li>`);
                i++;
            }
            out.push(`<ol class="md-list">${itemsHtml.join('')}</ol>`);
            continue;
        }

        const pLines = [];
        while (
            i < lines.length &&
            lines[i].trim() &&
            !/^```/.test(lines[i].trim()) &&
            !/^:::\s*(center|right)\s*$/i.test(lines[i].trim()) &&
            !/^\s*(?:---+|___+|\*\*\*+)\s*$/.test(lines[i]) &&
            !/^#{1,4}\s+/.test(lines[i]) &&
            !/^>\s?/.test(lines[i]) &&
            !/^\s*[-*+]\s+/.test(lines[i]) &&
            !/^\s*\d+\.\s+/.test(lines[i])
        ) {
            pLines.push(lines[i]);
            i++;
        }
        out.push(`<p class="md-p">${pLines.map(l => mdInline(l, forEditor)).join('<br>')}</p>`);
    }

    return out.join('');
}

// ==================== DOM → Markdown 序列化（所见即所得回填） ====================
function cssColorToHex(color) {
    if (!color) return '';
    const s = String(color).trim();
    if (/^#[0-9a-fA-F]{3,6}$/.test(s)) return s.toLowerCase();
    const m = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*([\d.]+))?\s*\)$/i.exec(s);
    if (!m) return '';
    if (m[4] !== undefined && Number(m[4]) === 0) return '';
    const hex = n => Number(n).toString(16).padStart(2, '0');
    return `#${hex(m[1])}${hex(m[2])}${hex(m[3])}`;
}

function serializeInline(node) {
    if (node.nodeType === 3) return node.nodeValue || '';
    if (node.nodeType !== 1) return '';
    const tag = node.tagName.toLowerCase();
    if (tag === 'br') return '\n';
    if (tag === 'img') {
        const src = node.getAttribute('src') || '';
        const alt = node.getAttribute('alt') || '图片';
        return src ? `![${alt}](${src})` : '';
    }
    if (node.dataset && node.dataset.biliUrl) {
        return node.dataset.biliUrl;
    }
    let inner = Array.from(node.childNodes).map(serializeInline).join('');
    if (tag === 'a') {
        const href = node.dataset.ipUrl || node.getAttribute('href') || '';
        if (!href) return inner;
        if (!inner || inner.trim() === href) return href;
        return `[${inner}](${href})`;
    }
    if (tag === 'code') return inner ? `\`${inner}\`` : '';
    if (tag === 'strong' || tag === 'b') return inner ? `**${inner}**` : '';
    if (tag === 'em' || tag === 'i') return inner ? `*${inner}*` : '';
    if (tag === 'u') return inner ? `__${inner}__` : '';
    if (tag === 'del' || tag === 's' || tag === 'strike') return inner ? `~~${inner}~~` : '';
    if (tag === 'font' || tag === 'span') {
        const color = cssColorToHex(node.style.color || node.getAttribute('color'));
        const bg = cssColorToHex(node.style.backgroundColor);
        if (color && inner) inner = `{color:${color}}${inner}{/color}`;
        if (bg && inner) inner = `{bg:${bg}}${inner}{/bg}`;
        return inner;
    }
    return inner;
}

function serializeBlock(node) {
    if (node.nodeType === 3) {
        const t = (node.nodeValue || '').trim();
        return t ? t : '';
    }
    if (node.nodeType !== 1) return '';
    const tag = node.tagName.toLowerCase();
    if (node.dataset && node.dataset.biliUrl) return node.dataset.biliUrl;
    if (tag === 'hr') return '---';
    if (tag === 'pre') return '```\n' + (node.textContent || '').replace(/\n$/, '') + '\n```';

    const align = (node.style && node.style.textAlign)
        || (node.classList.contains('md-align-center') ? 'center' : (node.classList.contains('md-align-right') ? 'right' : ''));
    const wrapAlign = (content) => {
        if (!content) return '';
        if (align === 'center' || align === 'right') return `:::${align}\n${content}\n:::`;
        return content;
    };

    if (/^h[1-4]$/.test(tag)) {
        const lvl = Number(tag[1]);
        const txt = Array.from(node.childNodes).map(serializeInline).join('').trim();
        return txt ? wrapAlign(`${'#'.repeat(lvl)} ${txt}`) : '';
    }
    if (tag === 'blockquote') {
        const txt = Array.from(node.childNodes).map(serializeInline).join('').trim();
        return txt ? txt.split('\n').map(l => `> ${l}`).join('\n') : '';
    }
    if (tag === 'ul') {
        const lines = Array.from(node.children).map(li => `- ${Array.from(li.childNodes).map(serializeInline).join('').trim()}`).filter(l => l !== '- ');
        return lines.join('\n');
    }
    if (tag === 'ol') {
        const lines = Array.from(node.children).map((li, idx) => `${idx + 1}. ${Array.from(li.childNodes).map(serializeInline).join('').trim()}`).filter(l => !/^\d+\.\s*$/.test(l));
        return lines.join('\n');
    }
    if (tag === 'div' && (node.classList.contains('md-align-center') || node.classList.contains('md-align-right'))) {
        const inner = Array.from(node.childNodes).map(serializeBlock).filter(Boolean).join('\n\n');
        return inner ? `:::${align}\n${inner}\n:::` : '';
    }
    const text = Array.from(node.childNodes).map(serializeInline).join('').replace(/\n+$/, '').trim();
    return wrapAlign(text);
}

function htmlToMarkdown(root) {
    return Array.from(root.childNodes)
        .map(serializeBlock)
        .filter(Boolean)
        .join('\n\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
}

// ==================== B 站专栏风格所见即所得编辑器 ====================
const WYSIWYG_TEXT_COLORS = [
    ['', '默认'],
    ['#595959', '深灰'],
    ['#999999', '浅灰'],
    ['#8e24aa', '紫色'],
    ['#e53935', '红色'],
    ['#fb8c00', '橙色'],
    ['#2e7d32', '绿色'],
    ['#1e88e5', '蓝色']
];
const WYSIWYG_BG_COLORS = [
    ['', '无背景'],
    ['#cfefff', '淡蓝'],
    ['#fff0b3', '淡黄'],
    ['#ffd6e7', '淡粉'],
    ['#d9f7be', '淡绿'],
    ['#ffe0c2', '淡橙']
];

let mdSavedRange = null;
let mdActiveDrawer = '';

function saveMdSelection() {
    const editor = document.getElementById('mdWysiwyg');
    const sel = window.getSelection();
    if (!editor || !sel || !sel.rangeCount) return;
    const range = sel.getRangeAt(0);
    if (editor.contains(range.commonAncestorContainer)) {
        mdSavedRange = range.cloneRange();
    }
}

function restoreMdSelection() {
    const editor = document.getElementById('mdWysiwyg');
    if (!editor) return;
    editor.focus();
    if (!mdSavedRange) return;
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(mdSavedRange);
}

function updateMdWordCount() {
    const editor = document.getElementById('mdWysiwyg');
    const countEl = document.getElementById('mdEditorCount');
    if (!editor || !countEl) return;
    const len = (editor.innerText || '').replace(/\n/g, '').length;
    countEl.textContent = `${len} / 10000`;
}

function setMdDrawer(name) {
    const modal = document.getElementById('mdEditorModal');
    mdActiveDrawer = mdActiveDrawer === name ? '' : name;
    modal.querySelectorAll('[data-md-drawer]').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.mdDrawer === mdActiveDrawer);
    });
    modal.querySelectorAll('.bili-drawer').forEach(panel => {
        panel.classList.toggle('show', panel.dataset.drawerPanel === mdActiveDrawer);
    });
}

function openMarkdownEditor() {
    const src = document.getElementById('editDetailDesc');
    const editor = document.getElementById('mdWysiwyg');
    const modal = document.getElementById('mdEditorModal');
    if (!src || !editor || !modal) return;
    const raw = (src.value || '').trim();
    editor.innerHTML = raw ? renderMarkdown(raw, true) : '';
    mdSavedRange = null;
    mdActiveDrawer = '';
    setMdDrawer('');
    updateMdWordCount();
    modal.classList.add('show');
    setTimeout(() => editor.focus(), 60);
}

function closeMarkdownEditor(apply) {
    const modal = document.getElementById('mdEditorModal');
    if (apply) {
        const src = document.getElementById('editDetailDesc');
        const editor = document.getElementById('mdWysiwyg');
        if (src && editor) src.value = htmlToMarkdown(editor);
    }
    modal.classList.remove('show');
}

function execMdCmd(cmd, value = null) {
    restoreMdSelection();
    document.execCommand(cmd, false, value);
    saveMdSelection();
    updateMdWordCount();
}

function insertHtmlAtCursor(html) {
    restoreMdSelection();
    document.execCommand('insertHTML', false, html);
    saveMdSelection();
    updateMdWordCount();
}

function setupMarkdownEditorEvents() {
    const openBtn = document.getElementById('openMdEditorBtn');
    if (openBtn) openBtn.addEventListener('click', openMarkdownEditor);

    const modal = document.getElementById('mdEditorModal');
    const editor = document.getElementById('mdWysiwyg');
    if (!modal || !editor) return;

    // 渲染文字颜色和背景颜色面板（手机端抽屉 + 电脑端顶部栏）
    const textColorsEl = document.getElementById('mdTextColors');
    if (textColorsEl) {
        textColorsEl.innerHTML = WYSIWYG_TEXT_COLORS.map(([hex, name]) =>
            `<button type="button" class="bili-chip bili-color-a" data-md-fg="${hex}" title="${name}" style="color:${hex || 'var(--text-main)'}">A</button>`
        ).join('');
    }
    const bgColorsEl = document.getElementById('mdBgColors');
    if (bgColorsEl) {
        bgColorsEl.innerHTML = WYSIWYG_BG_COLORS.map(([hex, name]) =>
            `<button type="button" class="bili-chip bili-bg-chip" data-md-bg="${hex}" title="${name}">${hex ? `<span style="background:${hex}"></span>` : '<span class="none-slash">/</span>'}</button>`
        ).join('');
    }
    const desktopFg = document.getElementById('mdDesktopFg');
    if (desktopFg) {
        desktopFg.innerHTML = WYSIWYG_TEXT_COLORS.map(([hex, name]) =>
            `<button type="button" class="bili-dt-dot" data-md-fg="${hex}" title="字色：${name}" style="background:${hex || 'var(--text-main)'}"></button>`
        ).join('');
    }
    const desktopBg = document.getElementById('mdDesktopBg');
    if (desktopBg) {
        desktopBg.innerHTML = WYSIWYG_BG_COLORS.map(([hex, name]) =>
            `<button type="button" class="bili-dt-dot${hex ? '' : ' none'}" data-md-bg="${hex}" title="背景：${name}" style="${hex ? `background:${hex}` : ''}">${hex ? '' : '/'}</button>`
        ).join('');
    }

    editor.addEventListener('input', updateMdWordCount);
    editor.addEventListener('keyup', saveMdSelection);
    editor.addEventListener('mouseup', saveMdSelection);
    editor.addEventListener('touchend', saveMdSelection);

    // 粘贴纯文本，避免带入乱七八糟的外站样式
    editor.addEventListener('paste', (e) => {
        e.preventDefault();
        const text = (e.clipboardData || window.clipboardData).getData('text/plain');
        if (!text) return;
        const bili = parseBilibiliEmbed(text.trim());
        if (bili) {
            insertHtmlAtCursor(`<div class="md-bili-chip" contenteditable="false" data-bili-url="${escapeHtml(bili.webUrl)}">📺 B 站视频：${escapeHtml(bili.webUrl)}</div><p><br></p>`);
        } else {
            document.execCommand('insertText', false, text);
        }
        updateMdWordCount();
    });

    // 防止点击工具栏时抢走编辑器选区焦点
    modal.querySelectorAll('.bili-bottom, .bili-desktop-bar').forEach(bar => {
        bar.addEventListener('mousedown', (e) => {
            if (e.target.closest('button')) e.preventDefault();
        });
    });

    document.getElementById('mdEditorCancelBtn').addEventListener('click', () => closeMarkdownEditor(false));
    document.getElementById('mdEditorSaveBtn').addEventListener('click', () => closeMarkdownEditor(true));

    modal.addEventListener('click', (e) => {
        const drawerBtn = e.target.closest('[data-md-drawer]');
        if (drawerBtn) { setMdDrawer(drawerBtn.dataset.mdDrawer); return; }

        const fgBtn = e.target.closest('[data-md-fg]');
        if (fgBtn) {
            const hex = fgBtn.dataset.mdFg;
            execMdCmd(hex ? 'foreColor' : 'removeFormat', hex || null);
            return;
        }
        const bgBtn = e.target.closest('[data-md-bg]');
        if (bgBtn) {
            const hex = bgBtn.dataset.mdBg;
            execMdCmd('hiliteColor', hex || 'transparent');
            return;
        }

        const cmdBtn = e.target.closest('[data-md-cmd]');
        if (!cmdBtn) return;
        const cmd = cmdBtn.dataset.mdCmd;
        switch (cmd) {
            case 'h1': execMdCmd('formatBlock', 'H1'); break;
            case 'h2': execMdCmd('formatBlock', 'H2'); break;
            case 'h3': execMdCmd('formatBlock', 'H3'); break;
            case 'p': execMdCmd('formatBlock', 'P'); break;
            case 'bold': execMdCmd('bold'); break;
            case 'italic': execMdCmd('italic'); break;
            case 'underline': execMdCmd('underline'); break;
            case 'strike': execMdCmd('strikeThrough'); break;
            case 'clear': execMdCmd('removeFormat'); break;
            case 'left': execMdCmd('justifyLeft'); break;
            case 'center': execMdCmd('justifyCenter'); break;
            case 'right': execMdCmd('justifyRight'); break;
            case 'ul': execMdCmd('insertUnorderedList'); break;
            case 'ol': execMdCmd('insertOrderedList'); break;
            case 'quote': execMdCmd('formatBlock', 'BLOCKQUOTE'); break;
            case 'hr': insertHtmlAtCursor('<hr class="md-hr"><p><br></p>'); break;
            case 'undo': execMdCmd('undo'); break;
            case 'redo': execMdCmd('redo'); break;
            case 'img': {
                saveMdSelection();
                const url = prompt('请输入图片链接（https://...）：');
                if (url && /^https?:\/\//i.test(url.trim())) {
                    insertHtmlAtCursor(`<img class="md-img" src="${escapeHtml(url.trim())}" alt="图片"><p><br></p>`);
                }
                break;
            }
            case 'link': {
                saveMdSelection();
                const text = prompt('请输入显示的超链接文字：', (window.getSelection() || '').toString() || '点击查看');
                if (!text) return;
                const url = prompt('请输入链接地址（支持站内链接或 https://...）：');
                if (url && url.trim()) {
                    insertHtmlAtCursor(`<a class="ip-custom-link" href="${escapeHtml(url.trim())}" data-ip-url="${escapeHtml(url.trim())}">${escapeHtml(text.trim())}</a>`);
                }
                break;
            }
            case 'bili': {
                saveMdSelection();
                const url = prompt('请输入 B 站视频链接（https://www.bilibili.com/video/BV...）：');
                if (!url) return;
                const bili = parseBilibiliEmbed(url.trim());
                if (!bili) { showToast('未识别到有效的 B 站视频链接'); return; }
                insertHtmlAtCursor(`<div class="md-bili-chip" contenteditable="false" data-bili-url="${escapeHtml(bili.webUrl)}">📺 B 站视频：${escapeHtml(bili.webUrl)}</div><p><br></p>`);
                break;
            }
        }
    });
}
