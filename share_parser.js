// 通用二维码文本解析：任意 http(s) 链接 + 常见提取码/访问码/密码字段
(function (root) {
  // 带协议的完整链接（允许 ?&=# 等 URL 字符，遇到空白/引号/中文标点/全角括号为止）
  const URL_RE = /https?:\/\/[^\s<>"'`，。；、！？（）【】]+/i;
  // 没有写协议的裸域名 + 路径，如 pan.quark.cn/s/xxxx
  const BARE_URL_RE = /(?:[A-Za-z0-9-]+\.)+(?:com|cn|net|org|cc|me|io|top|xyz|link|site|club|vip|tv|info)(?::\d+)?\/[^\s<>"'`，,。；;、）)】\]]*/i;
  // 链接参数里的密码，如 ?pwd=abcd / &code=1234
  const CODE_PARAM_RE = /[?&](?:pwd|password|passcode|code|key|extract_code|access_code)=([A-Za-z0-9]{2,16})(?![A-Za-z0-9])/i;
  // 文本里的提取码字段：提取码/访问码/密码/口令/pwd/password/code 等
  const CODE_LABEL_RE = /(?:提取码|提取密码|访问码|访问密码|密码|口令|提取口令|pwd|password|passcode|code|key)\s*[:：=]?\s*([A-Za-z0-9]{4,12})(?![A-Za-z0-9])/i;
  // 只有一段 4~8 位字母数字时，直接当作提取码
  const STANDALONE_CODE_RE = /^[A-Za-z0-9]{4,8}$/;

  function trimTail(s) {
    return String(s || "").replace(/[.,;:!?，。；：！？、）)】\]]+$/g, "");
  }

  function parseShare(text) {
    const raw = String(text || "").trim();
    let link = "";
    let code = "";

    // 1) 百度网盘 App 专用深链：bdnetdisk://...&surl=xxx&pwd=abcd -> 转成 https 链接
    if (/^bdnetdisk:\/\//i.test(raw)) {
      try {
        const u = new URL(raw);
        const surl = u.searchParams.get("surl");
        const p = u.searchParams.get("pwd");
        if (surl) {
          link = "https://pan.baidu.com/s/" + (surl.startsWith("1") ? surl : "1" + surl);
        }
        if (p) code = p;
      } catch (e) {
        // 忽略，继续用正则
      }
    }

    // 2) 任意 http(s) 链接
    if (!link) {
      const m = raw.match(URL_RE);
      if (m) link = trimTail(m[0]);
    }

    // 3) 没写协议的裸域名链接
    if (!link) {
      const m = raw.match(BARE_URL_RE);
      if (m) link = trimTail("https://" + m[0]);
    }

    // 4) 提取码：先看链接/全文里的参数，再看“提取码：xxxx”这类字段
    const mp = raw.match(CODE_PARAM_RE);
    if (mp) code = mp[1];
    if (!code) {
      const mc = raw.match(CODE_LABEL_RE);
      if (mc) code = mc[1];
    }
    if (!code && STANDALONE_CODE_RE.test(raw)) code = raw;

    return { link: link, code: code, pwd: code, raw: raw };
  }

  if (typeof module !== "undefined" && module.exports) {
    module.exports = { parseShare };
  } else {
    root.parseShare = parseShare;
  }
})(typeof window !== "undefined" ? window : globalThis);