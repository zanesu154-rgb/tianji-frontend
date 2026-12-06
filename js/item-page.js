// 资源详情页与路由辅助

// ==================== 资源详情页 ====================
const DEFAULT_TITLE = document.title;
const CATEGORY_EMOJI = { addon: '🧩', texture: '🎨', shader: '✨', map: '🗺️' };
const STATUS_LABELS = { todo: '待汉化', doing: '汉化中', done: '已汉化' };
let currentItemId = null;
let itemPageImages = [];
let itemPageImageIdx = 0;
let itemPageRenderToken = 0;

function itemShareUrl(id) {
    return location.origin + location.pathname + '#item/' + encodeURIComponent(id);
}

// 分享链接：GitHub Pages 上为每个资源生成的静态分享页 s/<id>.html
// （QQ 会拦截 railway.app 域名的链接，所以分享页放在网站自己的域名下）
// 页面里有该资源的标题/简介/封面，聊天软件据此生成卡片；打开后自动跳到详情页。
// 新资源的分享页要等下次部署才生成，在此之前链接由 404.html 兜底跳到详情页。
function itemPreviewUrl(item) {
    const base = location.origin + location.pathname.replace(/[^/]*$/, '');
    return item.status === STATUS.DONE
        ? `${base}s/${encodeURIComponent(item.id)}.html`
        : itemShareUrl(item.id);   // 未上架的只有管理员能看，不生成分享页
}

// 秒级时间戳 → YYYY/MM/DD
function fmtDate(sec) {
    if (!sec) return '';
    const d = new Date(Number(sec) * 1000);
    return `${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(2, '0')}`;
}

// 识别 B 站视频链接（支持 BV / av 及分P参数），返回播放器地址与跳转信息
function parseBilibiliEmbed(rawUrl) {
    let parsed;
    try { parsed = new URL(rawUrl); } catch (e) { return null; }
    if (!/(^|\.)bilibili\.com$/i.test(parsed.hostname)) return null;
    const bv = /\/video\/(BV[0-9A-Za-z]+)/i.exec(parsed.pathname);
    const av = !bv ? /\/video\/av(\d+)/i.exec(parsed.pathname) : null;
    if (!bv && !av) return null;
    const p = Math.max(1, parseInt(parsed.searchParams.get('p') || '1', 10) || 1);
    const idParam = bv ? `bvid=${encodeURIComponent(bv[1])}` : `aid=${encodeURIComponent(av[1])}`;
    const vid = bv ? bv[1] : `av${av[1]}`;
    const webUrl = `https://www.bilibili.com/video/${vid}${p > 1 ? `?p=${p}` : ''}`;
    const appUrl = bv ? `bilibili://video/${bv[1]}` : `bilibili://video/${av[1]}`;
    return {
        embedSrc: `https://player.bilibili.com/player.html?${idParam}&page=${p}&high_quality=1&danmaku=0&autoplay=0`,
        webUrl,
        appUrl
    };
}

function openBilibiliVideo(webUrl, appUrl) {
    // Capacitor App：交给系统 AppLauncher，已安装 B 站会自动唤起 App
    if (typeof IS_APP !== 'undefined' && IS_APP) {
        openExternal(webUrl);
        return;
    }
    const isMobile = /Android|iPhone|iPad|iPod|HarmonyOS/i.test(navigator.userAgent);
    if (isMobile && appUrl) {
        // 手机浏览器：尝试直接唤起 B 站 App，未安装则回退打开网页版
        let left = false;
        const onHide = () => { left = true; };
        document.addEventListener('visibilitychange', onHide, { once: true });
        location.href = appUrl;
        setTimeout(() => {
            document.removeEventListener('visibilitychange', onHide);
            if (!left && document.visibilityState === 'visible') {
                openExternal(webUrl);
            }
        }, 1200);
        return;
    }
    openExternal(webUrl);
}

function renderLinkHtml(rawUrl, customLabel) {
    const decoded = rawUrl.replace(/&amp;/g, '&');
    const internal = parseInternalRoute(decoded);
    if (internal) {
        if (internal.page === 'item') {
            const target = items.find(i => i.id === internal.id);
            const label = customLabel || (target ? (target.translated || target.original) : decoded);
            return `<a class="ip-internal-link" href="${escapeHtml(internal.hash)}" title="站内详情：${escapeHtml(label)}">${escapeHtml(label)}</a>`;
        }
        return `<a class="ip-internal-link" href="${escapeHtml(internal.hash)}">${escapeHtml(customLabel || decoded)}</a>`;
    }
    if (customLabel) {
        return `<a class="ip-custom-link" data-ip-url="${escapeHtml(decoded)}" title="${escapeHtml(decoded)}">${escapeHtml(customLabel)}</a>`;
    }
    return `<a data-ip-url="${escapeHtml(decoded)}">${escapeHtml(decoded)}</a>`;
}

// 简介/描述富文本解析：
// 1. 支持 [自定义文字](链接) 自定义超链接显示
// 2. 站内详情链接转为中文名并直接站内跳转
// 3. 开启 embedVideo 时，裸露的 B 站视频链接自动渲染为内嵌播放器 + 跳转栏
function linkifyText(text, opts = {}) {
    const escaped = escapeHtml(text);
    const tokenRe = /\[([^\]]+)\]\(((?:https?:\/\/|#item\/)[^\s)<>"]+)\)|(https?:\/\/[^\s<>"']+)/g;
    return escaped.replace(tokenRe, (match, mdLabel, mdUrl, bareUrl) => {
        if (mdUrl) {
            return renderLinkHtml(mdUrl, mdLabel);
        }
        const decoded = bareUrl.replace(/&amp;/g, '&');
        if (opts.embedVideo) {
            const bili = parseBilibiliEmbed(decoded);
            if (bili) {
                return `<div class="ip-video-card"><div class="ip-video-embed"><iframe src="${bili.embedSrc}" scrolling="no" frameborder="0" allowfullscreen="true" loading="lazy" referrerpolicy="no-referrer" sandbox="allow-top-navigation allow-same-origin allow-forms allow-scripts allow-popups"></iframe></div><div class="ip-video-bar"><span class="ip-video-label">📺 哔哩哔哩视频</span><button type="button" class="ip-video-open" data-bili-web="${escapeHtml(bili.webUrl)}" data-bili-app="${escapeHtml(bili.appUrl)}">前往 B 站观看 ↗</button></div></div>`;
            }
        }
        return renderLinkHtml(bareUrl, '');
    });
}

async function fetchSingleItem(id) {
    try {
        return mapItemRow(await api('GET', `/items/${encodeURIComponent(id)}`));
    } catch (e) {
        return null;
    }
}

function relatedItems(item, n = 6) {
    const cat = item.category || 'addon';
    const pool = items.filter(i => i.status === STATUS.DONE && (i.category || 'addon') === cat);
    const idx = pool.findIndex(i => i.id === item.id);
    // 从当前项目之后开始取，看完一个能顺着看下一个
    const ordered = idx >= 0 ? pool.slice(idx + 1).concat(pool.slice(0, idx)) : pool;
    return ordered.filter(i => i.id !== item.id).slice(0, n);
}

// 版本小框：只显示值，不写文字；悬停/长按可看说明
function versionChip(value, kind, tip) {
    if (!value) return '';
    return `<span class="ip-ver ip-ver-${kind}" title="${tip}：${escapeHtml(value)}" aria-label="${tip} ${escapeHtml(value)}">${escapeHtml(value)}</span>`;
}

// 2026-03-05 → 2026/03/05
function fmtIsoDate(s) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || '');
    return m ? `${m[1]}/${m[2]}/${m[3]}` : (s || '');
}

function buildItemPageHtml(item) {
    const imgs = itemImages(item);
    const isDone = item.status === STATUS.DONE;
    const title = item.original || '未知';
    const cat = item.category || 'addon';

    const makeGallery = (extraClass) => imgs.length ? `
        <div class="ip-gallery${extraClass ? ' ' + extraClass : ''}">
            <button class="ip-cover" data-ip-cover title="查看大图">
                <img class="ip-cover-img" src="${escapeHtml(imgs[0])}" alt="${escapeHtml(title)}" referrerpolicy="no-referrer"
                    onerror="this.closest('.ip-gallery').style.display='none'">
            </button>
            ${imgs.length > 1 ? `<div class="ip-thumbs">${imgs.map((u, i) => `
                <button class="ip-thumb ${i === 0 ? 'active' : ''}" data-ip-thumb="${i}">
                    <img src="${escapeHtml(u)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.parentElement.remove()">
                </button>`).join('')}</div>` : ''}
        </div>` : '';
    const mobileGallery = makeGallery('ip-mobile-only ip-hero-mobile-gallery');
    const desktopGallery = makeGallery('ip-desktop-only');

    const links = [
        ['translationLink', '⬇ 汉化版下载', true],
        ['authorLink', '作者直链', false],
        ['originalLink', '原版下载', false]
    ].filter(([f]) => (item[f] || '').trim());

    const clickBadge = f => (isAdmin && item.clicks)
        ? ` <span class="click-count" title="累计点击（跳转 + 复制）">👆 ${item.clicks[f] || 0}</span>` : '';

    const downloads = links.length ? links.map(([f, label, primary]) => `
        <div class="ip-dl ${primary ? 'primary' : ''}">
            <div class="ip-dl-info">
                <div class="ip-dl-label">${label}${clickBadge(f)}</div>
                <div class="ip-dl-url">${escapeHtml(item[f])}</div>
            </div>
            <div class="ip-dl-btns">
                <button class="ip-dl-copy" data-ip-copy="${f}">📋 复制</button>
                <button class="ip-dl-go" data-ip-open="${f}">🔗 前往</button>
            </div>
        </div>`).join('') : '<div class="ip-empty">暂无下载链接</div>';

    const author = escapeHtml(item.author || '佚名');

    const related = isDone ? relatedItems(item) : [];
    const relatedHtml = related.length ? `
        <div class="ip-related-wrap">
            <h2>更多${CATEGORY_LABELS[cat] || ''}</h2>
            <div class="ip-related">${related.map(r => {
                const c = itemImages(r)[0];
                return `
                <a class="ip-rel-card" href="#item/${encodeURIComponent(r.id)}" data-item-link="${escapeHtml(r.id)}">
                    <div class="ip-rel-thumb">${c
                        ? `<img src="${escapeHtml(c)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.replaceWith(document.createTextNode('${CATEGORY_EMOJI[r.category || 'addon'] || '🧩'}'))">`
                        : (CATEGORY_EMOJI[r.category || 'addon'] || '🧩')}</div>
                    <div class="ip-rel-body">
                        <div class="ip-rel-name">${escapeHtml(r.original)}</div>
                        <div class="ip-rel-sub">${escapeHtml(r.translated || r.author || '')}</div>
                    </div>
                </a>`;
            }).join('')}</div>
        </div>` : '';

    const primaryLink = links[0] || null;
    const versionRows = [
        ['资源分类', `${CATEGORY_EMOJI[cat] || ''} ${CATEGORY_LABELS[cat] || '附加包'}`],
        item.mcVersion ? ['适用版本', escapeHtml(item.mcVersion)] : null,
        item.packVersion ? ['包体版本', escapeHtml(item.packVersion)] : null,
        item.translationVersion ? ['汉化版本', escapeHtml(item.translationVersion)] : null,
        item.authorUpdated ? ['作者更新', fmtIsoDate(item.authorUpdated)] : null,
        item.contentUpdated ? ['本站更新', fmtDate(item.contentUpdated)] : null,
        item.createdAt ? ['收录日期', fmtDate(item.createdAt)] : null
    ].filter(Boolean);

    const sideInfoCard = `
        <section class="ip-card ip-side-card ip-desktop-only">
            <h2 class="ip-side-title">版本与信息</h2>
            <dl class="ip-info-list">
                ${versionRows.map(([k, v]) => `<div class="ip-info-row"><dt>${k}</dt><dd>${v}</dd></div>`).join('')}
            </dl>
        </section>`;

    const sideDownloadsCard = `
        <section class="ip-card ip-side-card" id="ipDownloads">
            <h2 class="ip-side-title">下载与链接</h2>
            <div class="ip-downloads">${downloads}</div>
        </section>`;

    const sideRatingCard = isDone ? `<section class="ip-card ip-side-card ip-side-rating">${ratingSectionHtml(item)}</section>` : '';

    return `
        <header class="ip-card ip-hero-card">
            ${mobileGallery}
            <div class="ip-hero-left">
                ${imgs.length ? `<button class="ip-hero-icon" data-ip-cover title="查看大图"><img src="${escapeHtml(imgs[0])}" alt="" referrerpolicy="no-referrer" onerror="this.parentElement.style.display='none'"></button>` : ''}
                <div class="ip-hero-text">
                    <div class="ip-tags">
                        ${isDone && item.testing ? '<span class="ip-tag testing">🧪 待测试</span>' : ''}
                        <span class="ip-tag">${CATEGORY_EMOJI[cat] || ''} ${CATEGORY_LABELS[cat] || '附加包'}</span>
                        ${item.mcVersion ? `<span class="ip-mobile-only">${versionChip(item.mcVersion, 'mc', '适用版本')}</span>` : ''}
                        ${!isDone ? `<span class="ip-tag muted">${STATUS_LABELS[item.status] || ''}</span>` : ''}
                        ${(item.tags || []).map(k => ITEM_TAG_MAP[k] ? `<button type="button" class="ip-tag ip-topic-tag" data-ip-tag="${k}" title="点击查看同类资源">${ITEM_TAG_MAP[k].emoji} ${ITEM_TAG_MAP[k].label}</button>` : '').join('')}
                    </div>
                    <h1 class="ip-title">${escapeHtml(item.translated || title)}</h1>
                    ${item.translated ? `<div class="ip-subtitle"><span>${escapeHtml(title)}</span>${item.packVersion ? `<span class="ip-mobile-only">${versionChip(item.packVersion, 'pack', '包体版本')}</span>` : ''}</div>` : (item.packVersion ? `<div class="ip-subtitle ip-mobile-only">${versionChip(item.packVersion, 'pack', '包体版本')}</div>` : '')}
                    <div class="ip-byline"><span>作者：${author}</span>${item.translationVersion ? `<span class="ip-mobile-only">${versionChip(item.translationVersion, 'trans', '汉化版本')}</span>` : ''}</div>
                </div>
            </div>
            <div class="ip-hero-right">
                ${primaryLink ? `<button class="btn btn-primary ip-hero-dl" data-ip-open="${primaryLink[0]}">${primaryLink[1]}</button>` : ''}
                <div class="ip-actions">
                    ${links.length > 1 ? '<button class="gm-btn ip-jump-btn ip-mobile-only" data-ip-jump>⬇ 全部链接</button>' : ''}
                    <button class="gm-btn" data-ip-share>🔗 分享</button>
                    ${!isAdmin && isDone ? `<button class="gm-btn" data-ip-feedback>💬 反馈</button>` : ''}
                    ${isAdmin ? `<button class="gm-btn" data-ip-edit>✏️ 编辑</button>` : ''}
                </div>
                ${item.contentUpdated ? `<div class="ip-hero-date">本站更新于 ${fmtDate(item.contentUpdated)}</div>` : ''}
            </div>
        </header>

        <div class="ip-layout">
            <div class="ip-main">
                <article class="ip-card ip-main-card">
                    ${desktopGallery}
                    ${isDone && item.testing ? `<div class="ip-testing" id="ipTesting">
                        <div class="ip-testing-head">🧪 <b>这个汉化还在测试中</b></div>
                        <p>可能有没汉化或翻译不准的地方。玩过之后欢迎告诉栈主，3 人测试通过后就会转为正式版。</p>
                        <div class="ip-testing-summary" id="ipTestSummary"></div>
                        <div class="ip-testing-actions">
                            ${isAdmin ? '<button class="btn btn-primary" data-ip-promote>✅ 测试通过，转为已汉化</button>'
                                : '<button class="btn btn-primary" data-ip-test>📝 提交测试反馈</button>'}
                        </div>
                    </div>` : ''}

                    <section class="ip-section ip-first-section" style="margin-top:${desktopGallery || (isDone && item.testing) ? '1.3rem' : '0'};">
                        <h2>简介</h2>
                        ${item.description ? `<div class="ip-desc">${linkifyText(item.description, { embedVideo: true })}</div>` : '<div class="ip-empty">暂无简介</div>'}
                    </section>

                    ${item.detailDesc ? `<section class="ip-section">
                        <h2>描述</h2>
                        <div class="ip-desc md-body">${renderMarkdown(item.detailDesc)}</div>
                    </section>` : ''}
                </article>
                ${isDone || isAdmin ? commentsSectionHtml() : ''}
            </div>
            <aside class="ip-side">
                ${sideInfoCard}
                ${sideDownloadsCard}
                ${sideRatingCard}
            </aside>
        </div>
        ${relatedHtml}`;
}

async function renderItemPage(id) {
    const token = ++itemPageRenderToken;
    currentItemId = id;
    const root = document.getElementById('itemPageContent');
    let item = items.find(i => i.id === id);
    if (!item) {
        root.innerHTML = `<article class="ip-card">
            <div class="ip-skeleton" style="height:200px;border-radius:18px;"></div>
            <div class="ip-skeleton" style="width:60%;height:1.6rem;"></div>
            <div class="ip-skeleton" style="width:40%;"></div>
            <div class="ip-skeleton" style="width:90%;"></div></article>`;
        item = await fetchSingleItem(id);
        itemPageFetched = item;
        if (token !== itemPageRenderToken) return;   // 期间又切换了页面
    }
    if (!item) {
        document.title = '资源不存在 - 天际译栈';
        root.innerHTML = `<article class="ip-card" style="text-align:center;padding:3rem 1rem;">
            <div style="font-size:2.4rem;">🔍</div>
            <h1 class="ip-title" style="font-size:1.2rem;margin-top:0.6rem;">资源不存在或已下架</h1>
            <p class="ip-empty" style="margin-top:0.5rem;">可以回到列表搜索看看</p>
            <button class="btn btn-primary" style="margin-top:1rem;" data-ip-home>返回列表</button>
        </article>`;
        return;
    }
    document.title = `${item.translated || item.original} - 天际译栈`;
    itemPageImages = itemImages(item);
    itemPageImageIdx = 0;
    root.innerHTML = buildItemPageHtml(item);
    if (document.getElementById('ipComments')) loadComments(item.id);
    if (document.getElementById('ipTesting')) loadTestSummary(item.id);
}

// 直接打开分享链接时列表可能还没加载，用单独请求到的条目兜底，保证页面上的按钮立即可用
let itemPageFetched = null;

function getCurrentPageItem() {
    return items.find(i => i.id === currentItemId)
        || (itemPageFetched && itemPageFetched.id === currentItemId ? itemPageFetched : null);
}

// ---------- 图片 ----------
function selectItemImage(idx) {
    if (!itemPageImages.length) return;
    itemPageImageIdx = (idx + itemPageImages.length) % itemPageImages.length;
    document.querySelectorAll('.ip-cover-img').forEach(img => {
        img.src = itemPageImages[itemPageImageIdx];
    });
    document.querySelectorAll('.ip-thumb').forEach(t => {
        t.classList.toggle('active', Number(t.dataset.ipThumb) === itemPageImageIdx);
    });
}

function openLightbox(idx) {
    if (!itemPageImages.length) return;
    itemPageImageIdx = idx;
    updateLightbox();
    document.getElementById('lightbox').classList.add('show');
}

function updateLightbox() {
    const n = itemPageImages.length;
    document.getElementById('lightboxImg').src = itemPageImages[itemPageImageIdx];
    document.getElementById('lbCount').textContent = n > 1 ? `${itemPageImageIdx + 1} / ${n}` : '';
    document.getElementById('lbPrev').style.display = n > 1 ? '' : 'none';
    document.getElementById('lbNext').style.display = n > 1 ? '' : 'none';
}

function stepLightbox(d) {
    const n = itemPageImages.length;
    if (n < 2) return;
    itemPageImageIdx = (itemPageImageIdx + d + n) % n;
    updateLightbox();
    selectItemImage(itemPageImageIdx);
}

function closeLightbox() {
    document.getElementById('lightbox').classList.remove('show');
}

// 顶部「前往下载」：平滑滚动到下载区并短暂高亮
function jumpToDownloads() {
    const sec = document.getElementById('ipDownloads');
    if (!sec) return;
    sec.scrollIntoView({ behavior: 'smooth', block: 'start' });
    const box = sec.querySelector('.ip-downloads');
    if (box) {
        box.classList.remove('ip-flash');
        void box.offsetWidth;   // 重新触发动画
        box.classList.add('ip-flash');
    }
}

// ---------- 分享 ----------
// 只分享链接本身：聊天软件收到「单独的链接」才会抓取页面生成卡片，夹带文字会变成普通文本消息
let shareTarget = null;

function shareSummary(item) {
    const text = String(item.description || '').replace(/https?:\/\/\S+/g, '').replace(/\s+/g, ' ').trim();
    const summary = text.length > 60 ? text.slice(0, 60) + '…' : text;
    return summary || `${CATEGORY_LABELS[item.category || 'addon'] || '附加包'}汉化版下载 · 作者：${item.author || '佚名'}`;
}

function shareItem(item) {
    shareTarget = { url: itemPreviewUrl(item), item };
    const title = item.translated ? `${item.translated}（${item.original}）` : item.original;
    const cover = itemImages(item)[0] || '';
    document.getElementById('sharePreview').innerHTML = `
        <div class="share-preview-text">
            <div class="share-preview-title">${escapeHtml(title)} - 天际译栈</div>
            <div class="share-preview-desc">${escapeHtml(shareSummary(item))}</div>
            <div class="share-preview-site">🌌 天际译栈</div>
        </div>
        <div class="share-preview-img">${cover
            ? `<img src="${escapeHtml(cover)}" alt="" referrerpolicy="no-referrer" onerror="this.replaceWith(Object.assign(document.createElement('span'),{textContent:'🌌'}))">`
            : '<span>🌌</span>'}</div>`;
    document.getElementById('shareUrl').textContent = shareTarget.url;
    document.getElementById('shareSystemBtn').style.display = canSystemShare() ? '' : 'none';
    const posterWrap = document.getElementById('sharePosterWrap');
    if (posterWrap) posterWrap.style.display = 'none';
    document.getElementById('shareModal').classList.add('show');
}

function closeShareModal() {
    document.getElementById('shareModal').classList.remove('show');
}

function setupShareEvents() {
    if (typeof setupSharePosterEvents === 'function') setupSharePosterEvents();
    document.getElementById('shareCopyBtn').addEventListener('click', () => {
        if (!shareTarget) return;
        const url = shareTarget.url;
        const done = () => { showToast('链接已复制，单独发送即可显示为卡片'); closeShareModal(); };
        if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(url).then(done).catch(() => { fallbackCopy(url); closeShareModal(); });
        } else {
            fallbackCopy(url);
            closeShareModal();
        }
    });
    document.getElementById('shareSystemBtn').addEventListener('click', async () => {
        if (!shareTarget || !canSystemShare()) return;
        try {
            // 只传 url，不传 text：接收方（QQ 等）才会把它当作链接卡片
            await systemShare(shareTarget.url, shareTarget.title);
            closeShareModal();
        } catch (e) {
            if (!e || e.name !== 'AbortError') showToast('当前浏览器不支持系统分享，请复制链接');
        }
    });
    document.getElementById('shareCloseBtn').addEventListener('click', closeShareModal);
    const modal = document.getElementById('shareModal');
    let downOnOverlay = false;
    modal.addEventListener('pointerdown', (e) => { downOnOverlay = e.target === modal; });
    modal.addEventListener('click', (e) => {
        if (e.target === modal && downOnOverlay) closeShareModal();
        downOnOverlay = false;
    });
}

// ---------- 路由 ----------
// #item/<id> 详情页；#account[/分区] 账户中心；其他为主页
function parseRoute() {
    const h = location.hash;
    if (h.startsWith('#item/')) {
        return { page: 'item', id: decodeURIComponent(h.slice(6)) };
    }
    // section 可以带子参数，比如 gm-click/<资源id>
    if (h.startsWith('#account')) return { page: 'account', section: decodeURIComponent(h.split('/').slice(1).join('/')) || 'profile' };
    if (h.startsWith('#user/')) return { page: 'user', arg: decodeURIComponent(h.slice(6)) };
    if (h === '#addons' || h.startsWith('#addons/')) return { page: 'addons', arg: decodeURIComponent(h.slice(7).replace(/^\//, '')) };
    return { page: 'home' };
}

// 站内打开详情页：记录层级，「返回列表」可以一次回到列表原位置
function openItemPage(id) {
    const depth = (history.state && history.state.itemDepth) || 0;
    history.pushState({ itemDepth: depth + 1 }, '', '#item/' + encodeURIComponent(id));
    routeFromLocation();
}

function goBackToList() {
    const depth = (history.state && history.state.itemDepth) || 0;
    if (depth > 0) {
        history.go(-depth);   // 触发 popstate → 回到主页
    } else {
        // 直接从分享链接进入：没有可以后退的列表页
        history.replaceState(null, '', location.pathname + location.search);
        showPage('home');
    }
}

function routeFromLocation() {
    const r = parseRoute();
    if (r.page === 'item') {
        showPage('item', r.id);
    } else if (r.page === 'account') {
        // 同在账户中心时只切换分区（比如手动改了网址里的 #account/xxx）
        showPage('account', r.section);
    } else if (r.page === 'addons') {
        showPage('addons', r.arg);
    } else if (r.page === 'user') {
        showPage('user', r.arg);
    } else if (currentPage !== 'home') {
        showPage('home');
    }
}

function setupItemPageEvents() {
    // ---------- 资源详情页 ----------
    // 站内的详情链接用 pushState 打开（Ctrl/⌘ 点击仍可在新标签页打开）
    document.addEventListener('click', (e) => {
        const link = e.target.closest('[data-item-link]');
        if (!link || e.ctrlKey || e.metaKey || e.shiftKey || e.button !== 0) return;
        e.preventDefault();
        e.stopPropagation();
        openItemPage(link.dataset.itemLink);
    }, true);

    window.addEventListener('popstate', routeFromLocation);
    window.addEventListener('hashchange', routeFromLocation);

    document.getElementById('itemBackBtn').addEventListener('click', goBackToList);

    document.getElementById('pageItem').addEventListener('click', (e) => {
        const item = getCurrentPageItem();
        const t = e.target;
        if (t.closest('[data-ip-home]')) { goBackToList(); return; }
        if (!item) return;

        const thumb = t.closest('[data-ip-thumb]');
        if (thumb) { selectItemImage(Number(thumb.dataset.ipThumb)); return; }
        if (t.closest('[data-ip-cover]')) { openLightbox(itemPageImageIdx); return; }

        const open = t.closest('[data-ip-open]');
        if (open) { openLink(item.id, open.dataset.ipOpen); return; }

        const copy = t.closest('[data-ip-copy]');
        if (copy) {
            const val = item[copy.dataset.ipCopy] || '';
            copyText(val);
            if (val) trackClick(item.id, copy.dataset.ipCopy, 'copy');
            return;
        }

        const url = t.closest('[data-ip-url]');
        if (url) {
            const href = url.dataset.ipUrl;
            showExternalWarning(href, () => openExternal(href));
            return;
        }

        const star = t.closest('[data-ip-star]');
        if (star) { rateItem(item.id, Number(star.dataset.ipStar)); return; }
        if (t.closest('[data-ip-unrate]')) { rateItem(item.id, 0); return; }

        const topicTag = t.closest('[data-ip-tag]');
        if (topicTag) {
            currentTag = topicTag.dataset.ipTag || 'all';
            history.replaceState(null, '', location.pathname + location.search);
            showPage('home');
            render();
            const el = document.getElementById('doneModule');
            if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
            return;
        }
        if (t.closest('[data-ip-jump]')) { jumpToDownloads(); return; }
        if (t.closest('[data-ip-share]')) { shareItem(item); return; }
        if (t.closest('[data-ip-feedback]')) { focusCommentBox(true); return; }
        if (t.closest('[data-ip-edit]')) { openEditModal(item.id); return; }
        if (t.closest('[data-ip-test]')) { openTestReport(item.id); return; }
        if (t.closest('[data-ip-promote]')) { promoteTesting(item); return; }
    });

    // B 站内嵌视频底部「前往 B 站观看」按钮（详情页与我的附加包页共用）
    document.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-bili-web]');
        if (!btn) return;
        openBilibiliVideo(btn.dataset.biliWeb, btn.dataset.biliApp);
    });

    // 大图查看
    document.getElementById('lbClose').addEventListener('click', closeLightbox);
    document.getElementById('lbPrev').addEventListener('click', (e) => { e.stopPropagation(); stepLightbox(-1); });
    document.getElementById('lbNext').addEventListener('click', (e) => { e.stopPropagation(); stepLightbox(1); });
    document.getElementById('lightbox').addEventListener('click', (e) => {
        if (e.target.id === 'lightbox') closeLightbox();
    });
    document.addEventListener('keydown', (e) => {
        if (!document.getElementById('lightbox').classList.contains('show')) return;
        if (e.key === 'Escape') closeLightbox();
        else if (e.key === 'ArrowLeft') stepLightbox(-1);
        else if (e.key === 'ArrowRight') stepLightbox(1);
    });
    // 手机上左右滑动切换图片
    let lbTouchX = null;
    document.getElementById('lightbox').addEventListener('touchstart', (e) => { lbTouchX = e.touches[0].clientX; }, { passive: true });
    document.getElementById('lightbox').addEventListener('touchend', (e) => {
        if (lbTouchX === null) return;
        const dx = e.changedTouches[0].clientX - lbTouchX;
        lbTouchX = null;
        if (Math.abs(dx) > 50) stepLightbox(dx < 0 ? 1 : -1);
    });

    // 账户中心退出登录
}
