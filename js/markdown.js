// 描述专用 Markdown 渲染器（支持多字色、B站视频内嵌、站内中文名链接）与独立 Markdown 编辑器

// 允许的安全颜色：#RGB / #RRGGBB 或常用安全色名
const MD_SAFE_COLOR_RE = /^(#[0-9a-fA-F]{3}|#[0-9a-fA-F]{6}|red|orange|gold|green|teal|blue|purple|pink|gray|grey)$/;

function mdInline(raw) {
    // 1. 先提取行内代码，避免内部被再次解析
    const codeTokens = [];
    let s = String(raw || '').replace(/`([^`\n]+)`/g, (_, code) => {
        const idx = codeTokens.length;
        codeTokens.push(`<code>${escapeHtml(code)}</code>`);
        return `\u0000CODE${idx}\u0000`;
    });

    // 2. 转义 HTML 后处理内联语法
    s = escapeHtml(s);

    // 3. 图片 ![alt](url)
    s = s.replace(/!\[([^\]]*)\]\((https?:\/\/[^\s)<>"]+)\)/g, (_, alt, url) => {
        const cleanUrl = url.replace(/&amp;/g, '&');
        return `<img class="md-img" src="${escapeHtml(cleanUrl)}" alt="${alt}" loading="lazy" referrerpolicy="no-referrer">`;
    });

    // 4. 自定义链接 [label](url) 与裸露链接（复用 item-page.js 的 renderLinkHtml / parseBilibiliEmbed）
    const linkRe = /\[([^\]]+)\]\(((?:https?:\/\/|#item\/)[^\s)<>"]+)\)|(https?:\/\/[^\s<>"']+)/g;
    s = s.replace(linkRe, (match, mdLabel, mdUrl, bareUrl) => {
        if (mdUrl) return renderLinkHtml(mdUrl, mdLabel);
        const decoded = bareUrl.replace(/&amp;/g, '&');
        const bili = parseBilibiliEmbed(decoded);
        if (bili) {
            return `<div class="ip-video-card"><div class="ip-video-embed"><iframe src="${bili.embedSrc}" scrolling="no" frameborder="0" allowfullscreen="true" loading="lazy" referrerpolicy="no-referrer" sandbox="allow-top-navigation allow-same-origin allow-forms allow-scripts allow-popups"></iframe></div><div class="ip-video-bar"><span class="ip-video-label">📺 哔哩哔哩视频</span><button type="button" class="ip-video-open" data-bili-web="${escapeHtml(bili.webUrl)}" data-bili-app="${escapeHtml(bili.appUrl)}">前往 B 站观看 ↗</button></div></div>`;
        }
        return renderLinkHtml(bareUrl, '');
    });

    // 5. 多字色：{color:#hex}文字{/color} 或 <span style="color:#hex">文字</span>（已被 escapeHtml 转义）
    s = s.replace(/\{color:([^}\s]+)\}([\s\S]*?)\{\/color\}/g, (m, color, inner) => {
        return MD_SAFE_COLOR_RE.test(color) ? `<span style="color:${color}">${inner}</span>` : inner;
    });
    s = s.replace(/&lt;span\s+style=&quot;color:\s*([^;&quot;\s]+);?&quot;&gt;([\s\S]*?)&lt;\/span&gt;/gi, (m, color, inner) => {
        return MD_SAFE_COLOR_RE.test(color) ? `<span style="color:${color}">${inner}</span>` : inner;
    });

    // 6. 粗体 / 斜体 / 删除线
    s = s.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>');
    s = s.replace(/~~([^~\n]+)~~/g, '<del>$1</del>');
    s = s.replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, '$1<em>$2</em>');

    // 7. 还原行内代码
    s = s.replace(/\u0000CODE(\d+)\u0000/g, (_, idx) => codeTokens[Number(idx)] || '');
    return s;
}

function renderMarkdown(text) {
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
            out.push(`<div class="md-align-${dir}">${renderMarkdown(inner.join('\n'))}</div>`);
            continue;
        }

        // 单行对齐 {center}文字{/center} 或 {right}文字{/right}
        const singleAlign = /^\{(center|right)\}([\s\S]*)\{\/\1\}$/i.exec(line.trim());
        if (singleAlign) {
            const dir = singleAlign[1].toLowerCase();
            out.push(`<div class="md-align-${dir}"><p class="md-p">${mdInline(singleAlign[2])}</p></div>`);
            i++;
            continue;
        }

        // 代码块 ```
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

        // 空行
        if (!line.trim()) { i++; continue; }

        // 分割线
        if (/^\s*(?:---+|___+|\*\*\*+)\s*$/.test(line)) {
            out.push('<hr class="md-hr">');
            i++;
            continue;
        }

        // 标题 # ~ ####
        const hm = /^(#{1,4})\s+(.+)$/.exec(line);
        if (hm) {
            const lvl = Math.min(4, hm[1].length);
            out.push(`<h${lvl + 1} class="md-h md-h${lvl}">${mdInline(hm[2])}</h${lvl + 1}>`);
            i++;
            continue;
        }

        // 引用 >
        if (/^>\s?/.test(line)) {
            const qLines = [];
            while (i < lines.length && /^>\s?/.test(lines[i])) {
                qLines.push(lines[i].replace(/^>\s?/, ''));
                i++;
            }
            out.push(`<blockquote class="md-quote">${qLines.map(mdInline).join('<br>')}</blockquote>`);
            continue;
        }

        // 无序列表
        if (/^\s*[-*+]\s+/.test(line)) {
            const itemsHtml = [];
            while (i < lines.length && /^\s*[-*+]\s+/.test(lines[i])) {
                itemsHtml.push(`<li>${mdInline(lines[i].replace(/^\s*[-*+]\s+/, ''))}</li>`);
                i++;
            }
            out.push(`<ul class="md-list">${itemsHtml.join('')}</ul>`);
            continue;
        }

        // 有序列表
        if (/^\s*\d+\.\s+/.test(line)) {
            const itemsHtml = [];
            while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
                itemsHtml.push(`<li>${mdInline(lines[i].replace(/^\s*\d+\.\s+/, ''))}</li>`);
                i++;
            }
            out.push(`<ol class="md-list">${itemsHtml.join('')}</ol>`);
            continue;
        }

        // 普通段落（连续非特殊行合并，保留单换行）
        const pLines = [];
        while (
            i < lines.length &&
            lines[i].trim() &&
            !/^```/.test(lines[i].trim()) &&
            !/^\s*(?:---+|___+|\*\*\*+)\s*$/.test(lines[i]) &&
            !/^#{1,4}\s+/.test(lines[i]) &&
            !/^>\s?/.test(lines[i]) &&
            !/^\s*[-*+]\s+/.test(lines[i]) &&
            !/^\s*\d+\.\s+/.test(lines[i])
        ) {
            pLines.push(lines[i]);
            i++;
        }
        out.push(`<p class="md-p">${pLines.map(mdInline).join('<br>')}</p>`);
    }

    return out.join('');
}

// ==================== 独立 Markdown 编辑器 ====================
const MD_PALETTE = [
    ['#e53935', '红色'],
    ['#fb8c00', '橙色'],
    ['#d4a017', '金色'],
    ['#2e7d32', '绿色'],
    ['#00897b', '青色'],
    ['#1e88e5', '蓝色'],
    ['#8e24aa', '紫色'],
    ['#d81b60', '粉色']
];

function setMarkdownEditorMode(mode) {
    const modal = document.getElementById('mdEditorModal');
    if (!modal) return;
    modal.dataset.mdMode = mode;
    modal.querySelectorAll('[data-md-tab]').forEach(b => b.classList.toggle('active', b.dataset.mdTab === mode));
    if (mode !== 'edit') updateMarkdownPreview();
}

function openMarkdownEditor() {
    const src = document.getElementById('editDetailDesc');
    const ta = document.getElementById('mdEditorInput');
    if (!src || !ta) return;
    ta.value = src.value || '';
    const modal = document.getElementById('mdEditorModal');
    const defaultMode = window.innerWidth <= 760 ? 'edit' : 'split';
    setMarkdownEditorMode(defaultMode);
    updateMarkdownPreview();
    modal.classList.add('show');
    setTimeout(() => ta.focus(), 60);
}

function closeMarkdownEditor(apply) {
    const modal = document.getElementById('mdEditorModal');
    if (apply) {
        const src = document.getElementById('editDetailDesc');
        const ta = document.getElementById('mdEditorInput');
        if (src && ta) src.value = ta.value;
    }
    modal.classList.remove('show');
}

function updateMarkdownPreview() {
    const ta = document.getElementById('mdEditorInput');
    const preview = document.getElementById('mdEditorPreview');
    const countEl = document.getElementById('mdEditorCount');
    if (!ta || !preview) return;
    const val = ta.value;
    if (countEl) countEl.textContent = `${val.length} / 10000`;
    preview.innerHTML = val.trim()
        ? renderMarkdown(val)
        : '<div class="md-preview-empty">右侧实时预览区域，开始输入 Markdown 内容吧～</div>';
}

function mdWrapSelection(before, after, placeholder) {
    const ta = document.getElementById('mdEditorInput');
    if (!ta) return;
    const start = ta.selectionStart;
    const end = ta.selectionEnd;
    const selected = ta.value.slice(start, end) || placeholder;
    const inserted = before + selected + after;
    ta.value = ta.value.slice(0, start) + inserted + ta.value.slice(end);
    const selStart = start + before.length;
    ta.focus();
    ta.setSelectionRange(selStart, selStart + selected.length);
    updateMarkdownPreview();
}

function mdPrefixLines(prefix, placeholder) {
    const ta = document.getElementById('mdEditorInput');
    if (!ta) return;
    const start = ta.selectionStart;
    const end = ta.selectionEnd;
    const selected = ta.value.slice(start, end) || placeholder;
    const replaced = selected.split('\n').map(l => prefix + l).join('\n');
    ta.value = ta.value.slice(0, start) + replaced + ta.value.slice(end);
    ta.focus();
    ta.setSelectionRange(start, start + replaced.length);
    updateMarkdownPreview();
}

function setupMarkdownEditorEvents() {
    const openBtn = document.getElementById('openMdEditorBtn');
    if (openBtn) openBtn.addEventListener('click', openMarkdownEditor);

    const modal = document.getElementById('mdEditorModal');
    if (!modal) return;

    // 渲染多字色快捷色板
    const paletteEl = document.getElementById('mdColorPalette');
    if (paletteEl) {
        paletteEl.innerHTML = MD_PALETTE.map(([hex, name]) =>
            `<button type="button" class="md-color-dot" data-md-color="${hex}" title="${name} (${hex})" style="background:${hex}" aria-label="${name}"></button>`
        ).join('') + '<input type="color" id="mdCustomColor" class="md-color-picker" value="#e53935" title="自定义文字颜色">';
    }

    const ta = document.getElementById('mdEditorInput');
    ta.addEventListener('input', updateMarkdownPreview);

    const customColor = document.getElementById('mdCustomColor');
    if (customColor) {
        customColor.addEventListener('change', () => {
            mdWrapSelection(`{color:${customColor.value}}`, '{/color}', '彩色文字');
        });
    }

    document.getElementById('mdEditorCancelBtn').addEventListener('click', () => closeMarkdownEditor(false));
    document.getElementById('mdEditorSaveBtn').addEventListener('click', () => closeMarkdownEditor(true));

    modal.addEventListener('click', (e) => {
        const tab = e.target.closest('[data-md-tab]');
        if (tab) {
            setMarkdownEditorMode(tab.dataset.mdTab);
            return;
        }
        const colorBtn = e.target.closest('[data-md-color]');
        if (colorBtn) {
            mdWrapSelection(`{color:${colorBtn.dataset.mdColor}}`, '{/color}', '彩色文字');
            return;
        }
        const tool = e.target.closest('[data-md-tool]');
        if (!tool) return;
        switch (tool.dataset.mdTool) {
            case 'h2': mdPrefixLines('## ', '二级标题'); break;
            case 'h3': mdPrefixLines('### ', '三级标题'); break;
            case 'bold': mdWrapSelection('**', '**', '加粗文字'); break;
            case 'italic': mdWrapSelection('*', '*', '斜体文字'); break;
            case 'strike': mdWrapSelection('~~', '~~', '删除线'); break;
            case 'code': mdWrapSelection('`', '`', '代码'); break;
            case 'quote': mdPrefixLines('> ', '引用内容'); break;
            case 'ul': mdPrefixLines('- ', '列表项'); break;
            case 'ol': mdPrefixLines('1. ', '列表项'); break;
            case 'center': mdWrapSelection('\n:::center\n', '\n:::\n', '居中内容'); break;
            case 'right': mdWrapSelection('\n:::right\n', '\n:::\n', '右对齐内容'); break;
            case 'hr': mdWrapSelection('\n---\n', '', ''); break;
            case 'link': mdWrapSelection('[', '](https://example.com)', '链接文字'); break;
            case 'img': mdWrapSelection('![', '](https://example.com/image.png)', '图片说明'); break;
            case 'bili': mdWrapSelection('\n', '\n', 'https://www.bilibili.com/video/BV...'); break;
        }
    });
}
