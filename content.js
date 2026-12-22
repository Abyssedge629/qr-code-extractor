// 页面内轻量框选层：接收截图 -> 全屏蒙层框选 -> 本地解码 -> 右下角结果卡片
(function () {
  if (globalThis.__qrLinkLiteInstalled) return;
  globalThis.__qrLinkLiteInstalled = true;

  const HOST_Z = "2147483647";
  let host = null;
  let shadow = null;
  let active = false;
  let img = null;
  let imgLoaded = false;
  let vw = 0;
  let vh = 0;
  let selecting = false;
  let anchor = { x: 0, y: 0 };
  let selEl = null;
  let toastTimer = null;
  let tempListeners = [];
  let current = { link: "", code: "", raw: "" };

  function addTemp(target, type, fn, opts) {
    target.addEventListener(type, fn, opts);
    tempListeners.push(() => {
      try {
        target.removeEventListener(type, fn, opts);
      } catch (_) {}
    });
  }

  function removeTemp() {
    for (const off of tempListeners) off();
    tempListeners = [];
  }

  function destroy() {
    active = false;
    selecting = false;
    removeTemp();
    if (toastTimer) {
      clearTimeout(toastTimer);
      toastTimer = null;
    }
    if (host && host.parentNode) host.parentNode.removeChild(host);
    host = shadow = selEl = null;
    img = null;
    imgLoaded = false;
  }

  function clamp(v, lo, hi) {
    return Math.min(Math.max(v, lo), hi);
  }

  chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (msg && msg.type === "QR_SHOW_OVERLAY" && msg.dataUrl) {
      showOverlay(msg.dataUrl);
      if (sendResponse) sendResponse({ ok: true });
    }
  });

  /* ---------------- 框选蒙层 ---------------- */
  function showOverlay(dataUrl) {
    destroy();
    active = true;
    vw = window.innerWidth;
    vh = window.innerHeight;

    host = document.createElement("div");
    host.id = "qr-link-lite-host";
    host.style.cssText =
      "position:fixed;left:0;top:0;width:100vw;height:100vh;z-index:" + HOST_Z + ";";
    shadow = host.attachShadow({ mode: "open" });
    shadow.innerHTML = `
      <style>
        :host { all: initial; }
        * { box-sizing: border-box; }
        .overlay {
          position: absolute; inset: 0; overflow: hidden; cursor: crosshair;
          background: #000; user-select: none;
          font-family: "Microsoft YaHei UI", "Microsoft YaHei", "Segoe UI", sans-serif;
        }
        .shot {
          position: absolute; inset: 0;
          background-repeat: no-repeat;
          opacity: 0.45;
        }
        .selbox {
          position: absolute; display: none;
          border: 2px solid #ff453a;
          background-repeat: no-repeat;
          box-shadow: 0 0 0 9999px rgba(0, 0, 0, 0); /* 占位，避免影响布局 */
        }
        .hint {
          position: absolute; left: 50%; top: 24px; transform: translateX(-50%);
          background: rgba(18, 20, 26, 0.86); color: #fff;
          padding: 8px 18px; border-radius: 10px;
          font-size: 15px; font-weight: 700; white-space: nowrap;
          pointer-events: none;
          box-shadow: 0 6px 24px rgba(0, 0, 0, 0.35);
        }
        .toast {
          position: absolute; left: 50%; bottom: 48px; transform: translateX(-50%);
          background: rgba(18, 20, 26, 0.9); color: #fff;
          padding: 8px 16px; border-radius: 9px; font-size: 13px;
          white-space: nowrap; pointer-events: none;
        }
      </style>
      <div class="overlay" id="ov">
        <div class="shot" id="shot"></div>
        <div class="selbox" id="selbox"></div>
        <div class="hint">拖拽框选二维码区域　按 Esc 或右键取消</div>
      </div>`;

    document.documentElement.appendChild(host);

    const overlay = shadow.getElementById("ov");
    const shotEl = shadow.getElementById("shot");
    selEl = shadow.getElementById("selbox");

    const bg =
      'background-image:url("' + dataUrl + '");' +
      "background-size:" + vw + "px " + vh + "px;" +
      "background-position:0 0;";
    shotEl.style.cssText += bg;

    img = new Image();
    img.onload = () => {
      imgLoaded = true;
    };
    img.src = dataUrl;
    if (img.complete && img.naturalWidth) imgLoaded = true;

    overlay.addEventListener("mousedown", (e) => {
      if (e.button !== 0 || !imgLoaded) return;
      selecting = true;
      anchor = { x: clamp(e.clientX, 0, vw), y: clamp(e.clientY, 0, vh) };
      selEl.style.display = "none";
      e.preventDefault();
    });

    addTemp(overlay, "contextmenu", (e) => {
      e.preventDefault();
      destroy();
    });

    addTemp(
      window,
      "mousemove",
      (e) => {
        if (!selecting) return;
        const p = { x: clamp(e.clientX, 0, vw), y: clamp(e.clientY, 0, vh) };
        const x = Math.min(anchor.x, p.x);
        const y = Math.min(anchor.y, p.y);
        const w = Math.abs(p.x - anchor.x);
        const h = Math.abs(p.y - anchor.y);
        selEl.style.display = "block";
        selEl.style.left = x + "px";
        selEl.style.top = y + "px";
        selEl.style.width = w + "px";
        selEl.style.height = h + "px";
        selEl.style.backgroundImage = 'url("' + dataUrl + '")';
        selEl.style.backgroundSize = vw + "px " + vh + "px";
        selEl.style.backgroundPosition = -x + "px " + -y + "px";
      },
      true
    );

    addTemp(
      window,
      "mouseup",
      (e) => {
        if (!selecting) return;
        selecting = false;
        const p = { x: clamp(e.clientX, 0, vw), y: clamp(e.clientY, 0, vh) };
        const crop = {
          x: Math.min(anchor.x, p.x),
          y: Math.min(anchor.y, p.y),
          w: Math.abs(p.x - anchor.x),
          h: Math.abs(p.y - anchor.y),
        };
        if (crop.w < 8 || crop.h < 8) {
          selEl.style.display = "none";
          return;
        }
        processCrop(crop);
      },
      true
    );

    addTemp(
      window,
      "keydown",
      (e) => {
        if (e.key === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          destroy();
        }
      },
      true
    );
  }

  function showToast(msg) {
    const ov = shadow && shadow.getElementById("ov");
    if (!ov) return;
    let t = shadow.getElementById("toast");
    if (!t) {
      t = document.createElement("div");
      t.id = "toast";
      t.className = "toast";
      ov.appendChild(t);
    }
    t.textContent = msg;
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      if (t && t.parentNode) t.parentNode.removeChild(t);
    }, 2600);
  }

  /* ---------------- 解码 ---------------- */
  function decodeCanvas(srcCanvas) {
    const maxSide = Math.max(srcCanvas.width, srcCanvas.height);
    const attempts = [1];
    if (maxSide < 1600) {
      for (const s of [2, 3, 4]) {
        if (maxSide * s <= 2200) attempts.push(s);
      }
    }
    for (const scale of attempts) {
      let c = srcCanvas;
      if (scale !== 1) {
        c = document.createElement("canvas");
        c.width = Math.round(srcCanvas.width * scale);
        c.height = Math.round(srcCanvas.height * scale);
        const cx = c.getContext("2d");
        cx.imageSmoothingEnabled = true;
        cx.imageSmoothingQuality = "high";
        cx.drawImage(srcCanvas, 0, 0, c.width, c.height);
      }
      try {
        const data = c
          .getContext("2d", { willReadFrequently: true })
          .getImageData(0, 0, c.width, c.height);
        const res = jsQR(data.data, data.width, data.height, {
          inversionAttempts: "attemptBoth",
        });
        if (res && res.data) return res.data;
      } catch (_) {
        // 尝试下一种缩放
      }
    }
    return null;
  }

  function processCrop(crop) {
    if (!img || !img.naturalWidth) return;
    const scaleX = img.naturalWidth / vw;
    const scaleY = img.naturalHeight / vh;
    const w = Math.max(1, Math.round(crop.w * scaleX));
    const h = Math.max(1, Math.round(crop.h * scaleY));
    const cv = document.createElement("canvas");
    cv.width = w;
    cv.height = h;
    cv.getContext("2d").drawImage(
      img,
      crop.x * scaleX,
      crop.y * scaleY,
      w,
      h,
      0,
      0,
      w,
      h
    );
    const text = decodeCanvas(cv);
    if (!text) {
      showToast("未识别到二维码，请重新框选（尽量框紧一点）");
      if (selEl) selEl.style.display = "none";
      return;
    }
    showCard(parseShare(text));
  }

  /* ---------------- 结果卡片 ---------------- */
  function showCard(parsed) {
    current = {
      link: parsed.link || "",
      code: parsed.code || parsed.pwd || "",
      raw: parsed.raw || "",
    };
    removeTemp();
    active = true;

    if (!host) return;
    host.style.cssText = "position:fixed;right:20px;bottom:20px;z-index:" + HOST_Z + ";";
    shadow.innerHTML = `
      <style>
        :host { all: initial; }
        * { box-sizing: border-box; }
        .card {
          width: 440px; max-width: 92vw; background: #fff; border-radius: 14px;
          box-shadow: 0 12px 40px rgba(0, 0, 0, 0.35); overflow: hidden;
          font-family: "Microsoft YaHei UI", "Microsoft YaHei", "Segoe UI", sans-serif;
          color: #1f2329; font-size: 13px; text-align: left;
        }
        .head {
          display: flex; align-items: center; justify-content: space-between;
          padding: 12px 14px 8px;
        }
        .title { font-size: 15px; font-weight: 700; }
        .close {
          border: none; background: #eef1f5; color: #555; width: 26px; height: 26px;
          border-radius: 7px; cursor: pointer; font-size: 13px; line-height: 1;
        }
        .close:hover { background: #dfe3e9; }
        .status {
          margin: 0 14px 10px; background: #eaf7ee; color: #1a7f37;
          border-radius: 7px; padding: 6px 10px; font-size: 12px;
        }
        .status.warn { background: #fff4e5; color: #9a6700; }
        .body { padding: 0 14px 4px; }
        .field { margin-bottom: 9px; }
        .field label { display: block; font-size: 11px; color: #6b7280; margin-bottom: 3px; }
        .row { display: flex; gap: 6px; align-items: center; }
        input {
          flex: 1; min-width: 0; height: 32px; border: 1px solid #d7dbe0;
          border-radius: 7px; background: #f7f8fa; padding: 0 8px;
          font-family: Consolas, "Microsoft YaHei UI", monospace; font-size: 12px;
          color: #111827; outline: none;
        }
        .codeVal {
          flex: 1; min-width: 0; height: 32px; display: flex; align-items: center;
          border: 1px solid #d7dbe0; border-radius: 7px; background: #f7f8fa;
          padding: 0 10px; font-size: 16px; font-weight: 700; color: #111827;
          letter-spacing: 1px; font-family: Consolas, "Microsoft YaHei UI", monospace;
        }
        .btn {
          height: 32px; padding: 0 12px; border: none; border-radius: 7px;
          background: #eef1f5; color: #333; cursor: pointer;
          font-family: inherit; font-size: 12px; white-space: nowrap;
        }
        .btn:hover { background: #dfe3e9; }
        .btn.primary { background: #2f6fed; color: #fff; font-weight: 700; }
        .btn.primary:hover { background: #2359c9; }
        .actions { display: flex; gap: 8px; padding: 0 14px 14px; }
        .actions .btn { flex: 1; height: 34px; font-size: 13px; }
      </style>
      <div class="card" id="card">
        <div class="head">
          <div class="title">二维码链接提取助手</div>
          <button class="close" id="btnClose" title="关闭 (Esc)">✕</button>
        </div>
        <div class="status" id="st"></div>
        <div class="body">
          <div class="field" id="fLink">
            <label>链接</label>
            <div class="row">
              <input id="inLink" readonly>
              <button class="btn" id="btnCopyLink">复制</button>
            </div>
          </div>
          <div class="field" id="fCode">
            <label>提取码</label>
            <div class="row">
              <div class="codeVal" id="valCode"></div>
              <button class="btn" id="btnCopyCode">复制</button>
            </div>
          </div>
          <div class="field" id="fRaw">
            <label>二维码原始内容</label>
            <div class="row">
              <input id="inRaw" readonly>
              <button class="btn" id="btnCopyRaw">复制</button>
            </div>
          </div>
        </div>
        <div class="actions" id="rowOpen">
          <button class="btn primary" id="btnOpen">🌐 在浏览器中打开链接</button>
        </div>
      </div>`;

    const $id = (id) => shadow.getElementById(id);
    const st = $id("st");

    function setStatus(msg, warn) {
      st.textContent = msg;
      st.className = "status" + (warn ? " warn" : "");
    }

    if (current.link) {
      $id("inLink").value = current.link;
    } else {
      $id("fLink").style.display = "none";
      $id("rowOpen").style.display = "none";
      $id("inRaw").value = current.raw;
    }

    if (current.code) {
      $id("valCode").textContent = current.code;
    } else {
      $id("fCode").style.display = "none";
    }

    if (current.link) {
      $id("fRaw").style.display = "none";
    } else if (!current.code) {
      // 既没链接也没提取码：保留原始内容
    }

    $id("btnClose").addEventListener("click", destroy);

    $id("btnCopyLink").addEventListener("click", async () => {
      const ok = await copyText(current.link);
      setStatus(ok ? "链接已复制到剪贴板" : "复制失败，请手动选中复制", !ok);
    });

    $id("btnCopyCode").addEventListener("click", async () => {
      const ok = await copyText(current.code);
      setStatus(ok ? "提取码已复制到剪贴板" : "复制失败，请手动选中复制", !ok);
    });

    $id("btnCopyRaw").addEventListener("click", async () => {
      const ok = await copyText(current.raw);
      setStatus(ok ? "原始内容已复制到剪贴板" : "复制失败，请手动选中复制", !ok);
    });

    const openBtn = $id("btnOpen");
    if (openBtn) {
      openBtn.addEventListener("click", () => {
        try {
          chrome.runtime.sendMessage({ type: "QR_OPEN_URL", url: current.link });
        } catch (_) {
          window.open(current.link, "_blank");
        }
      });
    }

    addTemp(
      window,
      "keydown",
      (e) => {
        if (e.key === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          destroy();
        }
      },
      true
    );

    // 自动复制链接并更新状态
    if (current.link) {
      copyText(current.link).then((ok) => {
        setStatus(
          ok ? "识别成功，链接已自动复制到剪贴板" : "识别成功（自动复制失败，请点右侧「复制」按钮）",
          !ok
        );
      });
    } else if (current.code) {
      setStatus("识别到提取码（未检测到链接）", true);
    } else {
      setStatus("已读取二维码内容（未识别到链接或提取码）", true);
    }
  }

  async function copyText(text) {
    if (!text) return false;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch (_) {}
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.cssText = "position:fixed;left:-9999px;top:-9999px;opacity:0;";
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand("copy");
      ta.remove();
      return ok;
    } catch (_) {
      return false;
    }
  }
})();