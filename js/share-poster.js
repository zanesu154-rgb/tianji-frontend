// 纯前端 Canvas 生成高清分享卡片图（带封面、标题、版本标签、简介、详情页二维码）

let sharePosterBlob = null;
let sharePosterFilename = 'tianji-share.png';

function loadCorsImage(url) {
    return new Promise((resolve) => {
        if (!url) { resolve(null); return; }
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.referrerPolicy = 'no-referrer';
        const timer = setTimeout(() => resolve(null), 6000);
        img.onload = () => { clearTimeout(timer); resolve(img); };
        img.onerror = () => { clearTimeout(timer); resolve(null); };
        img.src = url;
    });
}

function drawRoundedRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
}

function drawCoverImage(ctx, img, x, y, w, h) {
    const ir = img.width / img.height;
    const br = w / h;
    let sx = 0, sy = 0, sw = img.width, sh = img.height;
    if (ir > br) {
        sw = img.height * br;
        sx = (img.width - sw) / 2;
    } else {
        sh = img.width / br;
        sy = (img.height - sh) / 2;
    }
    ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
}

function wrapCanvasText(ctx, text, maxWidth, maxLines) {
    const chars = Array.from(String(text || '').replace(/\s+/g, ' ').trim());
    const lines = [];
    let line = '';
    for (const ch of chars) {
        const test = line + ch;
        if (ctx.measureText(test).width > maxWidth && line) {
            lines.push(line);
            line = ch;
            if (lines.length === maxLines) {
                lines[maxLines - 1] = lines[maxLines - 1].slice(0, -1) + '…';
                return lines;
            }
        } else {
            line = test;
        }
    }
    if (line && lines.length < maxLines) lines.push(line);
    return lines;
}

async function generateSharePoster() {
    if (!shareTarget || !shareTarget.item) return;
    const { item, url } = shareTarget;
    const btn = document.getElementById('sharePosterBtn');
    const wrap = document.getElementById('sharePosterWrap');
    const previewImg = document.getElementById('sharePosterImg');
    const shareImgBtn = document.getElementById('sharePosterNativeBtn');
    if (btn) { btn.disabled = true; btn.textContent = '⏳ 生成中…'; }

    try {
        const coverUrl = itemImages(item)[0] || '';
        const proxyCoverUrl = coverUrl ? `${API_BASE}/items/${encodeURIComponent(item.id)}/cover` : '';
        const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=240x240&margin=6&data=${encodeURIComponent(url)}`;
        const [coverImg, fallbackImg, qrImg] = await Promise.all([
            proxyCoverUrl ? loadCorsImage(proxyCoverUrl).then(img => img || loadCorsImage(coverUrl)) : Promise.resolve(null),
            loadCorsImage('img/share-card.jpg'),
            loadCorsImage(qrUrl)
        ]);

        const W = 750;
        const H = 1020;
        const canvas = document.createElement('canvas');
        canvas.width = W;
        canvas.height = H;
        const ctx = canvas.getContext('2d');

        // 卡片背景
        const bgGrad = ctx.createLinearGradient(0, 0, 0, H);
        bgGrad.addColorStop(0, '#f4f8fc');
        bgGrad.addColorStop(1, '#e8f1fa');
        ctx.fillStyle = bgGrad;
        ctx.fillRect(0, 0, W, H);

        // 主白卡
        const pad = 32;
        const cardX = pad, cardY = pad, cardW = W - pad * 2, cardH = H - pad * 2;
        ctx.save();
        ctx.shadowColor = 'rgba(15, 40, 70, 0.12)';
        ctx.shadowBlur = 28;
        ctx.shadowOffsetY = 10;
        drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 28);
        ctx.fillStyle = '#ffffff';
        ctx.fill();
        ctx.restore();

        // 顶部 16:9 封面区
        const coverH = Math.round(cardW * 9 / 16);
        ctx.save();
        drawRoundedRect(ctx, cardX, cardY, cardW, coverH, 28);
        ctx.clip();
        const usedCover = coverImg || fallbackImg;
        if (usedCover) {
            drawCoverImage(ctx, usedCover, cardX, cardY, cardW, coverH);
        } else {
            const g = ctx.createLinearGradient(cardX, cardY, cardX + cardW, cardY + coverH);
            g.addColorStop(0, '#1e4d6b');
            g.addColorStop(1, '#3c5aa6');
            ctx.fillStyle = g;
            ctx.fillRect(cardX, cardY, cardW, coverH);
        }
        // 底部微弱渐变 + 分类徽章
        const shade = ctx.createLinearGradient(0, cardY + coverH - 90, 0, cardY + coverH);
        shade.addColorStop(0, 'rgba(0,0,0,0)');
        shade.addColorStop(1, 'rgba(0,0,0,0.42)');
        ctx.fillStyle = shade;
        ctx.fillRect(cardX, cardY + coverH - 90, cardW, 90);
        ctx.restore();

        // 分类标签胶囊
        const catText = `${(typeof CATEGORY_EMOJI !== 'undefined' && CATEGORY_EMOJI[item.category]) || '🧩'} ${CATEGORY_LABELS[item.category || 'addon'] || '附加包'}`;
        ctx.font = '600 22px system-ui, -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif';
        const catW = ctx.measureText(catText).width + 32;
        drawRoundedRect(ctx, cardX + 24, cardY + 24, catW, 40, 20);
        ctx.fillStyle = 'rgba(15, 29, 43, 0.72)';
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.fillText(catText, cardX + 40, cardY + 52);

        // 内容区
        const innerX = cardX + 36;
        const innerW = cardW - 72;
        let curY = cardY + coverH + 46;

        // 标题
        const mainTitle = item.translated || item.original;
        ctx.fillStyle = '#12263a';
        ctx.font = '700 36px system-ui, -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif';
        const titleLines = wrapCanvasText(ctx, mainTitle, innerW, 2);
        titleLines.forEach(line => {
            ctx.fillText(line, innerX, curY);
            curY += 46;
        });

        // 英文副标题
        if (item.translated && item.original) {
            ctx.fillStyle = '#64748b';
            ctx.font = '500 22px system-ui, -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif';
            const subLines = wrapCanvasText(ctx, item.original, innerW, 1);
            ctx.fillText(subLines[0] || '', innerX, curY - 4);
            curY += 32;
        }

        // 版本与作者胶囊
        const tags = [
            item.mcVersion ? `适用 ${item.mcVersion}` : '',
            item.translationVersion ? `汉化 ${item.translationVersion}` : '',
            item.packVersion ? `包体 ${item.packVersion}` : '',
            `作者：${item.author || '佚名'}`
        ].filter(Boolean);
        ctx.font = '600 20px system-ui, -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif';
        let tx = innerX;
        let ty = curY + 6;
        for (const t of tags) {
            const tw = ctx.measureText(t).width + 24;
            if (tx + tw > innerX + innerW) {
                tx = innerX;
                ty += 42;
            }
            drawRoundedRect(ctx, tx, ty - 24, tw, 34, 10);
            ctx.fillStyle = '#eef5fc';
            ctx.fill();
            ctx.fillStyle = '#1e4a72';
            ctx.fillText(t, tx + 12, ty);
            tx += tw + 10;
        }
        curY = ty + 36;

        // 简介
        const desc = String(item.description || '').replace(/https?:\/\/\S+/g, '').replace(/\s+/g, ' ').trim()
            || `${CATEGORY_LABELS[item.category || 'addon'] || '附加包'}汉化版下载`;
        ctx.fillStyle = '#475569';
        ctx.font = '400 23px system-ui, -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif';
        const descLines = wrapCanvasText(ctx, desc, innerW, 3);
        descLines.forEach(line => {
            ctx.fillText(line, innerX, curY);
            curY += 34;
        });

        // 底部区域（分割线 + 站点信息 + 二维码）
        const footY = cardY + cardH - 188;
        ctx.strokeStyle = '#e2e8f0';
        ctx.lineWidth = 2;
        ctx.setLineDash([8, 6]);
        ctx.beginPath();
        ctx.moveTo(innerX, footY);
        ctx.lineTo(innerX + innerW, footY);
        ctx.stroke();
        ctx.setLineDash([]);

        // 左侧站点信息
        ctx.fillStyle = '#12263a';
        ctx.font = '700 30px system-ui, -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif';
        ctx.fillText('🌌 天际译栈', innerX, footY + 62);
        ctx.fillStyle = '#64748b';
        ctx.font = '500 22px system-ui, -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif';
        ctx.fillText('长按识别二维码，查看详情与下载', innerX, footY + 104);
        ctx.fillStyle = '#94a3b8';
        ctx.font = '400 18px system-ui, -apple-system, sans-serif';
        ctx.fillText('我的世界基岩版附加包汉化分享', innerX, footY + 140);

        // 右侧二维码
        const qrSize = 144;
        const qrX = innerX + innerW - qrSize;
        const qrY = footY + 22;
        drawRoundedRect(ctx, qrX - 8, qrY - 8, qrSize + 16, qrSize + 16, 16);
        ctx.fillStyle = '#f8fafc';
        ctx.fill();
        ctx.strokeStyle = '#e2e8f0';
        ctx.lineWidth = 1.5;
        ctx.stroke();
        if (qrImg) {
            ctx.drawImage(qrImg, qrX, qrY, qrSize, qrSize);
        } else {
            ctx.fillStyle = '#94a3b8';
            ctx.font = '500 18px system-ui, sans-serif';
            ctx.fillText('二维码加载失败', qrX + 8, qrY + 78);
        }

        const dataUrl = canvas.toDataURL('image/png');
        previewImg.src = dataUrl;
        wrap.style.display = '';
        sharePosterFilename = `天际译栈-${(item.translated || item.original).replace(/[\\/:*?"<>|]/g, '_')}.png`;
        sharePosterBlob = await new Promise(res => canvas.toBlob(res, 'image/png'));

        // 检测是否支持系统原生分享图片文件
        let canShareFile = false;
        if (sharePosterBlob && navigator.canShare) {
            try {
                const file = new File([sharePosterBlob], sharePosterFilename, { type: 'image/png' });
                canShareFile = navigator.canShare({ files: [file] });
            } catch (e) { }
        }
        if (shareImgBtn) shareImgBtn.style.display = canShareFile ? '' : 'none';
    } catch (e) {
        showToast('生成卡片图失败，请稍后再试');
    } finally {
        if (btn) { btn.disabled = false; btn.textContent = '🖼️ 生成分享卡片图'; }
    }
}

function setupSharePosterEvents() {
    const genBtn = document.getElementById('sharePosterBtn');
    const saveBtn = document.getElementById('sharePosterSaveBtn');
    const nativeBtn = document.getElementById('sharePosterNativeBtn');
    if (genBtn) genBtn.addEventListener('click', generateSharePoster);
    if (saveBtn) {
        saveBtn.addEventListener('click', () => {
            const img = document.getElementById('sharePosterImg');
            if (!img || !img.src) return;
            const a = document.createElement('a');
            a.href = img.src;
            a.download = sharePosterFilename;
            document.body.appendChild(a);
            a.click();
            a.remove();
            showToast('卡片图已保存，可直接发送到 QQ / 微信');
        });
    }
    if (nativeBtn) {
        nativeBtn.addEventListener('click', async () => {
            if (!sharePosterBlob || !navigator.share) return;
            try {
                const file = new File([sharePosterBlob], sharePosterFilename, { type: 'image/png' });
                await navigator.share({ files: [file], title: '天际译栈资源分享' });
            } catch (e) {
                if (!e || e.name !== 'AbortError') showToast('分享失败，请点保存图片后手动发送');
            }
        });
    }
}
