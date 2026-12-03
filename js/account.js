// 账户中心：改名、改密码、注销

// ==================== 头像 ====================
function renderAccountAvatar() {
    document.getElementById('accountAvatar').innerHTML = avatarHtml(currentAvatar, currentUsername, 'account-avatar-img')
        + '<span class="account-avatar-edit">更换</span>';
    document.getElementById('accountAvatarName').textContent = currentUsername || '';
    document.getElementById('avatarRemoveBtn').style.display = currentAvatar ? '' : 'none';
}

// 读图 → 居中裁成正方形 → 缩到 256px → 压成 JPEG（太大就降质量）
function makeAvatarDataUrl(file) {
    return new Promise((resolve, reject) => {
        if (!/^image\/(jpeg|png|webp)$/.test(file.type)) { reject(new Error('只支持 JPG / PNG / WebP 图片')); return; }
        if (file.size > 15 * 1024 * 1024) { reject(new Error('图片太大了（超过 15MB）')); return; }
        const url = URL.createObjectURL(file);
        const img = new Image();
        img.onload = () => {
            URL.revokeObjectURL(url);
            const side = Math.min(img.naturalWidth, img.naturalHeight);
            if (!side) { reject(new Error('无法读取图片')); return; }
            const size = Math.min(256, side);
            const canvas = document.createElement('canvas');
            canvas.width = canvas.height = size;
            const ctx = canvas.getContext('2d');
            ctx.fillStyle = '#fff';
            ctx.fillRect(0, 0, size, size);
            ctx.imageSmoothingQuality = 'high';
            ctx.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, size, size);
            let q = 0.88;
            let data = canvas.toDataURL('image/jpeg', q);
            while (data.length > 250 * 1024 && q > 0.4) { q -= 0.12; data = canvas.toDataURL('image/jpeg', q); }
            resolve(data);
        };
        img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('无法读取图片')); };
        img.src = url;
    });
}

function setupAvatarEvents() {
    const input = document.getElementById('avatarFileInput');
    const pick = () => input.click();
    document.getElementById('accountAvatar').addEventListener('click', pick);
    document.getElementById('avatarUploadBtn').addEventListener('click', pick);
    input.addEventListener('change', async () => {
        const file = input.files[0];
        input.value = '';
        if (!file) return;
        const btn = document.getElementById('avatarUploadBtn');
        btn.disabled = true;
        try {
            const image = await makeAvatarDataUrl(file);
            const r = await api('PUT', '/users/me/avatar', { image });
            setCurrentAvatar(r.avatar);
            renderAccountAvatar();
            showToast('头像已更新');
        } catch (e) {
            showToast(e.message || '上传失败');
        } finally {
            btn.disabled = false;
        }
    });
    document.getElementById('avatarRemoveBtn').addEventListener('click', async () => {
        if (!confirm('恢复成默认的首字头像吗？')) return;
        try {
            await api('DELETE', '/users/me/avatar');
            setCurrentAvatar('');
            renderAccountAvatar();
            showToast('已恢复默认头像');
        } catch (e) { showToast(e.message); }
    });
}

// ==================== 我的头衔与成就进度 ====================
let myTitlesData = null;

async function loadMyTitles() {
    const sec = document.getElementById('myTitlesSection');
    const body = document.getElementById('myTitlesBody');
    if (!sec || !body) return;
    if (!isLoggedIn() || isAdmin) {
        sec.style.display = 'none';
        return;
    }
    sec.style.display = '';
    try {
        myTitlesData = await api('GET', '/users/me/titles');
        renderMyTitles();
        if (myTitlesData.newTitles && myTitlesData.newTitles.length) showTitleCongratsModal(myTitlesData.newTitles);
    } catch (e) {
        body.innerHTML = `<div class="account-hint">${escapeHtml(e.message || '加载失败')}</div>`;
    }
}

function renderMyTitles() {
    const body = document.getElementById('myTitlesBody');
    if (!body || !myTitlesData) return;
    const { current, unlocked, progress } = myTitlesData;
    const curTitle = (current && current.title) || '';
    const curColor = (current && current.color) || 'gold';

    const unlockedHtml = unlocked.length
        ? `<div class="my-titles-list">
            <button type="button" class="my-title-opt${!curTitle ? ' active' : ''}" data-equip-title="">不佩戴</button>
            ${unlocked.map(u => {
                const on = curTitle === u.title && curColor === u.color;
                return `<button type="button" class="my-title-opt${on ? ' active' : ''}" data-equip-title="${escapeHtml(u.key)}" title="${escapeHtml(u.source)}">
                    ${titleBadgeHtml(u.title, u.color)}
                    ${on ? '<span class="my-title-equipped">佩戴中</span>' : ''}
                </button>`;
            }).join('')}
        </div>`
        : '<div class="account-hint" style="margin:0;">暂未解锁任何头衔，完成下方成就即可自动解锁～</div>';

    const progressHtml = (progress || []).map(p => {
        if (p.special) {
            const done = p.value >= 1;
            return `<div class="my-title-prog">
                <div class="my-title-prog-head">
                    <span><b>${escapeHtml(p.name)}</b> <small>${done ? '已达成 ✨' : '2026.10.1 前注册专属'}</small></span>
                    <span>${done ? titleBadgeHtml(p.current, 'gold') : '<span class="my-title-lock">未达成</span>'}</span>
                </div>
            </div>`;
        }
        const pct = p.next ? Math.min(100, Math.round((p.value / p.next.min) * 100)) : 100;
        const rightText = p.next
            ? `${p.value} / ${p.next.min} ${p.unit} → <b>${escapeHtml(p.next.title)}</b>`
            : `${p.value} ${p.unit} · 已满级 ✨`;
        return `<div class="my-title-prog">
            <div class="my-title-prog-head">
                <span><b>${escapeHtml(p.name)}</b>${p.current ? ` <small>当前：${escapeHtml(p.current)}</small>` : ''}</span>
                <span class="my-title-prog-val">${rightText}</span>
            </div>
            <div class="my-title-bar"><i style="width:${pct}%"></i></div>
        </div>`;
    }).join('');

    body.innerHTML = `
        <div class="my-titles-cur">当前佩戴：${curTitle ? titleBadgeHtml(curTitle, curColor) : '<span style="color:var(--text-light);">未佩戴</span>'}</div>
        ${unlockedHtml}
        <div class="my-titles-sep">成就进度</div>
        <div class="my-titles-progs">${progressHtml}</div>`;
}

function setupAccountEvents() {
    setupAvatarEvents();
    const titlesBody = document.getElementById('myTitlesBody');
    if (titlesBody) {
        titlesBody.addEventListener('click', async (e) => {
            const btn = e.target.closest('[data-equip-title]');
            if (!btn) return;
            const key = btn.dataset.equipTitle;
            btn.disabled = true;
            try {
                const r = await api('PUT', '/users/me/title', { key });
                if (myTitlesData) {
                    myTitlesData.current = { title: r.title || '', color: r.title_color || 'gold' };
                    renderMyTitles();
                }
                showToast(r.title ? `已佩戴头衔「${r.title}」` : '已卸下头衔');
            } catch (err) {
                showToast(err.message || '切换失败');
            } finally {
                btn.disabled = false;
            }
        });
    }
    document.getElementById('accountLogoutBtn').addEventListener('click', () => {
        if (confirm('确定要退出登录吗？')) logout();
    });

    // ========== 保存用户名 ==========
    document.getElementById('saveUsernameBtn').addEventListener('click', async () => {
        if (currentRole === 'admin') {
            showToast('管理员账号不支持修改用户名');
            return;
        }
        const input = document.getElementById('accountUsername');
        const newName = input.value.trim();
        if (!newName) { showToast('用户名不能为空'); return; }
        if (newName === currentUsername) { showToast('用户名没有变化'); return; }
        const nameErr = usernameError(newName);
        if (nameErr) { showToast(nameErr); return; }

        const password = prompt('请输入当前密码以确认修改：');
        if (!password) return;

        try {
            const data = await api('PUT', '/users/me/username', { newUsername: newName, password });
            saveSession(data.token, data.username, currentRole);
            updateLoginUI();
            input.value = currentUsername;
            input.dispatchEvent(new Event('input'));
            showToast('用户名修改成功');
        } catch (err) {
            showToast(err.message || '修改失败');
            input.value = currentUsername;
        }
    });

    // ========== 保存密码 ==========
    document.getElementById('savePasswordBtn').addEventListener('click', async () => {
        if (currentRole === 'admin') {
            showToast('管理员密码请前往 Railway 环境变量修改');
            return;
        }
        const oldPwd = document.getElementById('accountOldPassword').value;
        const newPwd = document.getElementById('accountNewPassword').value;
        const confirmPwd = document.getElementById('accountConfirmPassword').value;

        if (!oldPwd || !newPwd || !confirmPwd) { showToast('请填写完整'); return; }
        if (newPwd !== confirmPwd) { showToast('两次输入的新密码不一致'); return; }
        if (newPwd.length < 6) { showToast('新密码至少 6 位'); return; }

        try {
            await api('PUT', '/users/me/password', { oldPassword: oldPwd, newPassword: newPwd });
            ['accountOldPassword', 'accountNewPassword', 'accountConfirmPassword'].forEach(id => {
                document.getElementById(id).value = '';
            });
            // 后端已让所有旧登录失效，需要重新登录
            logout(true);
            showToast('密码修改成功，请用新密码重新登录');
            setTimeout(openLoginModal, 600);
        } catch (err) {
            showToast(err.message || '修改失败');
        }
    });

    // ========== 注销账号 ==========
    document.getElementById('deleteAccountBtn').addEventListener('click', async () => {
        if (currentRole === 'admin') {
            showToast('管理员账号不能注销');
            return;
        }
        const pwdInput = document.getElementById('accountDeletePassword');
        const password = pwdInput.value;
        if (!password) { showToast('请输入密码'); return; }

        if (!confirm('⚠️ 确定要注销账号吗？此操作不可恢复！')) return;
        if (!confirm('再次确认：真的要注销吗？')) return;

        try {
            await api('DELETE', '/users/me', { password });
            pwdInput.value = '';
            logout(true);
            showToast('账号已注销');
        } catch (err) {
            showToast(err.message || '注销失败');
        }
    });
}
