// 后台 Service Worker：点扩展图标后截图当前标签页，注入页面内框选脚本
const DEFAULT_TITLE = "截图识别二维码";

chrome.action.onClicked.addListener(async (tab) => {
  if (!tab || tab.id == null) return;
  try {
    const dataUrl = await new Promise((resolve, reject) => {
      chrome.tabs.captureVisibleTab(tab.windowId, { format: "png" }, (d) => {
        if (chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message || "截图失败"));
        } else {
          resolve(d);
        }
      });
    });
    if (!dataUrl) throw new Error("截图失败");

    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      files: ["jsQR.js", "share_parser.js", "content.js"],
    });
    await chrome.tabs.sendMessage(tab.id, { type: "QR_SHOW_OVERLAY", dataUrl });
  } catch (e) {
    // 常见于浏览器内置页面、扩展商店等无法注入脚本的页面
    try {
      chrome.action.setBadgeBackgroundColor({ tabId: tab.id, color: "#d93025" });
      chrome.action.setBadgeText({ tabId: tab.id, text: "!" });
      chrome.action.setTitle({
        tabId: tab.id,
        title: "此页面无法截图（浏览器内置页等），请切换到普通网页再试",
      });
      setTimeout(() => {
        try {
          chrome.action.setBadgeText({ tabId: tab.id, text: "" });
          chrome.action.setTitle({ tabId: tab.id, title: DEFAULT_TITLE });
        } catch (_) {}
      }, 4000);
    } catch (_) {}
  }
});

// 页面内结果卡片点「打开链接」时，由后台开新标签页
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg && msg.type === "QR_OPEN_URL" && msg.url) {
    chrome.tabs.create({ url: msg.url });
    sendResponse({ ok: true });
    return true;
  }
});