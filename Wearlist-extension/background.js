importScripts("config.js");

// 右键菜单按你在网站“分类设置”里定义的标签生成;网站上一保存,菜单马上跟着变。
// 结构:Wearlist → 收藏为想买 / 已拥有 → 季节 → 品类
// 另外有两个只在右键菜单里的快捷项:“⭐ 按上次的分类收藏”和“直接收藏(稍后分类)”
const DEFAULT_LABELS = {
  seasonTitle: "季节",
  categoryTitle: "品类",
  seasons: [{ name: "春", icon: "" }, { name: "夏", icon: "" }, { name: "秋", icon: "" }, { name: "冬", icon: "" }],
  allSeason: { name: "通用", icon: "" },
  categories: [{ name: "上衣", icon: "👕" }, { name: "裤子", icon: "👖" }, { name: "外套", icon: "🧥" }, { name: "鞋", icon: "👟" }],
};
const CTX = ["image", "link", "page"];
const STATUS = { want: "想买", own: "已拥有" };
const okLabels = (L) => !!L && Array.isArray(L.seasons) && Array.isArray(L.categories);
// 兼容旧格式(季节以前只存名字)
const item = (x) => (typeof x === "string" ? { name: x, icon: "" } : { name: String((x && x.name) || ""), icon: (x && x.icon) || "" });
function norm(L) {
  return {
    seasonTitle: L.seasonTitle || "季节",
    categoryTitle: L.categoryTitle || "品类",
    seasons: L.seasons.map(item).filter((x) => x.name),
    allSeason: L.allSeason ? item(L.allSeason) : null,
    categories: L.categories.map(item).filter((x) => x.name),
    primary: L.primary === "season" ? "season" : "category",
  };
}
const seasonList = (L) => [...L.seasons, ...(L.allSeason && L.allSeason.name ? [L.allSeason] : [])];
const seasonsOf = (L) => seasonList(L).map((x) => x.name);
const withIcon = (x) => (x.icon ? x.icon + " " : "") + x.name;
const esc = (t) => String(t).replace(/&/g, "&&"); // 菜单文字里的 & 要写两遍才显示

async function getLabels() {
  const { wl_labels } = await chrome.storage.local.get("wl_labels");
  return okLabels(wl_labels) ? norm(wl_labels) : DEFAULT_LABELS;
}

// “按上次”只在那几个标签还存在时才显示
function validLast(last, L) {
  if (!last || !STATUS[last.status]) return null;
  if (last.season && !seasonsOf(L).includes(last.season)) return null;
  if (last.category && !L.categories.some((c) => c.name === last.category)) return null;
  return last;
}

// 菜单 id:状态|品类序号|季节序号,比如 "want|2|3";空着表示稍后在网站里选
let menuJob = Promise.resolve();
function buildMenus() {
  menuJob = menuJob.then(async () => {
    const L = await getLabels();
    const { wl_last } = await chrome.storage.local.get("wl_last");
    await new Promise((res) => chrome.contextMenus.removeAll(res));
    const add = (id, title, parentId, extra = {}) =>
      chrome.contextMenus.create({ id, title: esc(title), contexts: CTX, ...(parentId ? { parentId } : {}), ...extra }, () => void chrome.runtime.lastError);
    const seas = seasonList(L), cats = L.categories;
    // 右键菜单三档(网站“设置 → 右键菜单”里选):
    //   quick 极简:只有一项「♡ 收藏到 Wearlist」,点一下就存进购物计划(自动认品类)
    //   standard 标准:Wearlist ▸ 想买 / 已拥有
    //   detail 详细:标准 + 「想买 · 选品类 ▸」「已拥有 · 选品类 ▸」
    const { wl_menu } = await chrome.storage.local.get("wl_menu");
    const mode = wl_menu === "standard" || wl_menu === "detail" ? wl_menu : "quick";
    if (mode === "quick") {
      chrome.contextMenus.create({ id: "want||", title: "♡ 收藏到 Wearlist", contexts: CTX }, () => void chrome.runtime.lastError);
      return;
    }
    add("wl", "Wearlist");
    const last = validLast(wl_last, L);
    if (last && mode === "detail") {
      const label = [STATUS[last.status], last.season, last.category].filter(Boolean).join(" · ");
      add("last", "⭐ 按上次:" + label + (last.season || last.category ? "" : "(自动分类)"), "wl");
      add("last-sep", "", "wl", { type: "separator" });
    }
    add("want||", "♡ 收藏为想买", "wl");
    add("own||", "✓ 收藏为已拥有", "wl");
    if (mode !== "detail") return;
    const bySeason = L.primary === "season" && seas.length;
    const opts = bySeason ? seas : cats;
    if (opts.length) {
      add("pick-sep", "", "wl", { type: "separator" });
      const title = bySeason ? L.seasonTitle : L.categoryTitle;
      for (const st of ["want", "own"]) {
        add(st, `${STATUS[st]} · 选${title}`, "wl");
        opts.forEach((o, k) => add(bySeason ? `${st}||${k}` : `${st}|${k}|`, withIcon(o), st));
      }
    }
  }).catch(() => {});
  return menuJob;
}

// 从网站拿最新的标签(换了电脑或在别的浏览器改了设置时用)
async function refreshLabels() {
  const { wl_key, wl_labels } = await chrome.storage.local.get(["wl_key", "wl_labels"]);
  if (!wl_key) return;
  try {
    const r = await fetch(WL_SITE + "/api/labels", { headers: { "x-wearlist-key": wl_key } });
    const j = await r.json();
    if (r.ok && okLabels(j.labels) && JSON.stringify(j.labels) !== JSON.stringify(wl_labels)) await chrome.storage.local.set({ wl_labels: j.labels });
  } catch (e) {}
}

chrome.runtime.onInstalled.addListener(() => {
  buildMenus();
  refreshLabels();
  chrome.alarms.create("wl-labels", { periodInMinutes: 15 });
  chrome.alarms.create("wl-alerts", { delayInMinutes: 1, periodInMinutes: 60 });
});
chrome.runtime.onStartup.addListener(() => {
  buildMenus(); refreshLabels();
  chrome.alarms.create("wl-alerts", { delayInMinutes: 1, periodInMinutes: 60 });
});
chrome.alarms.onAlarm.addListener((a) => {
  if (a.name === "wl-labels") refreshLabels();
  if (a.name === "wl-alerts") checkAlerts();
});

// 收藏完马上告诉已经打开的 Wearlist 网页,网页自己更新,不用手动刷新
async function pingSite() {
  try {
    const tabs = await chrome.tabs.query({ url: WL_SITE + "/*" });
    for (const t of tabs) chrome.tabs.sendMessage(t.id, { type: "wl-refresh" }).catch(() => {});
  } catch (e) {}
}
// ---------- 降价通知:每小时问一次网站,有降价就在电脑上弹通知 ----------
const SYM = { USD: "$", CNY: "¥", RMB: "¥", JPY: "¥", EUR: "€", GBP: "£", CAD: "C$", AUD: "A$", HKD: "HK$", KRW: "₩" };
const money = (v, c) => (c && SYM[c] ? SYM[c] : c ? c + " " : "") + Number(v).toLocaleString("en-US", { maximumFractionDigits: 2 });
async function checkAlerts() {
  const { wl_key, wl_notified = {}, wl_notify = true } = await chrome.storage.local.get(["wl_key", "wl_notified", "wl_notify"]);
  if (!wl_key || wl_notify === false) return;
  let alerts;
  try {
    const r = await fetch(WL_SITE + "/api/alerts", { headers: { "x-wearlist-key": wl_key } });
    if (!r.ok) return;
    ({ alerts } = await r.json());
  } catch (e) { return; }
  // 同一件衣服、同一个价格只通知一次;价格再降会再通知
  const fresh = (alerts || []).filter((a) => !(wl_notified[a.id] && wl_notified[a.id] <= a.price));
  if (!fresh.length) return;
  const line = (a) => {
    const from = a.prev || a.orig;
    const pct = from && from > a.price ? `,降了 ${Math.round((1 - a.price / from) * 100)}%` : "";
    return `${a.brand ? a.brand + " " : ""}${a.name}:${money(a.price, a.currency)}${pct}${a.hit ? "(到目标价了)" : ""}`;
  };
  const icon = chrome.runtime.getURL("icon128.png");
  if (fresh.length === 1) {
    const a = fresh[0];
    chrome.notifications.create("wl-drop-" + Date.now(), {
      type: "basic", iconUrl: icon,
      title: a.hit ? "🎉 降到你的目标价了!" : "💸 你想买的衣服降价了",
      message: line(a), contextMessage: "点这里打开购物计划", priority: 2,
    });
  } else {
    chrome.notifications.create("wl-drop-" + Date.now(), {
      type: "list", iconUrl: icon,
      title: `💸 ${fresh.length} 件想买的衣服降价了`, message: "",
      items: fresh.slice(0, 5).map((a) => ({ title: (a.hit ? "🎯 " : "") + a.name.slice(0, 40), message: money(a.price, a.currency) + (a.prev ? ` (之前 ${money(a.prev, a.currency)})` : "") })),
      contextMessage: "点这里打开购物计划", priority: 2,
    });
  }
  fresh.forEach((a) => { wl_notified[a.id] = a.price; });
  await chrome.storage.local.set({ wl_notified });
}
chrome.notifications.onClicked.addListener(async (id) => {
  if (!id.startsWith("wl-drop")) return;
  chrome.notifications.clear(id);
  const tabs = await chrome.tabs.query({ url: WL_SITE + "/*" });
  if (tabs.length) {
    await chrome.tabs.update(tabs[0].id, { active: true, url: WL_SITE + "/?tab=wish" });
    await chrome.windows.update(tabs[0].windowId, { focused: true });
  } else {
    await chrome.tabs.create({ url: WL_SITE + "/?tab=wish" });
  }
});
// 网站上点“检查价格”或者打开设置开关时,网站会通知插件
chrome.runtime.onMessage.addListener((m, sender, reply) => {
  if (m && m.type === "check-alerts") checkAlerts();
  // 页面上小提示里点了“改品类”
  if (m && m.type === "set-category" && m.id) {
    (async () => {
      const { wl_key } = await chrome.storage.local.get("wl_key");
      try {
        const r = await fetch(WL_SITE + "/api/items/bump", { method: "POST", headers: { "content-type": "application/json", "x-wearlist-key": wl_key }, body: JSON.stringify({ id: m.id, action: "category", category: m.category }) });
        reply({ ok: r.ok });
        if (r.ok) pingSite();
      } catch (e) { reply({ ok: false }); }
    })();
    return true;
  }
});

// 在购物页面里运行:右下角的小提示(几秒后自己消失;鼠标停在上面时不消失)
function showToast(info) {
  const old = document.getElementById("wearlist-toast");
  if (old) old.remove();
  const host = document.createElement("div");
  host.id = "wearlist-toast";
  host.style.cssText = "position:fixed;right:20px;bottom:20px;z-index:2147483647";
  const root = host.attachShadow({ mode: "open" });
  root.innerHTML = `<style>
    .t{font:13px/1.5 -apple-system,BlinkMacSystemFont,"PingFang SC","Noto Sans SC",sans-serif;color:#1b1b1b;background:#fff;border-radius:14px;box-shadow:0 14px 40px -10px rgba(0,0,0,.35);padding:12px 14px;max-width:320px;animation:in .25s ease}
    @keyframes in{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}
    .h{display:flex;align-items:center;gap:8px}.w{width:22px;height:22px;border-radius:50%;background:#1b1b1b;color:#fff;display:grid;place-items:center;font-size:11px;flex:none}
    .x{margin-left:auto;border:0;background:none;color:#999;cursor:pointer;font-size:14px}
    .m{color:#666;margin-top:2px}.e{border:0;background:none;color:#1b1b1b;text-decoration:underline;cursor:pointer;font:inherit;padding:0;margin-left:4px}
    .c{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}.c button{border:1px solid #ddd;border-radius:999px;background:#fff;padding:3px 10px;cursor:pointer;font:inherit;font-size:12px}
    .c button.on{background:#1b1b1b;color:#fff;border-color:#1b1b1b}.c button:hover{border-color:#1b1b1b}
  </style>
  <div class="t"><div class="h"><span class="w">W</span><b class="s"></b><button class="x" title="关闭">✕</button></div><div class="m"></div><div class="c" hidden></div></div>`;
  const $ = (q) => root.querySelector(q);
  const where = info.status === "own" ? "衣橱" : "购物计划";
  $(".s").textContent = `已收藏到${where} ✓`;
  const setMsg = (cat) => {
    $(".m").innerHTML = "";
    $(".m").append(cat ? `自动分到「${cat}」` : "没认出品类,先放在待整理");
    if (info.cats.length) { const b = document.createElement("button"); b.className = "e"; b.textContent = cat ? "改" : "选一个"; b.onclick = () => { $(".c").hidden = !$(".c").hidden; hold = true; }; $(".m").append(b); }
  };
  setMsg(info.category);
  info.cats.forEach((label, k) => {
    const b = document.createElement("button");
    b.textContent = label;
    if (info.names[k] === info.category) b.className = "on";
    b.onclick = () => {
      chrome.runtime.sendMessage({ type: "set-category", id: info.id, category: info.names[k] }, (r) => {
        if (r && r.ok) { info.category = info.names[k]; setMsg(info.category); $(".m").append(" · 改好啦"); root.querySelectorAll(".c button").forEach((x, j) => x.className = j === k ? "on" : ""); $(".c").hidden = true; hold = false; later(); }
      });
    };
    $(".c").append(b);
  });
  let hold = false, timer = null;
  const later = () => { clearTimeout(timer); timer = setTimeout(() => { if (!hold) host.remove(); }, 5000); };
  host.addEventListener("mouseenter", () => { hold = true; });
  host.addEventListener("mouseleave", () => { hold = !$(".c").hidden; later(); });
  $(".x").onclick = () => host.remove();
  document.documentElement.appendChild(host);
  later();
}
// 标签或“上次的分类”一变,就重新生成菜单
chrome.storage.onChanged.addListener((ch, area) => {
  if (area === "local" && (ch.wl_labels || ch.wl_last || ch.wl_menu)) buildMenus();
});

// 点插件图标:打开(或切换到)你的 Wearlist 网站
chrome.action.onClicked.addListener(openSite);
async function openSite() {
  const tabs = await chrome.tabs.query({ url: WL_SITE + "/*" });
  if (tabs.length) {
    await chrome.tabs.update(tabs[0].id, { active: true });
    await chrome.windows.update(tabs[0].windowId, { focused: true });
  } else {
    await chrome.tabs.create({ url: WL_SITE });
  }
}

function flash(text, color) {
  chrome.action.setBadgeBackgroundColor({ color });
  chrome.action.setBadgeText({ text });
  setTimeout(() => chrome.action.setBadgeText({ text: "" }), 2500);
}

// 在当前商品页里运行:优先读 JSON-LD 商品数据,其次读 og/product 元标签
async function readProduct() {
  const num = (v) => { const n = parseFloat(String(v ?? "").replace(/[^\d.]/g, "")); return n > 0 ? n : null; };
  const out = { url: location.href, brand: location.hostname.replace(/^www\./, "").split(".")[0] };
  const offers = [];
  const ldImages = [];
  let ldCount = 0;
  const walkOffers = (n) => {
    if (!n || typeof n !== "object") return;
    if (Array.isArray(n)) return n.forEach(walkOffers);
    const spec = [].concat(n.priceSpecification || [])[0] || {};
    const p = num(n.price ?? n.lowPrice ?? spec.price);
    if (p) offers.push({ price: p, currency: n.priceCurrency || spec.priceCurrency });
    if (n.offers) walkOffers(n.offers);
  };
  const walk = (n) => {
    if (!n || typeof n !== "object") return;
    if (Array.isArray(n)) return n.forEach(walk);
    const t = [].concat(n["@type"] || []);
    if (t.includes("Product") || t.includes("ProductGroup")) {
      ldCount++;
      if (ldCount > 1) return; // 只读第一件商品(后面的常是“推荐商品”)
      out.name = n.name;
      out.image = [].concat(n.image || [])[0];
      [].concat(n.image || []).forEach((im) => ldImages.push(typeof im === "string" ? im : im && im.url));
      walkOffers(n.offers);
      [].concat(n.hasVariant || []).forEach((v) => v && walkOffers(v.offers));
      return;
    }
    Object.values(n).forEach(walk);
  };
  document.querySelectorAll('script[type="application/ld+json"]').forEach((s) => {
    try { walk(JSON.parse(s.textContent)); } catch (e) {}
  });
  if (offers.length) {
    const best = offers.reduce((a, b) => (b.price < a.price ? b : a));
    out.price = best.price;
    out.currency = best.currency;
  }
  const meta = (p) => (document.querySelector(`meta[property="${p}"],meta[name="${p}"],[itemprop="${p}"][content]`) || {}).content;
  out.name = out.name || meta("og:title") || document.title;
  out.image = (out.image && (typeof out.image === "string" ? out.image : out.image.url)) || meta("og:image");
  // 商品的所有图片:页面里够大的图(通常就是商品图集),用来挑一张没有模特的去抠图
  // 只要商品图集里的图:去掉横幅(太宽)、推荐商品/相关商品/页头页脚里的图,以及离商品标题太远的图
  const OTHER = /recommend|similar|related|also[-_ ]?(like|bought|viewed)|recent|complete[-_ ]?the[-_ ]?look|shop[-_ ]?the[-_ ]?look|you[-_ ]?may|upsell|cross[-_ ]?sell|footer|header|nav|banner|promo|marketing|carousel[-_ ]?reco|reviews?/i;
  const inOther = (el) => {
    for (let e = el, k = 0; e && k < 12; e = e.parentElement, k++) {
      if (/^(HEADER|FOOTER|NAV)$/.test(e.tagName)) return true;
      const sig = [typeof e.className === "string" ? e.className : "", e.id, e.getAttribute && e.getAttribute("aria-label"), e.getAttribute && e.getAttribute("data-testid")].join(" ");
      if (OTHER.test(sig)) return true;
    }
    return false;
  };
  const h1el = document.querySelector("h1");
  const yTitle = h1el ? h1el.getBoundingClientRect().top + scrollY : 0;
  const words = String((out.name || "") + " " + (h1el ? h1el.innerText : "")).toLowerCase().split(/[^a-z0-9\u4e00-\u9fa5]+/).filter((w) => w.length > 2);
  const big = [...document.images]
    .filter((i) => i.naturalWidth >= 300 && i.naturalHeight >= 300 && (i.currentSrc || i.src).startsWith("http"))
    .filter((i) => { const k = i.naturalWidth / i.naturalHeight; return k <= 1.4 && k >= 0.45; })
    .filter((i) => !inOther(i))
    .filter((i) => !h1el || Math.abs(i.getBoundingClientRect().top + scrollY - yTitle) < 1800)
    .map((i) => ({ src: i.currentSrc || i.src, hit: words.filter((w) => (i.alt || "").toLowerCase().includes(w)).length, size: i.naturalWidth * i.naturalHeight }))
    .sort((x, y) => y.hit - x.hit || y.size - x.size)
    .map((x) => x.src);
  out.images = [...new Set([out.image, ...ldImages, ...big].filter((u) => typeof u === "string" && u.startsWith("http")))].slice(0, 8);
  // 官网上可以选颜色的衣服:读出现在选中的是哪个颜色
  out.variant = readVariant();
  out.colors = await readColors();
  out.set = readSet();
  // 用户在官网选了颜色:主图换成这个颜色的图(官网默认的主图可能是别的颜色),这个颜色的图排在最前面
  if (out.variant) {
    const vc = out.colors.find((c) => c.name.toLowerCase() === out.variant.toLowerCase());
    const main = (vc && vc.image) || big[0];
    if (main) {
      out.image = main;
      out.images = [...new Set([main, ...big, ...out.images].filter((u) => typeof u === "string" && u.startsWith("http")))].slice(0, 10);
    }
  }
  if (!out.price) out.price = num(meta("product:price:amount") || meta("og:price:amount") || meta("price"));
  out.currency = out.currency || meta("product:price:currency") || meta("og:price:currency") || meta("priceCurrency") || null;

  // 官网上这件衣服所有的颜色:[{name, swatch(色块小图), image(这个颜色的商品图), url}]
  async function readColors() {
    const clean = (t) => String(t || "").replace(/\s+/g, " ").replace(/^(colou?r|颜色)\s*[:：]?\s*/i, "").replace(/\s*[-–(]?\s*(selected|已选|sold out|售罄|out of stock|unavailable)\)?\s*$/i, "").trim();
    const ok = (t) => t && t.length >= 2 && t.length <= 30 && !/^(xx?s|s|m|l|xx?l|\d+(\.\d+)?|one size|均码|颜色|colou?r|more|更多|\+\s*\d+)$/i.test(t) && !/\d{2,}\s*(cm|mm)|size|尺码|add to|加入/i.test(t);
    const abs = (u) => { try { return u ? new URL(u, location.href).href : null; } catch (e) { return null; } };
    const found = new Map();
    const add = (name, swatch, image, url) => {
      name = clean(name);
      if (!ok(name)) return;
      const k = name.toLowerCase();
      const o = found.get(k) || { name };
      if (swatch && !o.swatch) o.swatch = abs(swatch);
      if (image && !o.image) o.image = abs(image);
      if (url && !o.url && !/^#|javascript:/i.test(url)) o.url = abs(url);
      found.set(k, o);
    };
    // 1) 标准商品数据里的各个款式(颜色 + 图片 + 链接)
    const walk = (n) => {
      if (!n || typeof n !== "object") return;
      if (Array.isArray(n)) return n.forEach(walk);
      [].concat(n.hasVariant || []).forEach((v) => {
        if (v && typeof v.color === "string") {
          const im = [].concat(v.image || [])[0];
          add(v.color, null, typeof im === "string" ? im : im && im.url, v.url || (v.offers && v.offers.url));
        }
      });
      Object.values(n).forEach((x) => typeof x === "object" && walk(x));
    };
    document.querySelectorAll('script[type="application/ld+json"]').forEach((sc) => { try { walk(JSON.parse(sc.textContent)); } catch (e) {} });
    // 2) 页面上的颜色色块
    const sigOf = (e) => [typeof e.className === "string" ? e.className : "", e.id, e.getAttribute("aria-label"), e.getAttribute("name"), e.getAttribute("data-testid")].join(" ");
    const boxes = [...document.querySelectorAll('[class*="swatch" i],[class*="color" i],[class*="colour" i],[id*="color" i],[aria-label*="color" i],[aria-label*="colour" i],[aria-label*="颜色"],[data-testid*="color" i],fieldset,[role="radiogroup"],[role="listbox"]')]
      .filter((e) => /colou?r|swatch|颜色|顏色/i.test(sigOf(e)) && !/size|尺码|尺寸/i.test(sigOf(e)) && !e.closest("header,footer,nav"))
      .filter((e, k, all) => !all.some((o) => o !== e && o.contains(e)))  // 只要最外层的那一块
      .slice(0, 4);
    for (const box of boxes) {
      for (const el of [...box.querySelectorAll('button,a,input,label,li,[role="radio"],[role="option"]')].slice(0, 60)) {
        const img = el.querySelector && el.querySelector("img");
        const lab = el.id && document.querySelector(`label[for="${CSS.escape(el.id)}"]`);
        const name = [el.getAttribute("aria-label"), el.getAttribute("title"), el.getAttribute("data-color"), el.getAttribute("data-colour"), el.getAttribute("data-value"), el.getAttribute("data-name"), el.tagName === "INPUT" ? el.value : null, img && img.alt, lab && (lab.getAttribute("aria-label") || lab.title || lab.innerText), el.childElementCount < 3 ? el.innerText : null].map(clean).find(ok);
        if (!name) continue;
        const bg = (getComputedStyle(el).backgroundImage.match(/url\(["']?([^"')]+)/) || [])[1];
        add(name, (img && (img.currentSrc || img.src)) || bg, el.getAttribute("data-image") || el.getAttribute("data-img") || el.getAttribute("data-src"), el.tagName === "A" ? el.getAttribute("href") : null);
      }
    }
    // 3) Shopify 店铺:商品的 .js 数据里每个颜色都有自己的图
    try {
      const m = location.pathname.match(/\/products\/([^/?#]+)/);
      if (m) {
        const r = await fetch(location.origin + "/products/" + m[1] + ".js", { credentials: "same-origin" });
        if (r.ok) {
          const d = await r.json();
          const ci = (d.options || []).findIndex((o) => /colou?r|颜色/i.test(typeof o === "string" ? o : o.name));
          if (ci >= 0) for (const v of d.variants || []) {
            const name = v["option" + (ci + 1)];
            const im = v.featured_image && (v.featured_image.src || v.featured_image);
            add(name, null, typeof im === "string" ? im : null, d.url ? `${d.url}?variant=${v.id}` : null);
          }
        }
      }
    } catch (e) {}
    // 4) 还没有图的颜色:在页面所有图片(包括还没加载的)里找名字或文件名里带这个颜色的
    const pics = [...document.querySelectorAll("img")].map((i) => ({
      alt: (i.alt || "").toLowerCase(),
      src: i.currentSrc || i.src || i.getAttribute("data-src") || (i.getAttribute("srcset") || i.getAttribute("data-srcset") || "").split(/[\s,]+/)[0] || "",
      big: (i.naturalWidth || i.width || 0) >= 200 || !i.complete || !i.currentSrc,
    })).filter((x) => /^https?:/.test(x.src) && x.big);
    for (const o of found.values()) {
      if (o.image) continue;
      const w = o.name.toLowerCase().trim();
      if (w.length < 3) continue;
      const re = new RegExp("(^|[^a-z])" + w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "[-_ %20]*") + "([^a-z]|$)");
      const hit = pics.find((x) => re.test(x.alt)) || pics.find((x) => re.test(decodeURIComponent(x.src.split("?")[0].toLowerCase())));
      if (hit) o.image = abs(hit.src);
    }
    const list = [...found.values()].slice(0, 30);
    return list.length >= 2 ? list : [];
  }

  // 这件衣服是套装/同系列时,官网上一起列出来的其它单品:[{name, image, url, price}]
  function readSet() {
    const SET = /complete[-_ ]?the[-_ ]?(look|set|outfit)|shop[-_ ]?the[-_ ]?(look|set)|matching|coordinat|wear[-_ ]?it[-_ ]?with|pair[-_ ]?it[-_ ]?with|in[-_ ]?this[-_ ]?(look|set)|the[-_ ]?set|bundle|set[-_ ]?items|套装|同系列|整套|搭配购买|一起买|成套/i;
    const sigOf = (e) => [typeof e.className === "string" ? e.className : "", e.id, e.getAttribute("aria-label"), e.getAttribute("data-testid")].join(" ");
    const boxes = new Set();
    document.querySelectorAll("section,div,aside,ul").forEach((e) => { if (SET.test(sigOf(e)) && !e.closest("header,footer,nav")) boxes.add(e); });
    document.querySelectorAll("h2,h3,h4,h5,p,span").forEach((h) => {
      const t = (h.innerText || "").trim();
      if (t.length < 40 && SET.test(t)) { let b = h.parentElement; for (let k = 0; b && k < 4 && b.querySelectorAll("a img").length < 1; k++) b = b.parentElement; if (b) boxes.add(b); }
    });
    const here = location.origin + location.pathname;
    const priceRe = /(?:US\$|C\$|A\$|HK\$|[¥￥$€£₩])\s?\d[\d,.]*/;
    const out = new Map();
    for (const box of boxes) {
      for (const a of box.querySelectorAll("a[href]")) {
        const img = a.querySelector("img");
        if (!img) continue;
        let u; try { u = new URL(a.href); } catch (e) { continue; }
        if (u.origin + u.pathname === here || out.has(u.origin + u.pathname)) continue;
        const card = a.closest("li,article") || a.parentElement;
        const txt = (card && card.innerText) || "";
        const m = txt.match(priceRe);
        const name = (img.alt || a.title || txt.split("\n").map((x) => x.trim()).find((x) => x.length > 2 && !priceRe.test(x)) || "").slice(0, 80);
        if (!name) continue;
        out.set(u.origin + u.pathname, { name, image: img.currentSrc || img.src, url: u.href, price: m ? parseFloat(m[0].replace(/[^\d.]/g, "")) || null : null });
        if (out.size >= 12) break;
      }
    }
    return [...out.values()];
  }

  function readVariant() {
    const clean = (t) => String(t || "").replace(/\s+/g, " ").replace(/^(selected|current|已选|当前)\s*/i, "").replace(/\s*[-–(]?\s*(selected|已选|sold out|售罄)\)?\s*$/i, "").trim();
    const ok = (t) => t && t.length >= 2 && t.length <= 30 && !/^(xx?s|s|m|l|xx?l|\d+(\.\d+)?|one size|均码|颜色|colou?r)$/i.test(t) && !/\d{2,}\s*(cm|mm)|size|尺码/i.test(t);
    // 1) 页面上写着 “Color: Olive / 颜色:军绿”
    for (const el of document.querySelectorAll("legend,label,span,p,div,dt,h2,h3,h4,strong")) {
      if (el.childElementCount > 3) continue;
      const t = (el.innerText || "").trim();
      if (!t || t.length > 50) continue;
      const m = t.match(/^(?:selected\s+)?(?:colou?r|颜色|顏色)\s*[:：]?\s*\n?\s*(.{2,30})$/i);
      if (m && ok(clean(m[1]))) return clean(m[1]);
    }
    // 2) 颜色色块里被选中的那个
    const sel = document.querySelectorAll('[aria-checked="true"],[aria-pressed="true"],[aria-selected="true"],[aria-current="true"],input:checked,[class*="selected" i],[class*="active" i],[class*="checked" i]');
    for (const el of sel) {
      let box = el, isColor = false;
      for (let k = 0; box && k < 5; k++, box = box.parentElement) {
        const sig = [box.className && box.className.baseVal !== undefined ? box.className.baseVal : box.className, box.id, box.getAttribute && box.getAttribute("aria-label"), box.getAttribute && box.getAttribute("name"), box.getAttribute && box.getAttribute("data-testid")].join(" ");
        if (/size|尺码|尺寸/i.test(sig)) break;
        if (/colou?r|swatch|颜色|顏色/i.test(sig)) { isColor = true; break; }
      }
      if (!isColor) continue;
      const img = el.querySelector && el.querySelector("img");
      const lab = el.id && document.querySelector(`label[for="${CSS.escape(el.id)}"]`);
      for (const c of [el.getAttribute("aria-label"), el.getAttribute("title"), el.getAttribute("data-color"), el.getAttribute("data-value"), el.getAttribute("data-name"), el.value, img && img.alt, lab && (lab.getAttribute("aria-label") || lab.title || lab.innerText), el.innerText]) {
        const v = clean(String(c || "").replace(/^(colou?r|颜色)\s*[:：]?\s*/i, ""));
        if (ok(v)) return v;
      }
    }
    // 3) 网址里的 ?color=
    try { const u = new URL(location.href); const v = clean(u.searchParams.get("color") || u.searchParams.get("colour") || ""); if (ok(v)) return v; } catch (e) {}
    // 4) 标准商品数据里的 color
    for (const s of document.querySelectorAll('script[type="application/ld+json"]')) {
      try {
        const find = (n) => { if (!n || typeof n !== "object") return null; if (Array.isArray(n)) { for (const x of n) { const r = find(x); if (r) return r; } return null; }
          const t = [].concat(n["@type"] || []); if (t.includes("Product") && typeof n.color === "string") return n.color; for (const v of Object.values(n)) { const r = find(v); if (r) return r; } return null; };
        const v = clean(find(JSON.parse(s.textContent)));
        if (ok(v)) return v;
      } catch (e) {}
    }
    return null;
  }

  // 这一页是不是“单件商品的详情页”(列表页上不能这样读,会读成别的衣服的价格)
  const ogType = (meta("og:type") || "").toLowerCase();
  out.isProductPage = ogType.includes("product") || ldCount === 1 ||
    /\/(p|product|products|dp|item|goods)\/|[-_/]p\d{5,}|\/\d{6,}(\.html)?$/i.test(location.pathname);

  // 网页里没有标准商品数据时:在标题附近找标着“价格”的地方(很多网站的 class 里有 price)
  if (!out.price && out.isProductPage) {
    const priceRe = /(?:US\$|C\$|A\$|HK\$|[¥￥$€£₩]|USD|CNY|RMB|EUR|GBP|CAD|AUD|JPY)\s?\d[\d,.]*|\d[\d,.]*\s?(?:[€元]|USD|EUR|CNY|GBP|CAD)/g;
    const toNum = (t) => {
      let v = t.replace(/[^\d.,]/g, "");
      const lc = v.lastIndexOf(","), ld = v.lastIndexOf(".");
      if (lc > -1 && ld > -1) v = lc > ld ? v.replace(/\./g, "").replace(",", ".") : v.replace(/,/g, "");
      else if (lc > -1) v = /,\d{1,2}$/.test(v) ? v.replace(",", ".") : v.replace(/,/g, "");
      const n = parseFloat(v);
      return n > 0 ? n : null;
    };
    const cur = (t) => /€|EUR/.test(t) ? "EUR" : /£|GBP/.test(t) ? "GBP" : /C\$|CAD/.test(t) ? "CAD" : /A\$|AUD/.test(t) ? "AUD" :
      /HK\$/.test(t) ? "HKD" : /₩/.test(t) ? "KRW" : /JPY/.test(t) ? "JPY" : /\$|USD/.test(t) ? "USD" : /[¥￥元]|CNY|RMB/.test(t) ? "CNY" : null;
    const h1 = document.querySelector("h1");
    const y0 = h1 ? h1.getBoundingClientRect().top + scrollY : 0;
    const struck = (el) => {
      for (let e = el, k = 0; e && k < 4; e = e.parentElement, k++) {
        if (/^(S|DEL|STRIKE)$/.test(e.tagName)) return true;
        if (getComputedStyle(e).textDecorationLine.includes("line-through")) return true;
        if (/original|was|compare|strike|regular|list-?price|before/i.test((e.className && e.className.baseVal !== undefined ? e.className.baseVal : e.className) || "")) return true;
      }
      return false;
    };
    let best = null;
    const els = document.querySelectorAll('[itemprop="price"],[data-price],[class*="price" i],[id*="price" i],[data-testid*="price" i],[data-test*="price" i],[data-qa*="price" i]');
    for (const el of els) {
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height) continue;
      if (el.closest("nav,footer,header,[class*='banner' i],[class*='promo' i]")) continue;
      const attr = el.getAttribute("content") || el.getAttribute("data-price");
      const text = (el.innerText || "").trim();
      if (text.length > 60) continue;
      let n = null, c = null;
      const found = text.match(priceRe);
      if (found && !struck(el)) {
        const vals = found.map((t) => ({ n: toNum(t), c: cur(t) })).filter((x) => x.n);
        if (vals.length) { const m = vals.reduce((a, b) => (b.n < a.n ? b : a)); n = m.n; c = m.c; }
      } else if (attr && /^\s*\d[\d.,]*\s*$/.test(attr)) {
        n = toNum(attr);
      }
      if (!n) continue;
      const dist = Math.abs(r.top + scrollY - y0);
      if (dist > 700) continue;
      if (!best || dist < best.dist || (dist === best.dist && n < best.n)) best = { n, c, dist };
    }
    if (best) { out.price = best.n; out.currency = out.currency || best.c; }
  }
  return out;
}


// 在网页里运行:找到被右键点中的那件衣服,读出名称、图片、链接、价格
function readClicked(srcUrl, linkUrl) {
  const imgs = [...document.images];
  let img = srcUrl && imgs.find((i) => i.currentSrc === srcUrl || i.src === srcUrl);
  let a = linkUrl && [...document.links].find((l) => l.href === linkUrl);
  let el = img || a;
  if (!a && img) a = img.closest("a");
  if (!img && a) img = a.querySelector("img");
  // 价格可能写成 $59.99 / ¥299 / 59,99 € / USD 59 / 299元
  const samePageHash = (u) => { try { const x = new URL(u); return x.origin === location.origin && x.pathname === location.pathname && !!x.hash; } catch (e) { return false; } };
  const priceRe = /(?:[¥￥$€£₩]|US\$|C\$|A\$|HK\$|USD|CNY|RMB|EUR|GBP|CAD)\s?\d[\d,.]*|\d[\d,.]*\s?(?:[€元]|USD|EUR|CNY)/g;
  let card = el, text = "";
  for (let n = 0; el && card && n < 6; n++) {
    text = card.innerText || "";
    if (text.length > 800) { text = ""; break; }
    if (text.match(priceRe)) break;
    card = card.parentElement;
  }
  const found = text.match(priceRe) || [];
  const toNum = (s) => {
    let t = s.replace(/[^\d.,]/g, "");
    const lc = t.lastIndexOf(","), ld = t.lastIndexOf(".");
    if (lc > -1 && ld > -1) t = lc > ld ? t.replace(/\./g, "").replace(",", ".") : t.replace(/,/g, "");
    else if (lc > -1) t = /,\d{1,2}$/.test(t) ? t.replace(",", ".") : t.replace(/,/g, "");
    const n = parseFloat(t);
    return n > 0 ? n : null;
  };
  // 打折商品常同时显示原价和现价:取最低的那个作为现价
  const prices = found.map((s) => ({ s, n: toNum(s) })).filter((x) => x.n);
  const best = prices.length ? prices.reduce((x, y) => (y.n < x.n ? y : x)) : null;
  const cur = (s) => /€|EUR/.test(s) ? "EUR" : /£|GBP/.test(s) ? "GBP" : /C\$|CAD/.test(s) ? "CAD" : /A\$/.test(s) ? "AUD" :
    /HK\$/.test(s) ? "HKD" : /₩/.test(s) ? "KRW" : /\$|USD/.test(s) ? "USD" : /[¥￥元]|CNY|RMB/.test(s) ? "CNY" : null;
  const line = text.split("\n").map((s) => s.trim()).find((s) => s && !s.match(priceRe) && s.length > 2);
  const name = (img && img.alt) || (a && (a.title || a.getAttribute("aria-label"))) || line || document.title;
  // 商品卡片里的其它图片(很多网站鼠标移上去会换成另一张,可能就是只有衣服的那张)
  const cardImgs = card && card.querySelectorAll ? [...card.querySelectorAll("img")].map((i) => i.currentSrc || i.src) : [];
  return {
    images: [...new Set([srcUrl, ...cardImgs].filter((u) => typeof u === "string" && u.startsWith("http")))].slice(0, 6),
    name: name.slice(0, 80),
    image: srcUrl || (img && (img.currentSrc || img.src)) || null,
    // 图集里的“放大”链接(指向图片文件、# 或 javascript)不算商品链接
    url: [linkUrl, a && a.href].find((u) => u && /^https?:/.test(u) && !/\.(jpe?g|png|webp|avif|gif)(\?|#|$)/i.test(u) && !samePageHash(u)) || location.href,
    price: best ? best.n : null,
    currency: best ? cur(best.s) : null,
    brand: location.hostname.replace(/^www\./, "").split(".")[0],
  };
}

// 两个链接是不是同一个商品页(忽略 ? 和 # 后面的部分)
function samePage(a, b) {
  try { const x = new URL(a), y = new URL(b); return x.origin === y.origin && x.pathname === y.pathname; } catch (e) { return false; }
}


chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  // 把点中的菜单换算成:状态、品类、季节(用当前的标签)
  let status, category = null, season = null;
  const L = await getLabels();
  if (info.menuItemId === "last") {
    const { wl_last } = await chrome.storage.local.get("wl_last");
    const last = validLast(wl_last, L);
    if (!last) return;
    ({ status, category, season } = last);
  } else {
    const parts = String(info.menuItemId).split("|");
    if (parts.length !== 3) return;
    status = parts[0];
    if (parts[1] !== "") category = (L.categories[+parts[1]] || {}).name || null;
    if (parts[2] !== "") season = seasonsOf(L)[+parts[2]] || null;
  }
  if (!STATUS[status]) return;
  const last = { status, category, season };
  try {
    const clicked = info.srcUrl || info.linkUrl;
    const [{ result: p }] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: clicked ? readClicked : readProduct,
      args: clicked ? [info.srcUrl || null, info.linkUrl || null] : [],
    });
    // 在商品详情页右键时,再读一次页面里的标准商品数据,价格更准
    if (clicked) {
      const [{ result: q }] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: readProduct });
      // 在详情页右键点的是这件商品本身(不是页面下面“推荐商品”的图)
      const onThisProduct = samePage(p.url, tab.url);
      if (onThisProduct && q.price) { p.price = q.price; p.currency = q.currency || p.currency; }
      if (onThisProduct && q.variant) p.variant = q.variant;
      if (onThisProduct) { p.colors = q.colors; p.set = q.set; }
      if (!onThisProduct) q.images = [];
      p.images = [...new Set([...(p.images || []), ...(q.images || [])])].slice(0, 8);
    }
    const { wl_key } = await chrome.storage.local.get("wl_key");
    if (!wl_key) { flash("!", "#b4531a"); openSite(); return; }   // 还没连接账号:去网站登录一次
    // 先问网站:这件是不是已经有了?有的话在页面上弹个提示,让用户决定还要不要加
    try {
      const c = await fetch(WL_SITE + "/api/items/check", {
        method: "POST",
        headers: { "content-type": "application/json", "x-wearlist-key": wl_key },
        body: JSON.stringify({ name: p.name, brand: p.brand, url: p.url, image: p.image, variant: p.variant || null }),
      });
      if (c.ok) {
        const { dupes, colors } = await c.json();
        const ask = async (m) => {
          try { const [{ result }] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: (x) => confirm(x), args: [m] }); return result; } catch (e) { return true; }
        };
        // 同一款、别的颜色:每个颜色算一件,只是提醒一下
        if ((!dupes || !dupes.length) && colors && colors.length) {
          const had = colors.map((x) => `「${x.variant}」(${x.status === "own" ? "已拥有" : "想买"})`).join("、");
          if (!(await ask(`这件你已经收藏过 ${had} 了。\n\n这次是「${p.variant}」,要再添加这个颜色吗?`))) { flash("×", "#8a8984"); return; }
        }
        if (dupes && dupes.length) {
          // 已经有这一件了:按“已有的在哪”和“这次收藏成什么”分三种情况问
          const same = dupes.find((x) => x.status === status);
          const wantOne = dupes.find((x) => x.status === "want");
          const bump = async (id, action) => {
            const b = await fetch(WL_SITE + "/api/items/bump", { method: "POST", headers: { "content-type": "application/json", "x-wearlist-key": wl_key }, body: JSON.stringify({ id, action }) });
            return b.ok;
          };
          const done = () => { flash("✓", "#2447d6"); chrome.storage.local.set({ wl_last: last }); pingSite(); };
          if (status === "own" && wantOne && !same) {
            // 购物计划里有,这次收藏成已拥有:多半是买到了
            if (await ask(`你的购物计划里已经有这件「${wantOne.name}」了 🎉 是买到了吗?\n\n确定:把购物计划里的这件移到「已拥有」\n取消:不移动,看看别的选项`)) {
              if (await bump(wantOne.id, "own")) return done();
            } else if (!(await ask("那要另外再添加一件到「已拥有」吗?"))) { flash("×", "#8a8984"); return; }
            p.dup_of = wantOne.id;
          } else if (same) {
            const where = same.status === "own" ? "衣橱(已拥有)" : "购物计划";
            const n = same.qty || 1;
            if (!(await ask(`你的${where}里已经有这件「${same.name}」了(现在 ${n} 件)。\n\n要再添加第二件吗?(会变成 ${n + 1} 件)`))) { flash("×", "#8a8984"); return; }
            if (await bump(same.id, "qty")) return done();
            p.dup_of = same.id; // 网站还没更新到有“件数”时,照旧另存一件
          } else {
            const d = dupes[0];
            if (!(await ask(`你已经拥有这件「${d.name}」了。\n\n还要加到购物计划,再买一件吗?`))) { flash("×", "#8a8984"); return; }
            p.dup_of = d.id;
          }
        }
      }
    } catch (e) {} // 网站还没更新到有这个功能时,照常收藏
    const r = await fetch(WL_SITE + "/api/items", {
      method: "POST",
      headers: { "content-type": "application/json", "x-wearlist-key": wl_key },
      body: JSON.stringify({ ...p, ...last }),
    });
    if (!r.ok) throw new Error("http " + r.status);
    flash("✓", "#2447d6");
    pingSite();
    const j = await r.json().catch(() => ({}));
    // 在购物页面右下角弹个小提示:收藏到哪了、自动分到哪个品类,认错了可以当场改
    if (j.id) {
      const cats = (L.categories || []).map((c) => (c.icon ? c.icon + " " : "") + c.name);
      chrome.scripting.executeScript({ target: { tabId: tab.id }, func: showToast, args: [{ id: j.id, status, category: j.category || null, cats, names: (L.categories || []).map((c) => c.name) }] }).catch(() => {});
    }
    const save = { wl_last: last };
    if (okLabels(j.labels) && JSON.stringify(j.labels) !== JSON.stringify(L)) save.wl_labels = j.labels; // 顺便同步最新标签
    chrome.storage.local.set(save);
  } catch (e) {
    flash("!", "#b4531a");
  }
});
