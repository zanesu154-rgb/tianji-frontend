// 工具函数、外部链接风险提醒

// ==================== 工具函数 ====================
// 同时转义引号，保证插入到属性值（value="..."、data-*="..."）里也安全
// ==================== 头像 ====================
// key 为空时显示首字头像，颜色按名字固定
const AVATAR_COLORS = ['#1e4d6b', '#2f7d68', '#9a6a1c', '#7a4fa3', '#b23a2a', '#3c5aa6', '#0f766e', '#a21caf'];
function avatarUrl(key) {
    return key ? `${API_BASE}/avatars/${encodeURIComponent(key)}` : '';
}
function avatarHtml(key, name, cls = '') {
    const n = String(name || '?');
    if (key) return `<img class="avatar ${cls}" src="${avatarUrl(key)}" alt="" loading="lazy" draggable="false">`;
    let h = 0;
    for (const ch of n) h = (h * 31 + ch.codePointAt(0)) >>> 0;
    return `<span class="avatar avatar-letter ${cls}" style="background:${AVATAR_COLORS[h % AVATAR_COLORS.length]}" aria-hidden="true">${escapeHtml(Array.from(n)[0] || '?')}</span>`;
}

const TITLE_COLOR_SET = new Set(['gold', 'blue', 'green', 'purple', 'pink']);
function titleBadgeHtml(title, color) {
    const t = String(title || '').trim();
    if (!t) return '';
    const c = TITLE_COLOR_SET.has(color) ? color : 'gold';
    return `<span class="user-title-badge title-${c}">${escapeHtml(t)}</span>`;
}

let titleCongratsBound = false;
function showTitleCongratsModal(list) {
    if (!Array.isArray(list) || !list.length) return;
    const modal = document.getElementById('titleCongratsModal');
    const heading = document.getElementById('titleCongratsHeading');
    const listEl = document.getElementById('titleCongratsList');
    const tipEl = document.getElementById('titleCongratsTip');
    if (!modal || !listEl) return;

    const single = list.length === 1 ? list[0] : null;
    heading.textContent = single
        ? (single.upgradedFrom ? '🎉 恭喜头衔升级！' : '🎉 恭喜解锁新头衔！')
        : `🎉 恭喜解锁 ${list.length} 个新头衔！`;

    listEl.innerHTML = list.map(t => `
        <div class="title-congrats-item">
            <div class="title-congrats-badges">
                ${t.upgradedFrom ? `<span class="title-congrats-old">${escapeHtml(t.upgradedFrom)}</span><span class="title-congrats-arrow">→</span>` : ''}
                ${titleBadgeHtml(t.title, t.color)}
            </div>
            <div class="title-congrats-src">${escapeHtml(t.source || '')}</div>
        </div>
    `).join('');

    const autoEquipped = list.find(t => t.autoEquipped);
    tipEl.textContent = autoEquipped
        ? `已为你自动佩戴「${autoEquipped.title}」，随时可在「个人资料」自由切换。`
        : '前往「账户中心 → 个人资料」即可自由切换佩戴。';

    if (!titleCongratsBound) {
        titleCongratsBound = true;
        document.getElementById('titleCongratsOkBtn').addEventListener('click', () => modal.classList.remove('show'));
        document.getElementById('titleCongratsGoBtn').addEventListener('click', () => {
            modal.classList.remove('show');
            if (typeof showPage === 'function') showPage('account', 'profile');
        });
    }
    modal.classList.add('show');
}

function escapeHtml(text) {
    if (text === null || text === undefined) return '';
    return String(text)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function formatTime(sec) {
    if (!sec) return '';
    const d = new Date(Number(sec) * 1000);
    const diff = (Date.now() - d.getTime()) / 1000;
    if (diff < 60) return '刚刚';
    if (diff < 3600) return Math.floor(diff / 60) + ' 分钟前';
    if (diff < 86400) return Math.floor(diff / 3600) + ' 小时前';
    if (diff < 7 * 86400) return Math.floor(diff / 86400) + ' 天前';
    return d.toLocaleDateString();
}

const CATEGORY_LABELS = { addon: '附加包', texture: '材质包', shader: '光影', map: '地图' };

function showToast(text) {
    const toast = document.createElement('div');
    toast.className = 'toast';
    toast.textContent = text;
    document.body.appendChild(toast);
    setTimeout(() => toast.remove(), 1500);
}

// ==================== 站内链接识别与跳转 ====================
function parseInternalRoute(rawUrl) {
    if (!rawUrl) return null;
    const s = String(rawUrl).trim();
    if (!s) return null;
    // 纯 hash 站内链接
    if (s.startsWith('#')) {
        const m = /^#item\/([^/?#]+)/.exec(s);
        if (m) {
            const id = decodeURIComponent(m[1]);
            return { page: 'item', id, hash: '#item/' + encodeURIComponent(id) };
        }
        return { page: 'other', hash: s };
    }
    let parsed;
    try {
        parsed = new URL(s, location.href);
    } catch (e) {
        return null;
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;

    // 后端分享页：https://<api-host>/s/<id>
    let apiOrigin = '';
    try { apiOrigin = new URL(API_BASE).origin; } catch (e) { }
    if (apiOrigin && parsed.origin === apiOrigin) {
        const sm = /^\/s\/([^/?#]+?)(?:\.html)?\/?$/.exec(parsed.pathname);
        if (sm) {
            const id = decodeURIComponent(sm[1]);
            return { page: 'item', id, hash: '#item/' + encodeURIComponent(id) };
        }
    }

    // 前端同站域名（当前 origin 或线上 GitHub Pages /tianji-frontend）
    const isSameSite = parsed.origin === location.origin
        || (parsed.origin === 'https://zanesu154-rgb.github.io' && /^\/tianji-frontend(\/|$)/.test(parsed.pathname));
    if (!isSameSite) return null;

    // 静态分享页：/tianji-frontend/s/<id>.html 或 /s/<id>.html
    const shareMatch = /(?:^|\/)s\/([^/?#]+?)(?:\.html)?\/?$/.exec(parsed.pathname);
    if (shareMatch) {
        const id = decodeURIComponent(shareMatch[1]);
        return { page: 'item', id, hash: '#item/' + encodeURIComponent(id) };
    }
    // 详情页 hash：#item/<id>
    const hashMatch = /^#item\/([^/?#]+)/.exec(parsed.hash || '');
    if (hashMatch) {
        const id = decodeURIComponent(hashMatch[1]);
        return { page: 'item', id, hash: '#item/' + encodeURIComponent(id) };
    }
    return { page: 'other', hash: parsed.hash || '#' };
}

function navigateInternal(internal) {
    if (!internal) return;
    if (internal.page === 'item' && typeof showPage === 'function') {
        showPage('item', internal.id);
        return;
    }
    if (internal.hash && internal.hash !== '#') {
        location.hash = internal.hash;
    } else if (typeof showPage === 'function') {
        showPage('home');
    }
}

// ==================== 外部链接白名单 & 风险提醒 ====================
// 自己的站点域名不弹外部链接风险提醒
const EXTERNAL_LINK_WHITELIST = [
    'zanesu154-rgb.github.io',   // 包括 tianji-frontend、tianji-turn-addon 等
    'beatthebedrock.com'         // BTB 任务编辑器（含子域名如 www.beatthebedrock.com）
];

function isWhitelistedExternalUrl(rawUrl) {
    try {
        const parsed = new URL(rawUrl, location.href);
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
        const host = parsed.hostname.toLowerCase();
        if (host === location.hostname.toLowerCase()) return true;
        return EXTERNAL_LINK_WHITELIST.some(domain => {
            if (host === domain) return true;
            // 仅对独立自有域名放行子域名（如 www.beatthebedrock.com），不放行 *.github.io
            return !domain.endsWith('.github.io') && host.endsWith('.' + domain);
        });
    } catch {
        return false;
    }
}

function showExternalWarning(url, onConfirm, onCopy) {
    // 站内链接直接站内跳转，不弹外部链接风险提醒
    const internal = parseInternalRoute(url);
    if (internal) {
        navigateInternal(internal);
        return;
    }
    // 白名单站点直接放行，不弹外部链接风险提醒
    if (isWhitelistedExternalUrl(url)) {
        if (onConfirm) onConfirm();
        return;
    }
    const modal = document.getElementById('externalWarningModal');
    const urlInput = document.getElementById('externalWarningUrl');
    const confirmBtn = document.getElementById('externalWarningConfirm');
    const cancelBtn = document.getElementById('externalWarningCancel');
    const copyBtn = document.getElementById('externalWarningCopy');

    urlInput.value = url;
    modal.classList.add('show');

    // 用 cloneNode 替换，清掉旧的事件监听，避免多次绑定
    const newConfirm = confirmBtn.cloneNode(true);
    confirmBtn.parentNode.replaceChild(newConfirm, confirmBtn);
    newConfirm.addEventListener('click', () => {
        modal.classList.remove('show');
        if (onConfirm) onConfirm();
    });

    const newCancel = cancelBtn.cloneNode(true);
    cancelBtn.parentNode.replaceChild(newCancel, cancelBtn);
    newCancel.addEventListener('click', () => {
        modal.classList.remove('show');
    });

    const newCopy = copyBtn.cloneNode(true);
    copyBtn.parentNode.replaceChild(newCopy, copyBtn);
    newCopy.addEventListener('click', () => {
        copyText(url);
        if (onCopy) onCopy();
    });

    modal.onclick = (e) => {
        if (e.target === modal) modal.classList.remove('show');
    };
}

function hasChinese(text) {
    return /[\u4e00-\u9fa5]/.test(text);
}

// 规范化并校验网页链接（允许省略 https://，拒绝空白、纯文本、危险协议）
function normalizeUrl(raw) {
    const s = String(raw || '').trim();
    if (!s || /\s/.test(s)) return '';
    if (/^[a-zA-Z][a-zA-Z\d+\-.]*:/.test(s)) {
        if (!/^https?:\/\//i.test(s)) return '';
        return s;
    }
    return 'https://' + s;
}

const FAKE_URL_TLDS = new Set([
    'mcpack', 'mcaddon', 'mcworld', 'mctemplate', 'zip', 'rar', '7z',
    'apk', 'ipa', 'exe', 'msi', 'dmg', 'png', 'jpg', 'jpeg', 'gif', 'webp', 'mp4', 'txt', 'json', 'pdf'
]);

function isValidHttpUrl(raw) {
    const s = String(raw || '').trim();
    if (!s || /\s/.test(s) || !/^https?:\/\//i.test(s)) return false;
    try {
        const parsed = new URL(s);
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
        const host = parsed.hostname.toLowerCase();
        if (!host || host === 'localhost' || !host.includes('.') || host.startsWith('.') || host.endsWith('.') || host.includes('..')) return false;
        if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.startsWith('[')) return false;
        const labels = host.split('.');
        if (labels.some(l => !l || l.length > 63 || !/^[a-z0-9-]+$/i.test(l) || l.startsWith('-') || l.endsWith('-'))) return false;
        const tld = labels[labels.length - 1];
        if (!/^[a-z]{2,24}$/.test(tld) || FAKE_URL_TLDS.has(tld)) return false;
        return true;
    } catch (e) {
        return false;
    }
}

function authHeaders() {
    const h = { 'Content-Type': 'application/json' };
    if (authToken) h['Authorization'] = 'Bearer ' + authToken;
    return h;
}

// 统一请求：自动带 token、解析 JSON；带 token 却返回 401 时说明登录已失效，自动退出
async function api(method, path, body) {
    let res;
    try {
        res = await fetch(API_BASE + path, {
            method,
            headers: authHeaders(),
            body: body === undefined ? undefined : JSON.stringify(body)
        });
    } catch (e) {
        const err = new Error('网络错误，请检查网络后重试');
        err.network = true;
        throw err;
    }
    let data = null;
    try { data = await res.json(); } catch (e) { }
    if (!res.ok) {
        if (res.status === 401 && authToken) handleSessionExpired();
        const err = new Error((data && data.error) || `请求失败（${res.status}）`);
        err.status = res.status;
        throw err;
    }
    return data;
}

let sessionExpiredShown = false;
function handleSessionExpired() {
    if (sessionExpiredShown) return;
    sessionExpiredShown = true;
    logout(true);
    showToast('登录已过期，请重新登录');
    setTimeout(() => { sessionExpiredShown = false; }, 3000);
}

// ---------- 昵称长度：汉字算 2，字母数字算 1，最多 16 ----------
const USERNAME_MAX_WIDTH = 16;
function nameWidth(name) {
    let w = 0;
    for (const ch of String(name)) w += ch.charCodeAt(0) > 0xff ? 2 : 1;
    return w;
}
function usernameError(name) {
    if (name.length < 2) return '用户名至少 2 个字符';
    if (nameWidth(name) > USERNAME_MAX_WIDTH) return '用户名太长：最多 8 个汉字或 16 个字母';
    if (!/^[\w一-龥]+$/.test(name)) return '用户名只能包含字母、数字、下划线、中文';
    return '';
}
// 输入框下方实时显示「x / 16」
function bindNameCounter(input, anchor = input) {
    const hint = document.createElement('div');
    hint.className = 'name-counter';
    anchor.insertAdjacentElement('afterend', hint);
    const update = () => {
        const w = nameWidth(input.value.trim());
        hint.textContent = w ? `${w} / ${USERNAME_MAX_WIDTH}（汉字算 2 个字符）` : '';
        hint.classList.toggle('over', w > USERNAME_MAX_WIDTH);
    };
    input.addEventListener('input', update);
    input.addEventListener('focus', update);
    update();
    return update;
}
