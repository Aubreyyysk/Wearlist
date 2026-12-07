// AI 抠图:在浏览器里运行一个“衣服分割”模型(免费,不用注册)。
// 第一次使用会下载模型(约几十 MB),之后浏览器会记住,不用重复下载。
// 模型能认出:上衣、裤子、裙子、连衣裙、鞋、包、帽子、围巾、腰带,以及人的脸、头发、手臂、腿。
// 做法:
//   1. 一件衣服有好几张商品图时,先挑“没有模特”的那张(比如平铺图),直接去掉背景;
//   2. 都有模特的话,挑衣服露出最多的那张,只把衣服本身抠出来;
//   3. 裁掉多余的空白,存成透明底的图片。
// 授权提醒:这个模型(mattmdjaga/segformer_b2_clothes)只能个人/研究使用,商用要换模型。

const CDN = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.5.2';
const MODEL = 'Xenova/segformer_b2_clothes';
const SEG_SIZE = 640; // 送进模型的图片最长边(越大越准但越慢)

const PERSON = ['Hair', 'Face', 'Left-leg', 'Right-leg', 'Left-arm', 'Right-arm'];
const CLOTHES = ['Hat', 'Upper-clothes', 'Skirt', 'Pants', 'Dress', 'Belt', 'Left-shoe', 'Right-shoe', 'Bag', 'Scarf'];

// 模型的类别 ↔ 用户自己的品类(按品类名字和识别关键词判断属于哪一组)
const GROUPS = [
  ['shoes', ['Left-shoe', 'Right-shoe'], /shoe|sneaker|boot|loafer|sandal|heel|trainer|slipper|footwear|鞋|靴/i],
  ['bag', ['Bag'], /bag|tote|backpack|purse|clutch|handbag|包/i],
  ['hat', ['Hat'], /hat|cap|beanie|帽/i],
  ['scarf', ['Scarf'], /scarf|围巾/i],
  ['belt', ['Belt'], /belt|腰带/i],
  ['dress', ['Dress', 'Skirt'], /dress|gown|skirt|裙/i],
  ['pants', ['Pants'], /pant|trouser|jean|short|legging|jogger|chino|bottom|裤/i],
  ['upper', ['Upper-clothes'], /shirt|tee|top|blouse|sweater|hoodie|coat|jacket|parka|blazer|cardigan|knit|polo|outerwear|上衣|衬衫|卫衣|毛衣|外套|夹克|大衣|风衣|羽绒|针织|开衫|背心/i],
];
const catText = (c) => (c ? `${c.name} ${(c.keywords || []).join(' ')}` : '');
export function groupOf(cat) {
  if (!cat) return null;
  const byName = GROUPS.find(([, , re]) => re.test(cat.name));
  if (byName) return byName[0];
  const t = catText(cat);
  const g = GROUPS.find(([, , re]) => re.test(t));
  return g ? g[0] : null;
}
const classesOf = (group) => (GROUPS.find(([g]) => g === group) || [null, CLOTHES])[1];

// ---------- 加载模型(只加载一次;测试时可以换成假的) ----------
let segP = null;
let customSeg = null;
export function __setSegmenter(fn) { customSeg = fn; }
// AI 模型放在“后台线程”(Web Worker)里跑:算得再久,网页也不会卡。
// 电脑支持 WebGPU 时用显卡算(快很多),不支持就用 CPU。后台线程用不了时,退回原来的做法。
const WORKER_SRC = `
let pipeP = null, gpu = false;
async function getPipe(id, noGpu) {
  if (!pipeP) pipeP = (async () => {
    const T = await import('${CDN}');
    T.env.allowLocalModels = false;
    const progress_callback = (p) => p.status === 'progress' && p.total > 1e6 && self.postMessage({ id, progress: Math.round(p.progress || 0) });
    let pipe;
    try { if (!noGpu && self.navigator && navigator.gpu) { pipe = await T.pipeline('image-segmentation', '${MODEL}', { device: 'webgpu', progress_callback }); gpu = true; } } catch (e) { pipe = null; gpu = false; }
    if (!pipe) pipe = await T.pipeline('image-segmentation', '${MODEL}', { progress_callback });
    return { T, pipe };
  })();
  return pipeP;
}
self.onmessage = async (e) => {
  const { id, w, h, data } = e.data;
  try {
    let { T, pipe } = await getPipe(id);
    const img = () => new T.RawImage(new Uint8ClampedArray(data), w, h, 4);
    let out;
    try { out = await pipe(img()); } catch (err) {
      if (!gpu) throw err;
      // 显卡算出错了:换成 CPU 再算一次
      pipeP = null; gpu = false;
      ({ T, pipe } = await getPipe(id, true));
      out = await pipe(img());
    }
    const masks = {}, bufs = [];
    for (const o of out) {
      const m = o.mask, a = new Uint8Array(w * h);
      const sx = m.width / w, sy = m.height / h, ch = m.channels || 1;
      for (let y = 0; y < h; y++) {
        const my = Math.min(m.height - 1, Math.floor(y * sy));
        for (let x = 0; x < w; x++) a[y * w + x] = m.data[(my * m.width + Math.min(m.width - 1, Math.floor(x * sx))) * ch] > 127 ? 1 : 0;
      }
      masks[o.label] = a; bufs.push(a.buffer);
    }
    self.postMessage({ id, masks }, bufs);
  } catch (err) { self.postMessage({ id, error: String(err && err.message || err) }); }
};`;
let worker = null, wid = 0;
const waiting = new Map();
function workerSeg(onProgress) {
  if (!worker) {
    worker = new Worker(URL.createObjectURL(new Blob([WORKER_SRC], { type: 'text/javascript' })), { type: 'module' });
    worker.onmessage = (e) => {
      const w = waiting.get(e.data.id);
      if (!w) return;
      if (e.data.progress != null) return w.onProgress && w.onProgress(e.data.progress);
      waiting.delete(e.data.id);
      if (e.data.error) w.reject(new Error(e.data.error)); else w.resolve(e.data.masks);
    };
    worker.onerror = (e) => { for (const w of waiting.values()) w.reject(new Error('后台线程出错')); waiting.clear(); worker = null; e.preventDefault && e.preventDefault(); };
  }
  return (canvas) => new Promise((resolve, reject) => {
    const id = ++wid;
    const img = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);
    waiting.set(id, { resolve, reject, onProgress });
    worker.postMessage({ id, w: canvas.width, h: canvas.height, data: img.data.buffer }, [img.data.buffer]);
  });
}
// 原来的做法:在网页里直接跑(会卡一点,只在后台线程用不了时用)
function mainThreadSeg(onProgress) {
  return (async () => {
    const T = await new Function('u', 'return import(u)')(CDN);
    T.env.allowLocalModels = false;
    const pipe = await T.pipeline('image-segmentation', MODEL, {
      progress_callback: (p) => onProgress && p.status === 'progress' && p.total > 1e6 && onProgress(Math.round(p.progress || 0)),
    });
    return async (canvas) => {
      const out = await pipe(T.RawImage.fromCanvas(canvas));
      const masks = {};
      for (const o of out) {
        const m = o.mask;
        const a = new Uint8Array(canvas.width * canvas.height);
        const sx = m.width / canvas.width, sy = m.height / canvas.height, ch = m.channels || 1;
        for (let y = 0; y < canvas.height; y++) {
          const my = Math.min(m.height - 1, Math.floor(y * sy));
          for (let x = 0; x < canvas.width; x++) a[y * canvas.width + x] = m.data[(my * m.width + Math.min(m.width - 1, Math.floor(x * sx))) * ch] > 127 ? 1 : 0;
        }
        masks[o.label] = a;
      }
      return masks;
    };
  })();
}
export function loadModel(onProgress) {
  if (customSeg) return Promise.resolve(customSeg);
  if (!segP) {
    segP = (async () => {
      if (typeof Worker !== 'undefined') {
        try {
          const seg = workerSeg(onProgress);
          // 先用一张小图试一下,确认后台线程能用(顺便把模型下载好)
          const t = document.createElement('canvas'); t.width = t.height = 8;
          await seg(t);
          return seg;
        } catch (e) { if (worker) { worker.terminate(); worker = null; } }
      }
      return mainThreadSeg(onProgress);
    })();
    segP.catch(() => { segP = null; }); // 下载失败的话,下次可以再试
  }
  return segP;
}

// ---------- 读图 ----------
// 别的网站的图片要经过我们自己的服务器转一下(/api/img),浏览器才允许读取像素
// 有些格式(比如 SVG)快速解码器读不了,就换用普通的图片元素来读
async function decode(blob) {
  try { return await createImageBitmap(blob); } catch {
    const url = URL.createObjectURL(blob);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      const c = document.createElement('canvas');
      c.width = img.naturalWidth || 600; c.height = img.naturalHeight || 800;
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      return c;
    } finally { URL.revokeObjectURL(url); }
  }
}
export async function loadBitmap(src, token) {
  if (src instanceof Blob) return decode(src);
  const own = src.startsWith('blob:') || src.startsWith('data:') || src.startsWith(location.origin) || /\.supabase\.co\//.test(src);
  const url = own ? src : '/api/img?url=' + encodeURIComponent(src);
  const r = await fetch(url, { headers: !own && token ? { authorization: 'Bearer ' + token } : {} });
  if (!r.ok) throw new Error('图片读取失败');
  return decode(await r.blob());
}
function toCanvas(bmp, max) {
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(bmp.width * k));
  c.height = Math.max(1, Math.round(bmp.height * k));
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  return c;
}

// ---------- 小工具 ----------
const area = (m) => { let n = 0; for (let i = 0; i < m.length; i++) n += m[i]; return n; };
function union(masks, names, len) {
  const u = new Uint8Array(len);
  for (const n of names) { const m = masks[n]; if (m) for (let i = 0; i < len; i++) if (m[i]) u[i] = 1; }
  return u;
}
// 只保留大块的区域(去掉零碎的小点);鞋这种左右两只的,两块都会保留
function keepBig(mask, w, h) {
  const lab = new Int32Array(w * h).fill(-1);
  const sizes = [];
  const stack = [];
  for (let i = 0; i < w * h; i++) {
    if (!mask[i] || lab[i] >= 0) continue;
    const id = sizes.length;
    let n = 0;
    lab[i] = id; stack.push(i);
    while (stack.length) {
      const p = stack.pop(); n++;
      const x = p % w, y = (p / w) | 0;
      const nb = [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, y > 0 ? p - w : -1, y < h - 1 ? p + w : -1];
      for (const q of nb) if (q >= 0 && mask[q] && lab[q] < 0) { lab[q] = id; stack.push(q); }
    }
    sizes.push(n);
  }
  if (!sizes.length) return mask;
  const max = Math.max(...sizes);
  const out = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) if (lab[i] >= 0 && sizes[lab[i]] >= max * 0.15) out[i] = 1;
  return out;
}
// 背景是不是一整片纯色(棚拍、白底商品图)
function borderInfo(canvas) {
  const { width: w, height: h } = canvas;
  const d = canvas.getContext('2d').getImageData(0, 0, w, h).data;
  const px = [];
  const step = Math.max(1, Math.floor(Math.min(w, h) / 60));
  for (let x = 0; x < w; x += step) { px.push((0 * w + x) * 4, ((h - 1) * w + x) * 4); }
  for (let y = 0; y < h; y += step) { px.push((y * w) * 4, (y * w + w - 1) * 4); }
  let r = 0, g = 0, b = 0;
  for (const i of px) { r += d[i]; g += d[i + 1]; b += d[i + 2]; }
  r /= px.length; g /= px.length; b /= px.length;
  let dev = 0;
  for (const i of px) dev += Math.abs(d[i] - r) + Math.abs(d[i + 1] - g) + Math.abs(d[i + 2] - b);
  return { uniform: dev / px.length < 24, color: [r, g, b], data: d };
}
// 从四条边往里“灌水”,和背景颜色接近的都算背景
function floodBackground({ color, data }, w, h, tol = 34) {
  const bg = new Uint8Array(w * h);
  const near = (i) => Math.abs(data[i * 4] - color[0]) + Math.abs(data[i * 4 + 1] - color[1]) + Math.abs(data[i * 4 + 2] - color[2]) < tol;
  const stack = [];
  const push = (i) => { if (!bg[i] && near(i)) { bg[i] = 1; stack.push(i); } };
  for (let x = 0; x < w; x++) { push(x); push((h - 1) * w + x); }
  for (let y = 0; y < h; y++) { push(y * w); push(y * w + w - 1); }
  while (stack.length) {
    const p = stack.pop();
    const x = p % w, y = (p / w) | 0;
    if (x > 0) push(p - 1);
    if (x < w - 1) push(p + 1);
    if (y > 0) push(p - w);
    if (y < h - 1) push(p + w);
  }
  const fg = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) fg[i] = bg[i] ? 0 : 1;
  return fg;
}

// ---------- 分析一张图 ----------
async function analyze(seg, bmp, group) {
  const c = toCanvas(bmp, SEG_SIZE);
  const w = c.width, h = c.height, len = w * h;
  const masks = await seg(c);
  const person = area(union(masks, PERSON, len)) / len;
  const wanted = classesOf(group);
  const target = union(masks, wanted, len);
  const targetArea = area(target) / len;
  const anyClothes = area(union(masks, CLOTHES, len)) / len;
  const border = borderInfo(c);
  // 哪一类衣服面积最大(拍照识别品类时用)
  const sizes = {};
  for (const [g, cls] of GROUPS) sizes[g] = area(union(masks, cls, len)) / len;
  return { bmp, c, w, h, masks, person, target, targetArea, anyClothes, border, sizes };
}

// ---------- 抠出来、裁好、导出 ----------
function render(a, mask) {
  const { w, h, bmp } = a;
  // 小尺寸的遮罩 → 放大到原图尺寸,边缘稍微柔化
  const mc = document.createElement('canvas');
  mc.width = w; mc.height = h;
  const mctx = mc.getContext('2d');
  const id = mctx.createImageData(w, h);
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let i = 0; i < w * h; i++) {
    if (!mask[i]) continue;
    id.data[i * 4 + 3] = 255;
    const x = i % w, y = (i / w) | 0;
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  if (x1 < 0) return null;
  mctx.putImageData(id, 0, 0);

  const big = toCanvas(bmp, 1000);
  const k = big.width / w;
  const pad = Math.round(Math.max(x1 - x0, y1 - y0) * 0.04);
  const cx0 = Math.max(0, Math.floor((x0 - pad) * k)), cy0 = Math.max(0, Math.floor((y0 - pad) * k));
  const cx1 = Math.min(big.width, Math.ceil((x1 + 1 + pad) * k)), cy1 = Math.min(big.height, Math.ceil((y1 + 1 + pad) * k));

  const full = document.createElement('canvas');
  full.width = big.width; full.height = big.height;
  const f = full.getContext('2d');
  f.drawImage(big, 0, 0);
  f.globalCompositeOperation = 'destination-in';
  f.filter = `blur(${Math.max(0.6, k * 0.8)}px)`;
  f.imageSmoothingEnabled = true;
  f.drawImage(mc, 0, 0, big.width, big.height);

  const out = document.createElement('canvas');
  out.width = cx1 - cx0; out.height = cy1 - cy0;
  out.getContext('2d').drawImage(full, cx0, cy0, out.width, out.height, 0, 0, out.width, out.height);
  return out;
}
const toBlob = (c, type = 'image/png', q) => new Promise((res) => c.toBlob(res, type, q));

// ---------- 识别颜色 ----------
const COLORS = [
  ['黑色', 25, 25, 25], ['白色', 242, 242, 240], ['浅灰', 200, 200, 198], ['灰色', 135, 135, 135], ['米色', 232, 220, 196],
  ['卡其', 195, 176, 145], ['驼色', 184, 134, 91], ['棕色', 111, 78, 55], ['棕色', 74, 58, 46], ['红色', 192, 40, 45], ['酒红', 114, 47, 55],
  ['粉色', 240, 170, 190], ['橙色', 232, 119, 46], ['黄色', 240, 205, 60], ['绿色', 74, 124, 89], ['军绿', 89, 96, 59],
  ['浅蓝', 158, 197, 232], ['蓝色', 47, 109, 181], ['牛仔蓝', 74, 106, 138], ['藏青', 31, 42, 68], ['紫色', 122, 79, 163],
];
export function colorName(canvas) {
  const { width: w, height: h } = canvas;
  const d = canvas.getContext('2d').getImageData(0, 0, w, h).data;
  const votes = {};
  const step = Math.max(1, Math.floor((w * h) / 20000));
  for (let i = 0; i < w * h; i += step) {
    if (d[i * 4 + 3] < 200) continue;
    const r = d[i * 4], g = d[i * 4 + 1], b = d[i * 4 + 2];
    // 几乎没有色彩的像素(黑白灰),只按深浅分,免得深灰被认成藏青
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    if (mx - mn < 16) { const k = mx < 70 ? '黑色' : mx < 170 ? '灰色' : mx < 228 ? '浅灰' : '白色'; votes[k] = (votes[k] || 0) + 1; continue; }
    let best = null, bd = 1e9;
    for (const [n, cr, cg, cb] of COLORS) {
      const dd = 2 * (r - cr) ** 2 + 4 * (g - cg) ** 2 + 3 * (b - cb) ** 2;
      if (dd < bd) { bd = dd; best = n; }
    }
    votes[best] = (votes[best] || 0) + 1;
  }
  const top = Object.entries(votes).sort((a, b) => b[1] - a[1])[0];
  return top ? top[0] : '';
}

// ---------- 对外:识别一张图里衣服的颜色(资料卡用) ----------
// 抠好的图:透明的地方自动跳过;普通照片:只看中间那块,并去掉和四个角颜色接近的背景
export async function colorOf(src, token, cut) {
  const c = toCanvas(await loadBitmap(src, token), 240);
  if (cut) return colorName(c);
  const { width: w, height: h } = c;
  const x0 = Math.round(w * 0.25), y0 = Math.round(h * 0.2), cw = Math.max(1, Math.round(w * 0.5)), ch = Math.max(1, Math.round(h * 0.5));
  const ctx = c.getContext('2d');
  const all = ctx.getImageData(0, 0, w, h).data;
  const corner = [[0, 0], [w - 1, 0], [0, h - 1], [w - 1, h - 1]].map(([x, y]) => all.slice((y * w + x) * 4, (y * w + x) * 4 + 3));
  const img = ctx.getImageData(x0, y0, cw, ch);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    if (corner.some((k) => Math.abs(d[i] - k[0]) + Math.abs(d[i + 1] - k[1]) + Math.abs(d[i + 2] - k[2]) < 40)) d[i + 3] = 0;
  }
  const o = document.createElement('canvas');
  o.width = cw; o.height = ch;
  o.getContext('2d').putImageData(img, 0, 0);
  return colorName(o);
}

// ---------- 对外:给收藏的衣服抠图 ----------
// sources:候选图片网址;category:这件衣服的品类(用户的品类对象,可以为空)
// 返回 { blob, source } 或 null(抠不出来)
// 颜色是不是差不多(白色和米色、浅灰算一类,黑色和藏青算一类……)
const FAM = { 白色: 'w', 米色: 'w', 浅灰: 'w', 黑色: 'k', 藏青: 'k', 灰色: 'g', 卡其: 'b', 驼色: 'b', 棕色: 'b', 红色: 'r', 酒红: 'r', 粉色: 'r', 橙色: 'y', 黄色: 'y', 绿色: 'n', 军绿: 'n', 浅蓝: 'u', 蓝色: 'u', 牛仔蓝: 'u', 紫色: 'p' };
export const nearColor = (a, b) => !!a && !!b && (a === b || FAM[a] === FAM[b] || (a === '灰色' && b === '浅灰') || (a === '浅灰' && b === '灰色'));
// 图里“这件衣服”那部分是什么颜色
function maskedColor(a) {
  const mask = a.targetArea > 0.02 ? a.target : union(a.masks, CLOTHES, a.w * a.h);
  const c = document.createElement('canvas');
  c.width = a.w; c.height = a.h;
  const g = c.getContext('2d');
  g.drawImage(a.c, 0, 0);
  const d = g.getImageData(0, 0, a.w, a.h);
  for (let i = 0; i < a.w * a.h; i++) if (!mask[i]) d.data[i * 4 + 3] = 0;
  g.putImageData(d, 0, 0);
  return colorName(c);
}

// 返回:{ flat, model } —— 找到了“只有衣服”的平铺图,就不用抠图(model 是模特穿着的那张);
//       或者 { blob, source, canvas } —— 只有模特图时,AI 把衣服抠出来;或者 null
// wantColor:用户在官网选的颜色,只用这个颜色的图;noFlat:用户点了“用这张 AI 抠图”,一定要抠
export async function cutoutItem(sources, category, { token, onProgress, wantColor, noFlat } = {}) {
  const seg = await loadModel(onProgress);
  const group = groupOf(category);
  const list = [];
  for (const src of [...new Set(sources)].filter(Boolean).slice(0, 10)) {
    try { list.push({ src, ...(await analyze(seg, await loadBitmap(src, token), group)) }); } catch { /* 这张读不到就跳过 */ }
    // 已经找到一张很合适的平铺图(没有模特、背景干净、衣服就是主角),后面的就不用再看了,省时间
    const a = list[list.length - 1];
    if (a && a.src === src && a.person < 0.01 && a.border.uniform && (group ? a.targetArea > 0.08 : a.anyClothes > 0.08) && a.w / a.h <= 1.5
      && (!wantColor || nearColor(maskedColor(a), wantColor))) break;
    await new Promise((r) => setTimeout(r, 30)); // 让网页喘口气
  }
  if (!list.length) return null;
  // 知道是什么衣服(比如裤子)时:只用“这件衣服是画面主角”的图。
  // 去掉横幅,也去掉别的衣服比它大得多的图(比如图里主要是一件卫衣,裤子只露一点)
  let cand = list.filter((a) => a.w / a.h <= 1.5);
  if (group) {
    const main = cand.filter((a) => {
      const other = Math.max(0, ...Object.entries(a.sizes).filter(([g]) => g !== group).map(([, v]) => v));
      return a.targetArea >= 0.02 && a.targetArea >= 0.6 * other;
    });
    if (main.length) cand = main;
  }
  if (!cand.length) cand = list;
  // 用户选了颜色:只用这个颜色的图(比如选了白色,就不要黄色的那张平铺图)
  if (wantColor) {
    cand.forEach((a) => { a.col = maskedColor(a); });
    const same = cand.filter((a) => nearColor(a.col, wantColor));
    if (same.length) cand = same;
  }
  // 有“只有衣服”的平铺图(没有模特、背景干净):直接用它,不用 AI 抠图;再记下一张模特穿着的,让用户自己选
  if (!noFlat) {
    const flats = cand.filter((a) => a.person < 0.01 && a.border.uniform && (group ? a.targetArea > 0.05 : a.anyClothes > 0.05));
    if (flats.length) {
      const f = flats.sort((a, b) => (group ? b.targetArea - a.targetArea : b.anyClothes - a.anyClothes))[0];
      const m = cand.filter((a) => a.person >= 0.03 && a.targetArea > 0.02).sort((a, b) => b.targetArea - a.targetArea)[0];
      return { flat: f.src, model: m ? m.src : null };
    }
  }
  // 没有模特(几乎看不到人)、而且有衣服的图,优先
  const flat = cand.filter((a) => a.person < 0.01 && (a.anyClothes > 0.04 || a.border.uniform));
  const pick = flat.length
    ? flat.sort((a, b) => Number(b.border.uniform) - Number(a.border.uniform) || (group ? b.targetArea - a.targetArea : b.anyClothes - a.anyClothes))[0]
    : cand.sort((a, b) => b.targetArea - a.targetArea)[0];
  const len = pick.w * pick.h;
  const aiMask = pick.targetArea > 0.02 ? pick.target : union(pick.masks, CLOTHES, len); // AI 认出的衣服轮廓
  let mask;
  if (pick.person < 0.01 && pick.border.uniform) {
    // 白底平铺图:直接去背景,边缘最干净。
    // 但白衣服放在白底上,会被当成背景一起去掉 —— 这时改用 AI 认出的衣服轮廓
    mask = keepBig(floodBackground(pick.border, pick.w, pick.h), pick.w, pick.h);
    if (area(mask) < Math.max(0.02 * len, 0.5 * area(aiMask))) mask = keepBig(aiMask, pick.w, pick.h);
  } else {
    mask = keepBig(aiMask, pick.w, pick.h); // 有模特:只要这件衣服
  }
  if (area(mask) / (pick.w * pick.h) < 0.02) return null;
  const out = render(pick, mask);
  if (!out) return null;
  return { blob: await toBlob(out), source: pick.src, canvas: out };
}

// ---------- 对外:拍照识别 ----------
// 返回 { cutBlob, photoBlob, group, color } ;group 是模型认出的衣服类型(upper/pants/dress/shoes/bag/...)
export async function scanPhoto(file, { onProgress } = {}) {
  const seg = await loadModel(onProgress);
  const bmp = await decode(file);
  const photo = toCanvas(bmp, 1400);
  const photoBlob = await toBlob(photo, 'image/jpeg', 0.86);
  const a = await analyze(seg, bmp, null);
  // 面积最大的那一类衣服,就是拍的这件
  const [group, size] = Object.entries(a.sizes).sort((x, y) => y[1] - x[1])[0] || [];
  let mask;
  if (size > 0.03) mask = union(a.masks, classesOf(group), a.w * a.h);
  else if (a.border.uniform) mask = floodBackground(a.border, a.w, a.h);
  else mask = union(a.masks, CLOTHES, a.w * a.h);
  mask = keepBig(mask, a.w, a.h);
  if (area(mask) / (a.w * a.h) < 0.02 && a.border.uniform) mask = keepBig(floodBackground(a.border, a.w, a.h), a.w, a.h);
  const out = area(mask) / (a.w * a.h) >= 0.02 ? render(a, mask) : null;
  return {
    cutBlob: out ? await toBlob(out) : null,
    photoBlob,
    group: size > 0.03 ? group : null,
    color: out ? colorName(out) : '',
  };
}

// 按模型认出的类型,找用户自己最合适的品类
export function categoryForGroup(categories, group) {
  if (!group) return null;
  const c = categories.find((x) => groupOf(x) === group);
  return c ? c.name : null;
}
