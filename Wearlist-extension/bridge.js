// 只在你的 Wearlist 网站上运行:从网站接收你的专属密钥和分类标签,存进插件
// 标签一存进来,插件就会重新生成右键菜单
window.addEventListener("message", (e) => {
  if (e.source !== window || !e.data || e.data.source !== "wearlist-site" || !e.data.key) return;
  const v = { wl_key: e.data.key };
  const L = e.data.labels;
  if (L && Array.isArray(L.seasons) && Array.isArray(L.categories)) v.wl_labels = L;
  if (typeof e.data.notify === "boolean") v.wl_notify = e.data.notify;
  if (["quick", "standard", "detail"].includes(e.data.menu)) v.wl_menu = e.data.menu;   // 设置里的“右键菜单”档位       // 设置里的“降价通知”开关
  if (e.data.checkAlerts) chrome.runtime.sendMessage({ type: "check-alerts" }).catch(() => {}); // 刚查完价格:马上看看要不要通知
  chrome.storage.local.set(v, () =>
    window.postMessage({ source: "wearlist-ext", type: "saved" }, window.location.origin));
});
window.postMessage({ source: "wearlist-ext", type: "hello" }, window.location.origin);
// 插件刚收藏了衣服:告诉网页马上更新
chrome.runtime.onMessage.addListener((m) => {
  if (m && m.type === "wl-refresh") window.postMessage({ source: "wearlist-ext", type: "refresh" }, window.location.origin);
});
