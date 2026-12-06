// 配置、全局状态、主题

// ==================== 配置 ====================
const API_BASE = 'https://tianji-server-production-d7f3.up.railway.app/api';
const TOKEN_KEY = 'tianji_token';
const THEME_KEY = 'tianji_theme';
const CACHE_KEY = 'tianji_items_cache';
const CACHE_TTL = 5 * 60 * 1000; // 5 分钟
const UNREAD_POLL_MS = 90 * 1000; // 未读消息轮询间隔

// ==================== 状态 ====================
let items = [];
let searchQuery = '';
let authToken = localStorage.getItem(TOKEN_KEY) || '';
let isAdmin = false;
let currentUsername = localStorage.getItem('tianji_username') || '';
let currentRole = localStorage.getItem('tianji_role') || '';
let currentAvatar = localStorage.getItem('tianji_avatar') || '';
let currentUserId = localStorage.getItem('tianji_uid') || '';       // 自己的用户 id（用于「我的空间」）   // 头像 key，空 = 用首字头像
let editingItemId = null;
let currentCategory = 'all';
let currentMcVersion = 'all';
let currentTag = 'all';

// 六大类 30 个细粒度主题标签（多选，每个资源最多 4 个）
const ITEM_TAG_GROUPS = [
    ['opt', '🛠️ 体验优化', [
        ['ui', '🎨', 'UI美化'],
        ['anim', '🏃', '动作优化'],
        ['utility', '🧰', '实用工具'],
        ['perf', '🔊', '性能音效']
    ]],
    ['surv', '⚔️ 生存拓展', [
        ['rpg', '⚔️', 'RPG冒险'],
        ['weapon', '🛡️', '武器装备'],
        ['magic', '🔮', '魔法奇幻'],
        ['biome', '🌍', '群系维度'],
        ['dungeon', '🏰', '结构地牢'],
        ['mobs', '🐾', '生物生态'],
        ['tech', '⚙️', '科技工业'],
        ['anime', '🌸', '动漫联动'],
        ['media', '🎬', '影视游戏']
    ]],
    ['intense', '💀 恐怖暴力', [
        ['horror', '👻', '恐怖惊悚'],
        ['backrooms', '🚪', '后室'],
        ['gun', '🔫', '枪械军事'],
        ['vehicle', '🚜', '载具机甲'],
        ['zombie', '🧟', '丧尸末日']
    ]],
    ['build', '🏡 建筑休闲', [
        ['build', '🧱', '建筑方块'],
        ['furniture', '🪑', '家具装饰'],
        ['farm', '🌾', '农耕美食'],
        ['sim', '🏪', '模拟经营']
    ]],
    ['map', '🗺️ 地图玩法', [
        ['skyblock', '🏝️', '空岛生存'],
        ['challenge', '🔥', '极限挑战'],
        ['story', '📖', '剧情解谜'],
        ['minigame', '🎮', '小游戏'],
        ['showcase', '🏞️', '观赏地图']
    ]],
    ['visual', '✨ 光影视效', [
        ['vibrant', '🌈', '灵动视效'],
        ['shader', '☀️', '光影渲染'],
        ['texture', '🖼️', '材质风格']
    ]]
];
const ITEM_TAGS = ITEM_TAG_GROUPS.flatMap(([, , list]) => list);
const ITEM_TAG_MAP = Object.fromEntries(ITEM_TAGS.map(([k, emoji, label]) => [k, { emoji, label }]));

function parseItemTags(v) {
    let arr = [];
    if (Array.isArray(v)) arr = v;
    else if (typeof v === 'string' && v.trim()) {
        try { const p = JSON.parse(v); if (Array.isArray(p)) arr = p; } catch { arr = v.split(/[,，\s]+/); }
    }
    const out = [];
    for (const raw of arr) {
        const k = String(raw || '').trim().toLowerCase();
        if (ITEM_TAG_MAP[k] && !out.includes(k)) {
            out.push(k);
            if (out.length >= 4) break;
        }
    }
    return out;
}

function renderTagPicker(containerId, selected) {
    const el = document.getElementById(containerId);
    if (!el) return;
    const set = new Set(parseItemTags(selected));
    el.innerHTML = ITEM_TAG_GROUPS.map(([, gtitle, list]) =>
        `<div class="tag-pick-group">
            <div class="tag-pick-group-title">${gtitle}</div>
            <div class="tag-pick-group-chips">${list.map(([k, emoji, label]) =>
                `<button type="button" class="tag-pick-chip${set.has(k) ? ' active' : ''}" data-pick-tag="${k}">${emoji} ${label}</button>`
            ).join('')}</div>
        </div>`
    ).join('');
    if (!el.dataset.bound) {
        el.dataset.bound = '1';
        el.addEventListener('click', (e) => {
            const btn = e.target.closest('[data-pick-tag]');
            if (!btn) return;
            if (btn.classList.contains('active')) {
                btn.classList.remove('active');
                return;
            }
            const activeCount = el.querySelectorAll('.tag-pick-chip.active').length;
            if (activeCount >= 4) {
                if (typeof showToast === 'function') showToast('每个资源最多选择 4 个标签');
                return;
            }
            btn.classList.add('active');
        });
    }
}

function readTagPicker(containerId) {
    const el = document.getElementById(containerId);
    if (!el) return [];
    return [...el.querySelectorAll('.tag-pick-chip.active')].map(b => b.dataset.pickTag);
}
let currentFeedbackItem = { id: '', name: '' };
let unreadCount = 0;
let unreadTimer = null;
let reviewingSubmission = null;   // 管理员正在审核的投稿
let composeTarget = null;         // 发消息对象：{ id, name } 或 'all'
let gmSubStatus = 'pending';

const moduleExpanded = {
    pending: false,
    done: false
};

const STATUS = {
    TODO: 'todo',
    DOING: 'doing',
    DONE: 'done'
};

// ==================== 主题切换 ====================
function applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    const btn = document.getElementById('themeToggleBtn');
    if (btn) btn.textContent = theme === 'dark' ? '☀️' : '🌙';
    try { localStorage.setItem(THEME_KEY, theme); } catch (e) { }
}

// 展示区显示方式：grid 网格 / list 列表（记住访客的选择）
const VIEW_KEY = 'tianji_view';
const DONE_PAGE_SIZE = 24;   // 展示区每页显示的数量
let doneView = (() => {
    try {
        const v = localStorage.getItem(VIEW_KEY);
        return v === 'list' ? 'list' : 'grid';
    } catch (e) {
        return 'grid';
    }
})();
let donePage = 1;   // 展示区当前页
let lastDoneViewKey = '';
