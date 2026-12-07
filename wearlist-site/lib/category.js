// 根据衣服名字(和链接)猜品类,用每个品类自己的“识别关键词”。猜不出返回 null(网站里显示“待整理”)。
// 规则:英文关键词按整词匹配(boot 不会匹配 bootcut;复数 s/es 也算);中文按包含匹配。
// 好几个都匹配时,选在名字里最靠后的那个词 —— 名字的最后通常才是衣服本身,
// 比如 "Denim Jacket" 是外套、"Hoodie Jacket" 也是外套、"Short Sleeve Shirt" 是上衣。
const norm = (t) => String(t || '').toLowerCase().replace(/[-_/+.,|()]/g, ' ').replace(/\s+/g, ' ');
const esc = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function guessCategory(categories, ...texts) {
  for (const t of texts) {
    if (!t) continue;
    const s = ' ' + norm(t) + ' ';
    let best = null;
    for (const c of categories || []) {
      for (const k of c.keywords || []) {
        const kk = norm(k).trim();
        if (!kk) continue;
        const ascii = /^[\x00-\x7f]+$/.test(kk);
        const re = new RegExp(ascii ? `\\b${esc(kk)}(e?s)?\\b` : esc(kk), 'gi');
        let m;
        while ((m = re.exec(s))) {
          const end = m.index + m[0].length;
          if (!best || end > best.end || (end === best.end && kk.length > best.len)) best = { end, len: kk.length, name: c.name };
          if (!m[0].length) re.lastIndex++;
        }
      }
    }
    if (best) return best.name;
  }
  return null;
}
