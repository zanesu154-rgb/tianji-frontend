// 栈主推荐：首页大图轮播 + 汉化中数量
// - 管理员在编辑弹窗勾选「栈主推荐」加入轮播，按加入时间排序
// - 搜索时、翻到第 2 页以后隐藏
// - 自动轮换（鼠标悬停 / 页面不可见时暂停），手机可左右滑动
const FEATURED_INTERVAL = 6000;
const ft = { list: [], index: 0, sig: '', timer: null, paused: false };

function featuredCover(item) {
    return String(item.images || '').split('\n').map(x => x.trim()).find(Boolean) || '';
}

function featuredSlideHtml(item, i) {
    const cover = featuredCover(item);
    const name = item.translated || item.original;
    const sub = item.translated ? item.original : '';
    const meta = [
        `<span>${CATEGORY_EMOJI[item.category] || '🧩'} ${CATEGORY_LABELS[item.category] || '附加包'}</span>`,
        item.mcVersion ? `<span>适用 ${escapeHtml(item.mcVersion)}</span>` : '',
        item.ratingCount ? `<span>★ ${item.ratingAvg.toFixed(1)}</span>` : '',
        item.testing ? '<span>🧪 测试中</span>' : ''
    ].join('');
    return `<a class="ft-slide${cover ? '' : ' no-cover'} cat-${escapeHtml(item.category || 'addon')}" href="#item/${encodeURIComponent(item.id)}"
            role="group" aria-roledescription="slide" aria-label="${i + 1} / ${ft.list.length}：${escapeHtml(name)}" data-ft-index="${i}" draggable="false">
        ${cover ? `<img class="ft-bg" src="${escapeHtml(cover)}" alt="" referrerpolicy="no-referrer" draggable="false" ${i ? 'loading="lazy"' : ''}
            onerror="this.closest('.ft-slide').classList.add('no-cover'); this.remove();">` : ''}
        <span class="ft-emoji" aria-hidden="true">${CATEGORY_EMOJI[item.category] || '🧩'}</span>
        <div class="ft-shade"></div>
        <div class="ft-content">
            <span class="ft-badge">⭐ 栈主推荐</span>
            <h3 class="ft-title">${escapeHtml(name)}</h3>
            ${sub ? `<div class="ft-sub">${escapeHtml(sub)}</div>` : ''}
            ${item.description ? `<p class="ft-desc">${escapeHtml(item.description)}</p>` : ''}
            <div class="ft-meta">${meta}</div>
            <span class="ft-cta">查看详情 →</span>
        </div>
        ${isAdmin ? `<button class="ft-remove" data-ft-remove="${escapeHtml(item.id)}" title="移出推荐">✕ 移出推荐</button>` : ''}
    </a>`;
}

function renderFeatured(allDone) {
    const box = document.getElementById('featuredHero');
    const hero = document.getElementById('homeHero');
    const appEl = document.getElementById('app');
    const list = allDone.filter(i => i.featured > 0).sort((a, b) => a.featured - b.featured);
    const showHero = !searchQuery && donePage === 1;
    const show = list.length > 0 && showHero;
    if (hero) {
        hero.classList.toggle('hero-hidden', !showHero);
        hero.classList.toggle('no-featured', list.length === 0);
    }
    if (appEl) {
        appEl.classList.toggle('hero-active', showHero);
    }
    updateHeroStats(allDone);
    box.style.display = show ? '' : 'none';
    if (!show) { stopFeatured(); return; }

    // 内容没变就不重绘，保持当前播放位置
    const sig = list.map(i => [i.id, i.translated, i.original, featuredCover(i), i.description, i.mcVersion, i.ratingAvg].join('|')).join('§') + isAdmin;
    if (sig !== ft.sig) {
        const prevId = ft.list[ft.index] && ft.list[ft.index].id;
        ft.list = list;
        ft.sig = sig;
        const keep = list.findIndex(i => i.id === prevId);
        ft.index = keep >= 0 ? keep : 0;
        const many = list.length > 1;
        box.innerHTML = `
            <div class="ft-viewport">
                <div class="ft-track" id="ftTrack">${list.map(featuredSlideHtml).join('')}</div>
            </div>
            ${many ? `<button class="ft-arrow prev" data-ft-go="-1" aria-label="上一个">‹</button>
                <button class="ft-arrow next" data-ft-go="1" aria-label="下一个">›</button>
                <div class="ft-dots" role="tablist">${list.map((it, i) => `<button class="ft-dot" data-ft-dot="${i}" aria-label="第 ${i + 1} 个：${escapeHtml(it.translated || it.original)}"></button>`).join('')}</div>` : ''}`;
    }
    showFeatured(ft.index, false);
    startFeatured();
}

function updateHeroStats(allDone) {
    const doneEl = document.getElementById('heroStatDone');
    const testingEl = document.getElementById('heroStatTesting');
    const ratingsEl = document.getElementById('heroStatRatings');
    if (doneEl) doneEl.textContent = allDone.length;
    if (testingEl) testingEl.textContent = allDone.filter(i => i.testing).length;
    if (ratingsEl) ratingsEl.textContent = allDone.reduce((sum, i) => sum + (Number(i.ratingCount) || 0), 0);
}

function showFeatured(i, animate = true) {
    const n = ft.list.length;
    if (!n) return;
    ft.index = ((i % n) + n) % n;
    const track = document.getElementById('ftTrack');
    if (!track) return;
    track.style.transition = animate ? '' : 'none';
    track.style.transform = `translateX(${-ft.index * 100}%)`;
    if (!animate) { void track.offsetWidth; track.style.transition = ''; }
    document.querySelectorAll('#featuredHero .ft-dot').forEach((d, k) => {
        d.classList.toggle('active', k === ft.index);
        d.setAttribute('aria-selected', k === ft.index ? 'true' : 'false');
    });
    // 只让当前这张可以用 Tab 选中
    track.querySelectorAll('.ft-slide').forEach((s, k) => {
        s.tabIndex = k === ft.index ? 0 : -1;
        s.setAttribute('aria-hidden', k === ft.index ? 'false' : 'true');
    });
}

function startFeatured() {
    stopFeatured();
    if (ft.list.length < 2 || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    ft.timer = setInterval(() => {
        if (ft.paused || document.visibilityState !== 'visible' || currentPage !== 'home') return;
        showFeatured(ft.index + 1);
    }, FEATURED_INTERVAL);
}
function stopFeatured() {
    if (ft.timer) clearInterval(ft.timer);
    ft.timer = null;
}

// ---------- 汉化中数量 ----------
let progressCounts = null;   // 访客：从 /items/progress 取；管理员：直接从列表算

async function refreshProgress() {
    if (isAdmin) return;
    try {
        progressCounts = await api('GET', '/items/progress');
        updateProgressChips();
    } catch (e) { }
}

function updateProgressChips(doingLocal, todoLocal) {
    const doing = isAdmin ? doingLocal : (progressCounts ? progressCounts.doing : 0);
    const chip = document.getElementById('doingChip');
    const heroDoing = document.getElementById('heroStatDoing');
    if (doing === undefined) return;
    if (heroDoing) heroDoing.textContent = doing;
    chip.style.display = doing > 0 ? '' : 'none';
    chip.innerHTML = `🔧 ${doing}<span class="dc-label"> 个汉化中</span>`;
    chip.title = `${doing} 个资源正在汉化中`;
    if (isAdmin && todoLocal !== undefined) {
        document.getElementById('pendingSplit').textContent = `汉化中 ${doingLocal} · 待汉化 ${todoLocal}`;
    }
}

function setupFeaturedEvents() {
    const box = document.getElementById('featuredHero');
    box.addEventListener('mouseenter', () => { ft.paused = true; });
    box.addEventListener('mouseleave', () => { ft.paused = false; });
    box.addEventListener('focusin', () => { ft.paused = true; });
    box.addEventListener('focusout', () => { ft.paused = false; });

    // 手机左右滑动：轮播跟着手指走，松手后超过 1/5 宽度（或快速一划）就翻页，否则弹回。
    // 用 touch 事件 + 横向时 preventDefault：pointer 事件在手机上一横滑就会被浏览器的页面滚动接管（pointercancel）
    let touch = null;
    let swiped = false;
    const track = () => document.getElementById('ftTrack');
    box.addEventListener('touchstart', (e) => {
        if (ft.list.length < 2 || e.touches.length !== 1) return;
        const t = e.touches[0];
        touch = { x: t.clientX, y: t.clientY, t: Date.now(), dir: null, dx: 0, w: box.clientWidth };
        swiped = false;
        ft.paused = true;
    }, { passive: true });
    box.addEventListener('touchmove', (e) => {
        if (!touch) return;
        const t = e.touches[0];
        const dx = t.clientX - touch.x, dy = t.clientY - touch.y;
        if (!touch.dir) {
            if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
            touch.dir = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
        }
        if (touch.dir !== 'x') return;   // 竖向：交给页面滚动
        e.preventDefault();
        const last = ft.list.length - 1;
        // 第一张往右 / 最后一张往左时加阻力
        const edge = (ft.index === 0 && dx > 0) || (ft.index === last && dx < 0);
        touch.dx = edge ? dx * 0.35 : dx;
        const tr = track();
        tr.style.transition = 'none';
        tr.style.transform = `translateX(calc(${-ft.index * 100}% + ${touch.dx}px))`;
    }, { passive: false });
    const endTouch = () => {
        if (!touch) return;
        const { dir, dx, w, t } = touch;
        touch = null;
        ft.paused = false;
        track().style.transition = '';
        if (dir !== 'x') { return; }
        swiped = true;
        const fast = Math.abs(dx) > 30 && Date.now() - t < 250;
        if (Math.abs(dx) > w / 5 || fast) showFeatured(ft.index + (dx < 0 ? 1 : -1));
        else showFeatured(ft.index);
        startFeatured();
    };
    box.addEventListener('touchend', endTouch);
    box.addEventListener('touchcancel', endTouch);

    box.addEventListener('click', async (e) => {
        if (swiped) { e.preventDefault(); swiped = false; return; }
        const t = e.target;
        const go = t.closest('[data-ft-go]');
        if (go) { e.preventDefault(); showFeatured(ft.index + Number(go.dataset.ftGo)); startFeatured(); return; }
        const dot = t.closest('[data-ft-dot]');
        if (dot) { e.preventDefault(); showFeatured(Number(dot.dataset.ftDot)); startFeatured(); return; }
        const rm = t.closest('[data-ft-remove]');
        if (rm) {
            e.preventDefault();
            e.stopPropagation();
            const item = items.find(i => i.id === rm.dataset.ftRemove);
            if (!item || !confirm(`把「${item.translated || item.original}」移出栈主推荐？`)) return;
            try {
                await apiUpdate(item.id, { featured: 0 });
                item.featured = 0;
                render();
                showToast('已移出推荐');
            } catch (err) { showToast(err.message || '操作失败'); }
        }
    });
    box.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowLeft') { showFeatured(ft.index - 1); startFeatured(); }
        if (e.key === 'ArrowRight') { showFeatured(ft.index + 1); startFeatured(); }
    });

    const scrollToDone = () => {
        const el = document.getElementById('doneModule');
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };
    const browseBtn = document.getElementById('heroBrowseBtn');
    if (browseBtn) browseBtn.addEventListener('click', scrollToDone);
    const heroMyAddons = document.getElementById('heroMyAddonsBtn');
    if (heroMyAddons) heroMyAddons.addEventListener('click', () => document.getElementById('myAddonsBtn')?.click());
    const heroSponsor = document.getElementById('heroSponsorBtn');
    if (heroSponsor) heroSponsor.addEventListener('click', () => document.getElementById('sponsorBtn')?.click());
    const statDoneBtn = document.getElementById('heroStatDoneBtn');
    if (statDoneBtn) statDoneBtn.addEventListener('click', () => {
        if (currentSort === 'testing') document.querySelector('#sortBar [data-sort="new"]')?.click();
        scrollToDone();
    });
    const statTestBtn = document.getElementById('heroStatTestingBtn');
    if (statTestBtn) statTestBtn.addEventListener('click', () => {
        document.querySelector('#sortBar [data-sort="testing"]')?.click();
        scrollToDone();
    });

    const topNavLinks = document.getElementById('topNavLinks');
    if (topNavLinks) {
        topNavLinks.addEventListener('click', (e) => {
            const btn = e.target.closest('[data-nav-action]');
            if (!btn) return;
            const act = btn.dataset.navAction;
            if (act === 'home') {
                if (currentPage === 'item') goBackToList();
                else if (currentPage !== 'home') showPage('home');
                else window.scrollTo({ top: 0, behavior: 'smooth' });
            } else if (act === 'addons') {
                location.hash = '#addons';
            } else if (act === 'tool') {
                document.getElementById('menuToolBtn')?.click();
            } else if (act === 'submit') {
                document.getElementById('menuSubmitBtn')?.click();
            } else if (act === 'request') {
                document.getElementById('menuRequestBtn')?.click();
            } else if (act === 'gm') {
                showPage('account', 'gm');
            } else if (act === 'messages') {
                showPage('account', 'messages');
            } else if (act === 'sponsor') {
                document.getElementById('sponsorBtn')?.click();
            }
        });
    }

    setupHomeSidebarEvents();
    refreshProgress();
}

// ==================== 电脑端首页右侧边栏（搜索 / 分类 / MC 版本 / 快捷工具） ====================
function syncCategoryUI(cat) {
    currentCategory = cat || 'all';
    const labelMap = { all: '全部', addon: '附加包', texture: '材质包', shader: '光影', map: '地图' };
    const lbl = document.getElementById('archiveBtnLabel');
    if (lbl) lbl.textContent = labelMap[currentCategory] || '全部';
    document.querySelectorAll('#archiveMenu .archive-menu-item').forEach(b => {
        b.classList.toggle('active', b.dataset.category === currentCategory);
    });
}

function renderHomeSidebar(allDone) {
    const sidebar = document.getElementById('homeSidebar');
    if (!sidebar) return;

    // 1. 同步搜索框与重置按钮
    const sideInput = document.getElementById('sideSearchInput');
    const sideClear = document.getElementById('sideSearchClear');
    if (sideInput && sideInput.value !== searchQuery) sideInput.value = searchQuery;
    if (sideClear) sideClear.style.display = searchQuery ? '' : 'none';
    const resetBtn = document.getElementById('sideResetFiltersBtn');
    const hasFilter = !!(searchQuery || currentCategory !== 'all' || currentMcVersion !== 'all' || currentTag !== 'all');
    if (resetBtn) resetBtn.style.display = hasFilter ? '' : 'none';

    // 2. 分类筛选（带数量）
    const catBox = document.getElementById('sideCatList');
    if (catBox) {
        const counts = { all: allDone.length, addon: 0, texture: 0, shader: 0, map: 0 };
        allDone.forEach(it => {
            const c = it.category || 'addon';
            if (counts[c] !== undefined) counts[c]++;
        });
        const cats = [
            ['all', '🌐', '全部'],
            ['addon', '🧩', '附加包'],
            ['texture', '🎨', '材质包'],
            ['shader', '✨', '光影'],
            ['map', '🗺️', '地图']
        ];
        catBox.innerHTML = cats.map(([key, emoji, name]) =>
            `<button type="button" class="side-chip${currentCategory === key ? ' active' : ''}" data-side-cat="${key}">${emoji} ${name}<span class="side-chip-cnt">${counts[key]}</span></button>`
        ).join('');
    }

    // 3. MC 适用版本筛选（按大版本 1.xx 降序）
    const verBox = document.getElementById('sideVersionList');
    if (verBox) {
        const verCounts = new Map();
        allDone.forEach(it => {
            const v = typeof extractMcMajorMinor === 'function' ? extractMcMajorMinor(it.mcVersion) : '';
            if (!v) return;
            verCounts.set(v, (verCounts.get(v) || 0) + 1);
        });
        const sortedVers = Array.from(verCounts.keys()).sort((a, b) => {
            if (a === '通用') return 1;
            if (b === '通用') return -1;
            const pa = a.split('.').map(Number);
            const pb = b.split('.').map(Number);
            return (pb[0] - pa[0]) || ((pb[1] || 0) - (pa[1] || 0));
        });
        if (currentMcVersion !== 'all' && !verCounts.has(currentMcVersion)) {
            currentMcVersion = 'all';
        }
        const chips = [
            `<button type="button" class="side-chip${currentMcVersion === 'all' ? ' active' : ''}" data-side-ver="all">全部<span class="side-chip-cnt">${allDone.length}</span></button>`,
            ...sortedVers.map(v =>
                `<button type="button" class="side-chip${currentMcVersion === v ? ' active' : ''}" data-side-ver="${escapeHtml(v)}">${escapeHtml(v)}<span class="side-chip-cnt">${verCounts.get(v)}</span></button>`
            )
        ];
        verBox.innerHTML = chips.join('');
    }

    // 4. 二级主题标签筛选（多类别下拉折叠，避免侧栏过长被截断）
    const tagBox = document.getElementById('sideTagList');
    const tagWrap = document.getElementById('sideTagWrap');
    if (tagBox) {
        const tagCounts = {};
        allDone.forEach(it => {
            (it.tags || []).forEach(t => { tagCounts[t] = (tagCounts[t] || 0) + 1; });
        });
        const activeTags = ITEM_TAGS.filter(([k]) => tagCounts[k] > 0 || currentTag === k);
        if (tagWrap) tagWrap.style.display = activeTags.length ? '' : 'none';
        if (activeTags.length) {
            const TAG_GROUPS = [
                ['adventure', '⚔️ 冒险与战斗', ['rpg', 'combat', 'mobs', 'biome']],
                ['theme', '👻 题材与特色', ['horror', 'ip', 'military', 'survival', 'story']],
                ['craft', '🛠️ 科技与生活', ['tech', 'utility', 'life', 'visual']],
                ['origin', '✨ 来源与精品', ['java', 'market']]
            ];
            if (!window._openTagGroups) window._openTagGroups = new Set();
            // 若当前选中了某个标签，自动展开其所在分组
            const activePill = currentTag !== 'all' && ITEM_TAG_MAP[currentTag]
                ? `<div class="side-tag-current"><span>已选：${ITEM_TAG_MAP[currentTag].emoji} ${ITEM_TAG_MAP[currentTag].label}</span><button type="button" class="side-tag-clear" data-side-tag="all" title="清除标签筛选">✕</button></div>`
                : '';
            const groupsHtml = TAG_GROUPS.map(([gid, gtitle, keys]) => {
                const itemsInGroup = keys
                    .filter(k => tagCounts[k] > 0 || currentTag === k)
                    .map(k => [k, ITEM_TAG_MAP[k]]);
                if (!itemsInGroup.length) return '';
                const hasSelected = itemsInGroup.some(([k]) => k === currentTag);
                const isOpen = hasSelected || window._openTagGroups.has(gid);
                return `<div class="side-tag-group${isOpen ? ' open' : ''}${hasSelected ? ' has-active' : ''}">
                    <button type="button" class="side-tag-group-btn" data-side-tag-group="${gid}" aria-expanded="${isOpen ? 'true' : 'false'}">
                        <span>${gtitle}</span>
                        <span class="side-tag-group-arrow">▾</span>
                    </button>
                    <div class="side-tag-group-body">
                        ${itemsInGroup.map(([k, info]) =>
                            `<button type="button" class="side-chip${currentTag === k ? ' active' : ''}" data-side-tag="${k}">${info.emoji} ${info.label}<span class="side-chip-cnt">${tagCounts[k] || 0}</span></button>`
                        ).join('')}
                    </div>
                </div>`;
            }).join('');
            tagBox.innerHTML = activePill + groupsHtml;
        }
    }

    // 5. 管理员隐藏「投稿资源 / 求汉化」入口
    sidebar.querySelectorAll('[data-side-non-admin]').forEach(el => {
        el.style.display = isAdmin ? 'none' : '';
    });
}

function setupHomeSidebarEvents() {
    const sidebar = document.getElementById('homeSidebar');
    if (!sidebar) return;

    const sideInput = document.getElementById('sideSearchInput');
    const sideClear = document.getElementById('sideSearchClear');
    if (sideInput) {
        sideInput.addEventListener('input', () => {
            searchQuery = sideInput.value.trim();
            const topInput = document.getElementById('searchInput');
            const topClear = document.getElementById('searchClear');
            if (topInput) topInput.value = searchQuery;
            if (topClear) topClear.style.display = searchQuery ? 'block' : 'none';
            if (sideClear) sideClear.style.display = searchQuery ? '' : 'none';
            render();
        });
    }
    if (sideClear) {
        sideClear.addEventListener('click', () => {
            searchQuery = '';
            if (sideInput) sideInput.value = '';
            const topInput = document.getElementById('searchInput');
            const topClear = document.getElementById('searchClear');
            if (topInput) topInput.value = '';
            if (topClear) topClear.style.display = 'none';
            sideClear.style.display = 'none';
            render();
        });
    }

    const resetBtn = document.getElementById('sideResetFiltersBtn');
    if (resetBtn) {
        resetBtn.addEventListener('click', () => {
            searchQuery = '';
            currentMcVersion = 'all';
            currentTag = 'all';
            syncCategoryUI('all');
            if (sideInput) sideInput.value = '';
            if (sideClear) sideClear.style.display = 'none';
            const topInput = document.getElementById('searchInput');
            const topClear = document.getElementById('searchClear');
            if (topInput) topInput.value = '';
            if (topClear) topClear.style.display = 'none';
            render();
        });
    }

    sidebar.addEventListener('click', (e) => {
        const groupBtn = e.target.closest('[data-side-tag-group]');
        if (groupBtn) {
            const gid = groupBtn.dataset.sideTagGroup;
            if (!window._openTagGroups) window._openTagGroups = new Set();
            const wrap = groupBtn.closest('.side-tag-group');
            const willOpen = !wrap.classList.contains('open');
            wrap.classList.toggle('open', willOpen);
            groupBtn.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
            if (willOpen) window._openTagGroups.add(gid);
            else window._openTagGroups.delete(gid);
            return;
        }
        const catBtn = e.target.closest('[data-side-cat]');
        if (catBtn) {
            syncCategoryUI(catBtn.dataset.sideCat);
            render();
            return;
        }
        const verBtn = e.target.closest('[data-side-ver]');
        if (verBtn) {
            currentMcVersion = verBtn.dataset.sideVer;
            render();
            return;
        }
        const tagBtn = e.target.closest('[data-side-tag]');
        if (tagBtn) {
            currentTag = tagBtn.dataset.sideTag;
            render();
            return;
        }
        const actBtn = e.target.closest('[data-side-action]');
        if (!actBtn) return;
        const act = actBtn.dataset.sideAction;
        if (act === 'tool') {
            document.getElementById('menuToolBtn')?.click();
        } else if (act === 'submit') {
            if (!isLoggedIn()) { openLoginModal(); return; }
            document.getElementById('menuSubmitBtn')?.click();
        } else if (act === 'request') {
            if (!isLoggedIn()) { openLoginModal(); return; }
            document.getElementById('menuRequestBtn')?.click();
        } else if (act === 'addons') {
            location.hash = '#addons';
        } else if (act === 'sponsor') {
            document.getElementById('sponsorBtn')?.click();
        }
    });
}
