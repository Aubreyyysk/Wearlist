'use client';
import { Fragment, useEffect, useState, useCallback, useRef } from 'react';
import { supabase } from '../lib/supabase';
import { cutoutItem, scanPhoto, categoryForGroup, colorOf, colorName, groupOf, loadBitmap } from '../lib/cutout';
import { greeting, getWeather, weatherLine, WEATHER_CHIPS, OCCASIONS, MOODS, moodReply, compliment, beautyTips, WEATHER_RE, WEATHER_ORDER, OCC_RE, MOOD_RE, DECIDE_RE, AGAIN_RE, SAVE_RE, LOOK_RE, RESTART_RE, feeling, empathy, smallTalk, confused, understand, ackLine, HELP_TEXT, hairList, makeupList, beautyPick } from '../lib/stylist';
import { ATTR_FIELDS, COLOR_HEX, NEUTRAL, STYLES, guessAttrs, mergeAuto, colorFromName } from '../lib/attrs';
import { GENDERS, UNDERTONES, PALETTES, LOOKS, ruleOf, colorScore, colorSummary } from '../lib/style';
import { sameItem, findColors } from '../lib/dupes';
import { upcomingEvents, whenOf, daysUntil, ymd, parseYmd, EVENT_NAME } from '../lib/sales';
import { gapRows, planGaps, nowSeasonName, makePlans, nowSeason, nextSeason, SEASON_NAMES, GOALS, OCCASIONS_SHOP, goalName, occNames, shopSearch, xhsSearch } from '../lib/plan';
import { WARDROBE_TEMPLATES, SHOP_TEMPLATES, DEFAULT_LABELS, cleanLabels, seasonOptions, seasonItems, allName, withIcon, knownKeywords, guessDisplay, splitKeywords } from '../lib/labels';

const STATUS = { want: '想买', own: '已拥有' };
const rand = () => Array.from(crypto.getRandomValues(new Uint8Array(24))).map((b) => b.toString(16).padStart(2, '0')).join('');
const uid = () => Math.random().toString(36).slice(2, 10);
const hit = (i) => i.status === 'want' && i.target_price && i.price && Number(i.price) <= Number(i.target_price);
const SYM = { USD: '$', CNY: '¥', RMB: '¥', JPY: '¥', EUR: '€', GBP: '£', CAD: 'C$', AUD: 'A$', HKD: 'HK$', KRW: '₩' };
const money = (v, c) => (c && c in SYM ? SYM[c] : c ? c + ' ' : '') + Number(v).toLocaleString('en-US', { maximumFractionDigits: 2 });
const ago = (t) => {
  const d = Math.floor((Date.now() - new Date(t)) / 86400000);
  return d <= 0 ? '今天' : d === 1 ? '昨天' : d + ' 天前';
};

// 按用户的标签判断:这件衣服属不属于某个季节(“通用”的衣服算进每个季节)
const inSeason = (i, s, L) => s == null || i.season === s || (!!allName(L) && s !== allName(L) && i.season === allName(L));
// 待分类:有季节/品类可选,但还没选(或选的标签已经不存在)
// “待整理” = 主分类(衣柜按它分层的那个大类)还没选。其它大类(比如季节)没选不算待整理,以后想填再填
const isPending = (i, L) => {
  const prim = L.primary || 'category';
  if (prim === 'season') { const so = seasonOptions(L); return so.length > 0 && !so.includes(i.season); }
  if (prim === 'category') { const co = L.categories.map((c) => c.name); return co.length > 0 && !co.includes(i.category); }
  const e = (L.extras || []).find((x) => x.id === prim);
  return !!e && e.options.length > 0 && !e.options.some((o) => o.name === (i.x || {})[prim]);
};
// 显示哪张图:有 AI 抠好的图(只有衣服)就用它,否则用原图
const isCut = (i) => !!(i.cutout && i.use_cutout !== false);
const imgOf = (i) => (isCut(i) ? i.cutout : i.image);
const iconOf = (L, name) => (L.categories.find((c) => c.name === name) || {}).icon || '';
const sIconOf = (L, name) => (seasonItems(L).find((c) => c.name === name) || {}).icon || '';

// 价格走势小图
function Spark({ pts }) {
  if (pts.length < 2) return null;
  const v = pts.map((p) => Number(p.price));
  const lo = Math.min(...v), hi = Math.max(...v), W = 80, H = 20;
  const d = v.map((y, k) => `${k ? 'L' : 'M'}${((k / (v.length - 1)) * W).toFixed(1)},${(hi === lo ? H / 2 : H - 2 - ((y - lo) / (hi - lo)) * (H - 4)).toFixed(1)}`).join('');
  return <svg width={W} height={H} className="spark" aria-hidden="true"><path d={d} /></svg>;
}

// 价格信息:现价、和收藏时相比涨跌、历史最低、最后检查时间
function PriceInfo({ i }) {
  if (!i.price) return <span className="price">价格未读取</span>;
  const pts = [...(i.price_history || [])].sort((a, b) => new Date(a.checked_at) - new Date(b.checked_at));
  const low = pts.length ? Math.min(...pts.map((p) => Number(p.price))) : null;
  const diff = i.orig_price ? Math.round(((i.price - i.orig_price) / i.orig_price) * 100) : 0;
  return (
    <>
      <span className="price">{money(i.price, i.currency)}</span>
      {diff !== 0 && (
        <span className={diff < 0 ? 'down' : 'up'}> {diff < 0 ? '↓' : '↑'}{Math.abs(diff)}%(收藏时 {money(i.orig_price, i.currency)})</span>
      )}
      {pts.length > 1 && <> · 最低 {money(low, i.currency)} <Spark pts={pts} /></>}
      {i.checked_at && <> · {ago(i.checked_at)}检查</>}
    </>
  );
}

// 一行筛选:每个标签后面显示数量
function FilterRow({ label, list, cur, on }) {
  return (
    <div className="frow">
      <span className="flabel">{label}</span>
      <div className="chips">
        {list.map(([v, text, n, cls]) => (
          <button key={v} className={'chip' + (n === 0 && v !== cur ? ' dim' : '') + (cls ? ' ' + cls : '')} aria-pressed={v === cur} onClick={() => on(v)}>
            {text}{n != null && <span className="n">{n}</span>}
          </button>
        ))}
      </div>
    </div>
  );
}

// 价格走势:降过几次价、历史最低、最近一次变动,以及一句建议
const histOf = (i) => [...(i.price_history || [])].sort((a, b) => new Date(a.checked_at) - new Date(b.checked_at));
function trendOf(i) {
  if (!i.price) return null;
  const v = histOf(i).map((p) => Number(p.price));
  let drops = 0, last = null;
  histOf(i).forEach((p, k, arr) => { if (k && Number(p.price) !== Number(arr[k - 1].price)) { last = p.checked_at; if (Number(p.price) < Number(arr[k - 1].price)) drops++; } });
  const low = v.length ? Math.min(...v, Number(i.price)) : Number(i.price);
  const atLow = Number(i.price) <= low && v.length > 1 && Math.max(...v) > low;
  let tip;
  if (i.status === 'own') tip = drops ? `降过 ${drops} 次价` : '';
  else if (atLow) tip = '现在是记录到的最低价,想买可以入手';
  else if (drops >= 2) tip = `降过 ${drops} 次价,经常打折,可以等等`;
  else if (drops === 1) tip = '降过 1 次价,可能还会再降';
  else tip = v.length > 1 ? '一直没降过价' : '刚开始追踪,过几天再看';
  return { drops, low, last, tip, n: v.length };
}
const attrLine = (a) => (a ? [a.color, a.material, a.warmth && a.warmth !== '常规' ? a.warmth : '', a.fit && a.fit !== '常规' ? a.fit : '', a.style].filter(Boolean) : []);

// 资料卡:颜色、材质、厚薄、版型、风格(自动识别,可以改)+ 价格走势
function InfoCard({ i, patch }) {
  if (!('attrs' in i)) return <div className="info"><div className="info-h">资料卡</div><p className="meta">请先在 Supabase 运行 011-attrs.sql,才能保存颜色、材质这些资料。</p></div>;
  const a = i.attrs || {};
  const auto = new Set(a.auto || []);
  const set = (k, val) => {
    const n = { ...a, auto: (a.auto || []).filter((x) => x !== k), v: 2 };
    if (val) n[k] = val; else delete n[k];
    patch(i.id, { attrs: n });
  };
  const t = trendOf(i);
  return (
    <div className="info">
      <div className="info-h">资料卡<span className="meta">「自动」= 从官网名字、描述和图片里读到的;没写明的就空着。都可以自己改,也可以直接打字</span></div>
      {a.variant && <p className="info-v">官网选的颜色:<b>{a.variant}</b>{a.color && !auto.has('color') ? ` → ${a.color}` : ''}</p>}
      <div className="info-g">
        {ATTR_FIELDS.map(([k, label, opts]) => (
          <label key={k} className="info-r">
            <span className="info-l">{label}</span>
            {k === 'color' && <i className="dot" style={{ background: COLOR_HEX[a.color] || COLOR_HEX[colorFromName(a.color)] || 'transparent' }} />}
            <input key={i.id + k + (a[k] || '')} list={'dl-' + k} defaultValue={a[k] || ''} maxLength={20} placeholder="未知,可以直接打字" aria-label={label}
              onBlur={(e) => { const v = e.target.value.trim(); if (v !== (a[k] || '')) set(k, v); }}
              onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} />
            <datalist id={'dl-' + k}>{opts.map((o) => <option key={o} value={o} />)}</datalist>
            {a[k] && auto.has(k) && <em className="auto">自动</em>}
          </label>
        ))}
      </div>
      <div className="info-t">
        <span className="info-l">价格走势</span>
        {t ? (
          <span>
            {t.n > 1 ? <>记录 {t.n} 次 · 最低 {money(t.low, i.currency)}{t.last ? ` · ${ago(t.last)}变过价` : ''}</> : <>现价 {money(i.price, i.currency)}</>}
            {t.tip && <b className="info-tip">{t.tip}</b>}
          </span>
        ) : <span className="meta">价格未读取</span>}
      </div>
    </div>
  );
}

// 件数:同一件想要 / 有好几件
function QtyEdit({ i, patch }) {
  if (!('qty' in i)) return null; // 数据库还没运行 012-qty.sql
  const n = i.qty || 1;
  return (
    <span className="qty" role="group" aria-label="件数">
      <span className="qty-l">件数</span>
      <button onClick={() => n > 1 && patch(i.id, { qty: n - 1 })} disabled={n <= 1} aria-label="少一件">−</button>
      <b>{n}</b>
      <button onClick={() => n < 99 && patch(i.id, { qty: n + 1 })} aria-label="多一件">+</button>
    </span>
  );
}
const dotBg = (c) => (c.swatch ? `center/cover no-repeat url("${c.swatch}")` : COLOR_HEX[colorFromName(c.name)] || 'var(--line)');
// 官网上的所有颜色:你选的那个在最前面、加粗;点别的颜色可以预览,也可以换成它
function ColorList({ i, patch, getToken }) {
  const a = i.attrs || {};
  const list = a.colors || [];
  const [pv, setPv] = useState(null);
  const [finding, setFinding] = useState('');  // 正在去官网找某个颜色的图
  // 这个颜色还没有图、但有链接:去官网读一下这个颜色的主图,读到就记下来
  const findImage = async (c) => {
    if (c.image || !c.url || !getToken || i.demo) return;
    setFinding(c.name);
    try {
      const r = await fetch('/api/variant-image?url=' + encodeURIComponent(c.url), { headers: { authorization: 'Bearer ' + (await getToken()) } });
      const j = await r.json().catch(() => ({}));
      if (r.ok && j.image) patch(i.id, { attrs: { ...a, colors: list.map((x) => (x.name === c.name ? { ...x, image: j.image } : x)) } });
    } catch { /* 读不到就算了 */ }
    setFinding('');
  };
  if (list.length < 2) return null;
  const sel = (a.variant || '').toLowerCase();
  const sorted = [...list].sort((x, y) => Number(y.name.toLowerCase() === sel) - Number(x.name.toLowerCase() === sel));
  const cur = pv && list.find((c) => c.name === pv);
  const pick = (c) => {
    const v = { attrs: { ...a, variant: c.name, v: 2 } };
    const col = colorFromName(c.name);
    if (col) { v.attrs.color = col; v.attrs.auto = (a.auto || []).filter((k) => k !== 'color'); }
    if (c.image) { v.image = c.image; v.images = [...new Set([c.image, ...(i.images || [])])].slice(0, 10); v.cutout = null; v.cutout_status = null; v.use_cutout = true; delete v.attrs.views; }
    if (c.url) v.url = c.url;
    patch(i.id, v);
    setPv(null);
  };
  return (
    <div className="info cols">
      <div className="info-h">官网的颜色<span className="meta">共 {list.length} 种 · 你选的是「{a.variant || '没读到'}」</span></div>
      <div className="col-list">
        {sorted.map((c) => {
          const mine = c.name.toLowerCase() === sel;
          return (
            <button key={c.name} className={'col-it' + (mine ? ' mine' : '') + (pv === c.name ? ' pv' : '')} onClick={() => { const on = pv !== c.name; setPv(on ? c.name : null); if (on) findImage(c); }} title={c.name}>
              <i style={{ background: dotBg(c) }} />
              <span>{c.name}</span>
              {mine && <em>你选的</em>}
            </button>
          );
        })}
      </div>
      {cur && (
        <div className="col-pv">
          {cur.image ? <img src={cur.image} alt={cur.name} referrerPolicy="no-referrer" />
            : finding === cur.name ? <span className="meta">正在去官网找「{cur.name}」的图片…</span>
            : <span className="meta">{cur.url ? '没能从官网读到这个颜色的图片,可以点右边去官网看看。' : '收藏时没能读到这个颜色的图片。去官网点一下这个颜色,再右键收藏一次,就会记下来了。'}</span>}
          <div className="col-pv-r">
            <b>{cur.name}</b>
            {cur.name.toLowerCase() !== sel && <button className="btn sm p" onClick={() => pick(cur)}>换成这个颜色</button>}
            {(cur.url || i.url) && <a className="link" href={cur.url || i.url} target="_blank" rel="noreferrer">去官网看这个颜色</a>}
          </div>
        </div>
      )}
    </div>
  );
}
// 套装 / 同系列:官网上一起列出来的其它单品,可以一键加到购物计划
function SetList({ i, items, onAdd }) {
  const set = (i.attrs && i.attrs.set) || [];
  if (!set.length) return null;
  return (
    <div className="info cols">
      <div className="info-h">同一套里还有<span className="meta">官网上和它一起卖的 {set.length} 件</span></div>
      <div className="set-list">
        {set.map((x) => {
          const had = items.find((y) => y.url && x.url && sameItem(y, x));
          return (
            <div key={x.url} className="set-it">
              <a className="set-img" href={x.url} target="_blank" rel="noreferrer">{x.image ? <img src={x.image} alt="" referrerPolicy="no-referrer" /> : <span>👕</span>}</a>
              <span className="set-n" title={x.name}>{x.name}</span>
              {x.price && <span className="meta">{money(x.price, i.currency)}</span>}
              {had ? <span className="meta">✓ {had.status === 'own' ? '已拥有' : '在购物计划'}</span>
                : <button className="link" onClick={() => onAdd(x, i)}>＋ 加到购物计划</button>}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function Card({ i, L, children, noThumb }) {
  return (
    <div className="card item">
      {!noThumb && (imgOf(i) ? <img className={'sw' + (isCut(i) ? ' cut' : '')} src={imgOf(i)} alt="" referrerPolicy="no-referrer" /> : <div className="sw">{iconOf(L, i.category) || '👗'}</div>)}
      <div className="grow">
        {i.url ? <a className="nm" href={i.url} target="_blank" rel="noreferrer">{i.name}</a> : <div className="nm">{i.name}</div>}
        <div className="meta">{i.brand} · <PriceInfo i={i} /></div>
        {children}
      </div>
    </div>
  );
}

// 改名字和品牌(网站抓下来的名字常常又长又乱)
function NameEdit({ i, patch }) {
  const [open, setOpen] = useState(false);
  const [n, setN] = useState(i.name || '');
  const [b, setB] = useState(i.brand || '');
  if (!open) return <button className="link" onClick={() => { setN(i.name || ''); setB(i.brand || ''); setOpen(true); }}>改名</button>;
  const save = () => {
    const name = n.trim();
    if (!name) return;
    patch(i.id, { name: name.slice(0, 200), brand: b.trim().slice(0, 60) || null });
    setOpen(false);
  };
  const key = (e) => { if (e.key === 'Enter') save(); if (e.key === 'Escape') setOpen(false); };
  return (
    <span className="name-edit">
      <input value={n} autoFocus maxLength={200} placeholder="名字" aria-label="名字" onChange={(e) => setN(e.target.value)} onKeyDown={key} />
      <input value={b} maxLength={60} placeholder="品牌(选填)" aria-label="品牌" onChange={(e) => setB(e.target.value)} onKeyDown={key} />
      <button className="btn sm p" onClick={save}>保存</button>
      <button className="link" onClick={() => setOpen(false)}>取消</button>
    </span>
  );
}

// 价格没读到时,可以自己填(也可以改已有的价格)
const CURS = ['USD', 'CNY', 'EUR', 'GBP', 'CAD', 'AUD', 'JPY', 'HKD', 'KRW'];
function PriceEdit({ i, patch }) {
  const [open, setOpen] = useState(false);
  const [v, setV] = useState(i.price ? String(Number(i.price)) : '');
  const [c, setC] = useState(i.currency || 'USD');
  if (!open) return <button className="link" onClick={() => setOpen(true)}>{i.price ? '改价格' : '填写价格'}</button>;
  const save = () => {
    const n = parseFloat(v);
    if (!(n > 0)) return;
    patch(i.id, { price: n, currency: c, ...(i.orig_price ? {} : { orig_price: n }) });
    setOpen(false);
  };
  return (
    <span className="price-edit">
      <select value={c} onChange={(e) => setC(e.target.value)} aria-label="货币">
        {CURS.map((x) => <option key={x} value={x}>{(SYM[x] || '') + ' ' + x}</option>)}
      </select>
      <input type="number" min="0" step="any" value={v} autoFocus onChange={(e) => setV(e.target.value)}
        onKeyDown={(e) => e.key === 'Enter' && save()} aria-label="价格" style={{ width: 90 }} />
      <button className="btn sm p" onClick={save}>保存</button>
      <button className="link" onClick={() => setOpen(false)}>取消</button>
    </span>
  );
}

// ---------- 衣服详情的小零件 ----------
// 点一下文字就能改(名字、品牌),回车或点别处就保存
function ClickText({ value, onSave, className, placeholder, max = 200, label }) {
  const [edit, setEdit] = useState(false);
  if (edit) {
    return (
      <input className={'ct-in ' + (className || '')} autoFocus defaultValue={value || ''} maxLength={max} placeholder={placeholder} aria-label={label}
        onBlur={(e) => { const v = e.target.value.trim(); setEdit(false); if (v !== (value || '')) onSave(v); }}
        onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') setEdit(false); }} />
    );
  }
  return <button className={'ct ' + (className || '') + (value ? '' : ' empty')} onClick={() => setEdit(true)} title={`点一下改${label || ''}`}>{value || placeholder}</button>;
}
// 点价格就能改(可以换货币)
function PriceClick({ i, patch, className }) {
  const [edit, setEdit] = useState(false);
  const [c, setC] = useState(i.currency || 'USD');
  if (edit) {
    const save = (v) => { const n = parseFloat(v); setEdit(false); if (n > 0) patch(i.id, { price: n, currency: c, ...(i.orig_price ? {} : { orig_price: n }) }); };
    return (
      <span className={'pc-edit ' + (className || '')}>
        <select value={c} onChange={(e) => setC(e.target.value)} aria-label="货币">
          {CURS.map((x) => <option key={x} value={x}>{(SYM[x] || '') + ' ' + x}</option>)}
        </select>
        <input type="number" min="0" step="any" autoFocus defaultValue={i.price ? Number(i.price) : ''} aria-label="价格"
          onKeyDown={(e) => { if (e.key === 'Enter') save(e.currentTarget.value); if (e.key === 'Escape') setEdit(false); }}
          onBlur={(e) => { if (!e.relatedTarget || e.relatedTarget.tagName !== 'SELECT') save(e.currentTarget.value); }} />
      </span>
    );
  }
  return (
    <button className={'pc ' + (className || '') + (i.price ? '' : ' empty')} onClick={() => { setC(i.currency || 'USD'); setEdit(true); }} title="点一下改价格">
      {i.price ? money(i.price, i.currency) : '填写价格'}
    </button>
  );
}
// 图片角落的颜色小圆圈:鼠标停上去先看看,点一下就换成这个颜色
function ColorDots({ i, patch, getToken, onPreview }) {
  const a = i.attrs || {};
  const list = a.colors || [];
  const [hover, setHover] = useState(null);
  const [finding, setFinding] = useState('');
  if (list.length < 2) return null;
  const sel = (a.variant || '').toLowerCase();
  // 这个颜色还没有图、但有链接:去官网读一下
  const findImage = async (c) => {
    if (c.image || !c.url || i.demo || !getToken) return c.image || null;
    setFinding(c.name);
    try {
      const r = await fetch('/api/variant-image?url=' + encodeURIComponent(c.url), { headers: { authorization: 'Bearer ' + (await getToken()) } });
      const j = await r.json().catch(() => ({}));
      setFinding('');
      return r.ok && j.image ? j.image : null;
    } catch { setFinding(''); return null; }
  };
  const pick = async (c) => {
    if (c.name.toLowerCase() === sel) return;
    const img = c.image || (await findImage(c));
    const colors = list.map((x) => (x.name === c.name && img ? { ...x, image: img } : x));
    const v = { attrs: { ...a, colors, variant: c.name, v: 2 } };
    const col = colorFromName(c.name);
    if (col) { v.attrs.color = col; v.attrs.auto = (a.auto || []).filter((k) => k !== 'color'); }
    delete v.attrs.views;
    if (img) { v.image = img; v.images = [...new Set([img, ...(i.images || [])])].slice(0, 12); v.cutout = null; v.cutout_status = null; v.use_cutout = true; }
    if (c.url) v.url = c.url;
    patch(i.id, v);
    onPreview(null);
  };
  const cur = hover && list.find((c) => c.name === hover);
  return (
    <div className="dots" onMouseLeave={() => { setHover(null); onPreview(null); }}>
      <span className="dots-name">
        {finding ? `正在找「${finding}」的图…` : cur ? `${cur.name}${cur.image ? '' : '(还没有这个颜色的图)'}` : `${a.variant || ''} · 共 ${list.length} 色`}
      </span>
      <span className="dots-row">
        {list.map((c) => (
          <button key={c.name} className={'dot-b' + (c.name.toLowerCase() === sel ? ' mine' : '')} title={c.name} aria-label={`换成 ${c.name}`}
            style={{ background: dotBg(c) }}
            onMouseEnter={() => { setHover(c.name); onPreview(c.image || null); }}
            onClick={() => pick(c)} />
        ))}
      </span>
    </div>
  );
}

// 衣服卡片下面的分类:平时显示一行标签,待分类或点“修改”时展开可以直接点的按钮
function Tags({ i, L, patch, del, noCls }) {
  const [open, setOpen] = useState(false);
  const pending = isPending(i, L);
  const so = seasonItems(L);
  const show = !noCls && (open || pending);
  return (
    <>
      <div className="ctl tagline">
        <button className={'tag st ' + i.status} title="点一下切换 想买/已拥有"
          onClick={() => patch(i.id, { status: i.status === 'want' ? 'own' : 'want' })}>{STATUS[i.status]} ⇄</button>
        {!noCls && i.season && <span className="tag">{sIconOf(L, i.season)} {i.season}</span>}
        {!noCls && i.category && <span className="tag">{iconOf(L, i.category)} {i.category}</span>}
        {!noCls && pending && <span className="tag warn">待分类</span>}
        {!noCls && !pending && <button className="link" onClick={() => setOpen(!open)}>{open ? '收起' : '修改分类'}</button>}
        <NameEdit i={i} patch={patch} />
        <PriceEdit i={i} patch={patch} />
        <button className="link danger" onClick={() => confirm('删除这件衣服?') && del(i.id)}>删除</button>
        <QtyEdit i={i} patch={patch} />
      </div>
      {show && (
        <div className="picker">
          {so.length > 0 && (
            <div className="prow">
              <span className="plabel">{L.seasonTitle}</span>
              {so.map((s) => (
                <button key={s.name} className="chip sm" aria-pressed={i.season === s.name}
                  onClick={() => patch(i.id, { season: i.season === s.name ? null : s.name })}>{withIcon(s)}</button>
              ))}
            </div>
          )}
          {L.categories.length > 0 && (
            <div className="prow">
              <span className="plabel">{L.categoryTitle}</span>
              {L.categories.map((c) => (
                <button key={c.name} className="chip sm" aria-pressed={i.category === c.name}
                  onClick={() => patch(i.id, { category: i.category === c.name ? null : c.name })}>{withIcon(c)}</button>
              ))}
            </div>
          )}
        </div>
      )}
    </>
  );
}

// 衣服详情里的“摆放位置”:这件衣服放在哪些衣橱、在每个衣橱里放在哪一层
function Placement({ item, wardrobes, W, patchIn }) {
  const [open, setOpen] = useState({});
  const list = [W, ...wardrobes.filter((w) => w.id !== W.id)];
  return (
    <div className="place">
      <div className="place-t">摆放位置</div>
      {list.map((w) => {
        const t = (item.tags && item.tags[w.id]) || {};
        const cls = w.main ? { season: item.season, category: item.category } : t;
        const inside = !t.hidden;
        const Lw = w.labels;
        const pending = isPending({ season: cls.season, category: cls.category }, Lw);
        const isOpen = inside && (open[w.id] ?? (w.id === W.id && pending));
        const where = [cls.season, cls.category, ...(Lw.extras || []).map((e) => (t.x || {})[e.id])].filter(Boolean).join(' · ');
        return (
          <div key={w.id} className={'place-row' + (inside ? '' : ' out')}>
            <div className="place-line">
              <label className="place-w">
                <input type="checkbox" checked={inside} onChange={(e) => patchIn(w, item.id, { hidden: !e.target.checked })} />
                <span>{w.name}</span>
              </label>
              <span className="place-where">{inside ? (pending ? (where ? `${where}(还没分完)` : '待整理') : where) : '没放进这个衣橱'}</span>
              {inside && <button className="link" onClick={() => setOpen({ ...open, [w.id]: !isOpen })}>{isOpen ? '收起' : '改位置'}</button>}
            </div>
            {isOpen && (
              <div className="picker">
                {seasonItems(Lw).length > 0 && (
                  <div className="prow"><span className="plabel">{Lw.seasonTitle}</span>
                    {seasonItems(Lw).map((s) => (
                      <button key={s.name} className="chip sm" aria-pressed={cls.season === s.name}
                        onClick={() => patchIn(w, item.id, { season: cls.season === s.name ? null : s.name })}>{withIcon(s)}</button>
                    ))}
                  </div>
                )}
                {Lw.categories.length > 0 && (
                  <div className="prow"><span className="plabel">{Lw.categoryTitle}</span>
                    {Lw.categories.map((c) => (
                      <button key={c.name} className="chip sm" aria-pressed={cls.category === c.name}
                        onClick={() => patchIn(w, item.id, { category: cls.category === c.name ? null : c.name })}>{withIcon(c)}</button>
                    ))}
                  </div>
                )}
                {(Lw.extras || []).filter((e) => e.options.length).map((e) => {
                  const xv = (t.x || {})[e.id];
                  return (
                    <div className="prow" key={e.id}><span className="plabel">{e.title}</span>
                      {e.options.map((o) => (
                        <button key={o.name} className="chip sm" aria-pressed={xv === o.name}
                          onClick={() => patchIn(w, item.id, { x: { ...(t.x || {}), [e.id]: xv === o.name ? undefined : o.name } })}>{withIcon(o)}</button>
                      ))}
                    </div>
                  );
                })}
                {!seasonItems(Lw).length && !Lw.categories.length && !(Lw.extras || []).length && <p className="meta">「{w.name}」还没有设置分类。</p>}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

// 编辑一组标签:改名、调顺序、删除、添加
function ListEditor({ rows, setRows, withIcon, placeholder, onNew, rowExtra, below }) {
  const [add, setAdd] = useState('');
  const set = (k, v) => setRows(rows.map((r, j) => (j === k ? { ...r, ...v } : r)));
  const move = (k, d) => { const a = [...rows]; [a[k], a[k + d]] = [a[k + d], a[k]]; setRows(a); };
  const doAdd = () => {
    const n = add.trim();
    if (!n) return;
    setRows([...rows, { id: uid(), from: [], name: n, icon: '', ...(onNew ? onNew(n) : {}) }]);
    setAdd('');
  };
  return (
    <>
      {rows.map((r, k) => (
        <div key={r.id} className={below ? 'ed-item' : undefined}>
          <div className="ed-row">
            {withIcon && <input className="icon" value={r.icon} placeholder="图标" maxLength={4} onChange={(e) => set(k, { icon: e.target.value })} aria-label="图标" />}
            <input className="name" value={r.name} maxLength={20} onChange={(e) => set(k, { name: e.target.value })} aria-label="名称" />
            {rowExtra && rowExtra(r, (v) => set(k, v))}
            <button className="iconbtn" disabled={k === 0} onClick={() => move(k, -1)} aria-label="上移">↑</button>
            <button className="iconbtn" disabled={k === rows.length - 1} onClick={() => move(k, 1)} aria-label="下移">↓</button>
            <button className="iconbtn" onClick={() => setRows(rows.filter((_, j) => j !== k))} aria-label="删除">×</button>
          </div>
          {below && below(r, (v) => set(k, v))}
        </div>
      ))}
      <div className="ed-row">
        <input className="name" value={add} maxLength={20} placeholder={placeholder} onChange={(e) => setAdd(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && doAdd()} />
        <button className="btn" onClick={doAdd}>添加</button>
      </div>
    </>
  );
}

// “衣橱”:一个真实的衣柜。每个品类一层,衣服用衣架挂在杆上(鞋放在隔板上),
// 上方按季节切换;空着的那一层就是你还缺的。
// 每个品类在分类设置里自己选:挂起来(hang)还是放隔板(shelf)
const isShelf = (c) => c.display === 'shelf';

// 衣架:细铁丝挂钩 + 弧形肩线(像精品店里的衣架)
function Hanger() {
  return (
    <svg className="hanger" viewBox="0 0 120 32" aria-hidden="true">
      <path d="M60 15 V10.5 C60 8 64 7 64 3.8 C64 1.3 61.9 0.4 60.2 0.9 C58.9 1.3 58.3 2.3 58.3 3.3" />
      <path d="M60 15 C46 17.5 22 22.5 6 30.5 M60 15 C74 17.5 98 22.5 114 30.5" />
    </svg>
  );
}

// 左边索引里的一组选项(竖着排,后面带件数)
// 标签名前的图标(在索引里显示成灰色,更安静)
const lab = (x) => (x.icon ? <><span className="ico">{x.icon}</span>{x.name}</> : x.name);
function SideList({ title, list, cur, on, tour }) {
  return (
    <div className="sl" data-tour={tour}>
      {title && <div className="sl-t">{title}</div>}
      {list.map(([v, text, n, extra]) => (
        <button key={v} className={'sl-i' + (n === 0 && v !== cur ? ' dim' : '')} aria-pressed={v === cur} onClick={() => on(v)}>
          <span>{text}</span>
          {extra}
          {n != null && <span className="sl-n">{n}</span>}
        </button>
      ))}
    </div>
  );
}

// “衣橱”:左边是索引(衣橱、搜索、状态、季节、品类),右边是挂着衣服的陈列墙。
// 点左边任何一项,右边马上只挂出符合的衣服;点“想买”时,左边出现查价格的工具,衣服下面显示价格。
// 可以直接改的筛选列表:点大类名字改名;鼠标移到选项上出现 ✎ 改名 和 × 删除;最下面“＋ 添加”
// 衣橱左边的筛选(只能点来筛选;改名、增删都在「修改衣橱分类」里)
function FilterList({ title, list, cur, on, primary, onPrimary, tour }) {
  return (
    <div className="sl" data-tour={tour}>
      <div className="sl-head">
        <span className="sl-t" data-tour={tour ? tour + '-title' : undefined}>{title}</span>
        {primary
          ? <span className="sl-prim" data-tour="is-primary" title="衣柜按这个大类一层一层排">★ 主分类</span>
          : <button className="sl-setprim" data-tour="set-primary" onClick={onPrimary} title="衣柜改成按这个大类分层">☆ 设为主分类</button>}
      </div>
      {list.map(([v, text, n]) => (
        <div key={v} className="sl-row">
          <button className={'sl-i' + (n === 0 && v !== cur ? ' dim' : '')} aria-pressed={v === cur} onClick={() => on(v)}>
            <span>{text}</span>{n != null && <span className="sl-n">{n}</span>}
          </button>
        </div>
      ))}
    </div>
  );
}

function AddDim({ quick }) {
  const [on, setOn] = useState(false);
  return on
    ? <div className="sl"><InlineInput placeholder="大类名字,比如:场合" max={10} onDone={(t) => { setOn(false); quick(null, 'addDim', t); }} onCancel={() => setOn(false)} /></div>
    : <button className="add-dim" data-tour="add-dim" onClick={() => setOn(true)}>＋ 添加大类<span>比如:场合、状态</span></button>;
}
function InlineInput({ init = '', placeholder, onDone, onCancel, max = 20 }) {
  const [v, setV] = useState(init);
  const done = () => { const t = v.trim(); if (t && t !== init) onDone(t); else onCancel(); };
  return (
    <input className="sl-in" autoFocus value={v} maxLength={max} placeholder={placeholder}
      onChange={(e) => setV(e.target.value)} onBlur={done}
      onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { setV(init); onCancel(); } }} />
  );
}
function EditSideList({ title, list, cur, on, dim, quick, addHint, canDrop, tour, primary }) {
  const [edit, setEdit] = useState(null); // 'title' | 'add' | 选项名
  const close = () => setEdit(null);
  return (
    <div className="sl" data-tour={tour}>
      {edit === 'title' ? (
        <div className="sl-tedit">
          <InlineInput init={title} max={10} placeholder="大类名字" onDone={(t) => { close(); quick(dim, 'title', t); }} onCancel={close} />
          {canDrop && <button className="link danger" onMouseDown={(e) => { e.preventDefault(); close(); quick(dim, 'removeDim'); }}>删除这个大类</button>}
        </div>
      ) : (
        <div className="sl-head">
          <button className="sl-t edit" onClick={() => setEdit('title')} title="点一下改名字" data-tour={tour ? tour + '-title' : undefined}>{title}<i aria-hidden="true">✎</i></button>
          {primary
            ? <span className="sl-prim" data-tour="is-primary" title="衣柜按这个大类一层一层排">★ 主分类</span>
            : <button className="sl-setprim" data-tour="set-primary" onClick={() => quick(dim, 'primary')} title="衣柜改成按这个大类分层">☆ 设为主分类</button>}
        </div>
      )}
      {list.map(([v, text, n, extra]) => {
        const editable = v !== 'all' && v !== 'pending';
        if (edit === v) return <InlineInput key={v} init={v} onDone={(t) => { close(); quick(dim, 'rename', v, t); }} onCancel={close} />;
        return (
          <div key={v} className="sl-row" data-tour={editable && tour ? tour + '-row' : undefined}>
            <button className={'sl-i' + (n === 0 && v !== cur ? ' dim' : '')} aria-pressed={v === cur} onClick={() => on(v)}>
              <span>{text}</span>
              {extra}
              {n != null && <span className="sl-n">{n}</span>}
            </button>
            {editable && (
              <span className="sl-act">
                <button onClick={() => setEdit(v)} aria-label={`改名:${v}`} title="改名">✎</button>
                <button onClick={() => quick(dim, 'remove', v)} aria-label={`删除:${v}`} title="删除">×</button>
              </span>
            )}
          </div>
        );
      })}
      {edit === 'add'
        ? <InlineInput placeholder={addHint} onDone={(t) => { close(); quick(dim, 'add', t); }} onCancel={close} />
        : <button className="sl-add" onClick={() => setEdit('add')} data-tour={tour ? tour + '-add' : undefined}>＋ 添加</button>}
    </div>
  );
}

function Wardrobe({ items: all, L, W, wardrobes, setWid, f, setF, q, setQ, showWant, setShowWant, onOpen, onScan, onEdit, onCreate, onAddRack, quick, mode, setMode, onRemove }) {
  // 衣服多了自动换到下一根挂杆;一层超过两根杆就先折叠
  const compact = mode === 'compact';
  const [wallW, setWallW] = useState(900);
  const [opened, setOpened] = useState({}); // 哪几层展开了全部
  const ro = useRef(null);
  const wallRef = useCallback((el) => {
    if (ro.current) { ro.current.disconnect(); ro.current = null; }
    if (!el || typeof ResizeObserver === 'undefined') return;
    ro.current = new ResizeObserver(([e]) => setWallW(e.contentRect.width));
    ro.current.observe(el);
  }, []);
  const itemW = compact ? 120 : 176, gapW = compact ? 18 : 30, padX = compact ? 24 : 36;
  const perRow = Math.max(1, Math.floor((wallW - padX * 2 - 8 + gapW) / (itemW + gapW)));
  const [pick, setPick] = useState(false); // 衣橱列表展开
  const [newName, setNewName] = useState('');  // 新建衣橱的名字
  const [tpl, setTpl] = useState('season');     // 新建衣橱用哪个模板
  const [pv, setPv] = useState({});             // 鼠标停在颜色小圆圈上:先看看这个颜色(衣服 id → 颜色)
  const [rack, setRack] = useState('');        // 新加一层的名字
  const create = () => { if (!newName.trim()) return; onCreate(newName.trim(), tpl); setNewName(''); setPick(false); };
  // 衣橱里只放已拥有的;打开“试挂想买的”时,想买的衣服半透明地挂进来
  const items = all.filter((i) => i.status === 'own' || (showWant && i.status === 'want'));
  const wantCount = all.filter((i) => i.status === 'want').length;
  const kw = q.trim().toLowerCase();
  const byQ = kw ? items.filter((i) => `${i.name} ${i.brand || ''}`.toLowerCase().includes(kw)) : items;
  const byT = byQ;
  const byS = byT.filter((i) => f.s === 'all' || (f.s === 'pending' ? isPending(i, L) : inSeason(i, f.s, L)));
  const wantMode = false;
  const fx = f.x || {};
  const ex = L.extras || [];
  // 自己加的大类也可以筛选(可以同时选好几个大类)
  const byX = (arr, skip) => arr.filter((i) => ex.every((e) => e.id === skip || !fx[e.id] || (i.x || {})[e.id] === fx[e.id]));
  const list = byX(byS.filter((i) => f.c === 'all' || i.category === f.c));
  const so = seasonItems(L);
  // 主分类:衣柜按它一层一层排
  const prim = L.primary || 'category';
  const valOf = (i) => (prim === 'season' ? i.season : prim === 'category' ? i.category : (i.x || {})[prim]);
  const primTitle = prim === 'season' ? L.seasonTitle : prim === 'category' ? L.categoryTitle : (ex.find((e) => e.id === prim) || {}).title;
  const rows = prim === 'season' ? so : prim === 'category' ? L.categories : ((ex.find((e) => e.id === prim) || {}).options || []);
  const rowOn = (name) => (prim === 'season' ? f.s === 'all' || f.s === 'pending' || f.s === name : prim === 'category' ? f.c === 'all' || f.c === name : !fx[prim] || fx[prim] === name);
  const catOf = (i) => L.categories.find((c) => c.name === i.category) || null;
  // 点一层的标题:只看这一层(再点一下回到全部)
  const rowFocused = (name) => (prim === 'season' ? f.s === name : prim === 'category' ? f.c === name : fx[prim] === name);
  const focusRow = (name) => {
    const on = !rowFocused(name);
    if (prim === 'season') setF({ ...f, s: on ? name : 'all' });
    else if (prim === 'category') setF({ ...f, c: on ? name : 'all' });
    else setF({ ...f, x: { ...fx, [prim]: on ? name : null } });
  };
  // 一层里的衣服:按一根杆能挂几件分成几排;超过两排先折叠
  const drawRack = (key, arr, draw, shelf) => {
    const rowsOf = [];
    for (let k = 0; k < arr.length; k += perRow) rowsOf.push(arr.slice(k, k + perRow));
    const show = opened[key] ? rowsOf : rowsOf.slice(0, 2);
    return (
      <>
        {show.map((r, k) => (
          <div className="rail-wrap" key={k}>
            {shelf ? <div className="ledge" /> : <div className="rail" />}
            <div className="hang">{r.map(draw)}</div>
          </div>
        ))}
        {rowsOf.length > 2 && (
          <button className="bay-more" onClick={() => setOpened((o) => ({ ...o, [key]: !o[key] }))}>
            {opened[key] ? '收起 ↑' : `展开全部 ${arr.length} 件 ↓(还有 ${arr.length - perRow * 2} 件)`}
          </button>
        )}
      </>
    );
  };
  const pendingInT = byT.filter((i) => isPending(i, L)).length;
  // 主分类是品类时,季节或品类没分好的都放“待整理”;换成别的主分类时,只看主分类有没有分
  const placed = list.filter((i) => !isPending(i, L));
  const pending = list.filter((i) => isPending(i, L));
  const narrowed = !!kw;
  const sName = f.s !== 'all' && f.s !== 'pending' ? f.s : '';
  const filtered = kw || f.s !== 'all' || f.c !== 'all' || Object.values(fx).some(Boolean);

  const garment = (i, c, shelf) => {
    const diff = i.price && i.orig_price ? Math.round(((i.price - i.orig_price) / i.orig_price) * 100) : 0;
    const cut = isCut(i);
    return (
      <button key={i.id} className={'gm' + (i.status === 'want' && !wantMode ? ' wish' : '')} onClick={() => onOpen(i.id)} aria-label={i.name}>
        {!shelf && <Hanger />}
        <span className={'gm-img' + (cut ? ' cut' : imgOf(i) ? ' photo' : '')}>
          {(() => {
            const pc = pv[i.id] && ((i.attrs && i.attrs.colors) || []).find((x) => x.name === pv[i.id]);
            const src = (pc && pc.image) || imgOf(i);
            return src ? <img src={src} alt="" referrerPolicy="no-referrer" loading="lazy" decoding="async" className={pc && pc.image ? 'pv' : ''} /> : <span className="gm-ph">{(c && c.icon) || '👕'}</span>;
          })()}
          {(attrLine(i.attrs).length > 0 || i.price) && (
            <span className="gm-card" aria-hidden="true">
              {i.attrs && i.attrs.color && <i className="dot" style={{ background: COLOR_HEX[i.attrs.color] }} />}
              {attrLine(i.attrs).join(' · ') || '还没识别资料'}
              {i.price && <span className="gm-card-p">{money(i.price, i.currency)}{trendOf(i) && trendOf(i).drops ? ` · 降过 ${trendOf(i).drops} 次` : ''}</span>}
            </span>
          )}
        </span>
        <span className="gm-cap">
          {i.brand && <span className="gm-b">{i.brand}</span>}
          <span className="gm-n">{i.demo && <span className="demo-b">示例</span>}{(i.qty || 1) > 1 && <span className="qty-b">×{i.qty}</span>}{i.name}</span>
          {i.attrs && i.attrs.colors && i.attrs.colors.length > 1 && (
            <span className="gm-cols" onMouseLeave={() => setPv((x) => ({ ...x, [i.id]: null }))}>
              {i.attrs.colors.slice(0, 8).map((x) => (
                <i key={x.name} title={x.name} className={x.name.toLowerCase() === (i.attrs.variant || '').toLowerCase() ? 'mine' : ''}
                  style={{ background: dotBg(x) }} onMouseEnter={() => setPv((y) => ({ ...y, [i.id]: x.name }))} />
              ))}
              {i.attrs.colors.length > 8 && <em>+{i.attrs.colors.length - 8}</em>}
            </span>
          )}
          {i.status === 'want' && (
            <span className="gm-w">
              {wantMode ? '' : '想买 · '}{i.price ? money(i.price, i.currency) : '价格未读取'}
              {diff < 0 && <span className="down"> ↓{Math.abs(diff)}%</span>}
              {hit(i) && <span className="gm-hit">到目标价</span>}
            </span>
          )}
        </span>
      </button>
    );
  };

  return (
    <div className="wd-layout">
      <aside className="wd-side" aria-label="筛选">
        <div className="wname" data-tour="wname">
          <button className="wname-btn" aria-expanded={pick} onClick={() => setPick(!pick)}>
            {W.name}<span className="caret" aria-hidden="true">⌄</span>
          </button>
          {pick && (
            <div className="wname-list">
              {wardrobes.map((w) => (
                <div key={w.id} className={'wname-row' + (w.id === W.id ? ' on' : '')}>
                  <button className="wname-go" aria-pressed={w.id === W.id} onClick={() => { setWid(w.id); setPick(false); }}>{w.name}</button>
                  {!w.main && (
                    <button className="wname-del" title={`删除「${w.name}」`} aria-label={`删除衣橱 ${w.name}`}
                      onClick={() => confirm(`删除衣橱「${w.name}」?\n衣服本身不会被删,只是这个衣橱和它的分类没了。`) && onRemove(w.id)}>×</button>
                  )}
                </div>
              ))}
              <div className="wname-new">
                <div className="wname-add">
                  <button className={'wname-plus' + (newName.trim() ? ' on' : '')} disabled={!newName.trim()} onClick={create} aria-label="新建衣橱" title={newName.trim() ? `新建「${newName.trim()}」` : '先在右边输入名字'}>＋</button>
                  <input value={newName} maxLength={20} placeholder="新建一个衣橱" aria-label="新衣橱的名字"
                    onChange={(e) => setNewName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && create()} />
                </div>
                {newName.trim() && (
                  <div className="tpl-chips" role="radiogroup" aria-label="选一个模板">
                    <span className="meta">模板:</span>
                    {WARDROBE_TEMPLATES.map((t) => (
                      <button key={t.id} role="radio" aria-checked={tpl === t.id} className="tpl-chip" title={t.desc} onClick={() => setTpl(t.id)}>{t.name}</button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
          <button className="edit-cls" data-tour="wname-more" onClick={onEdit}>✎ 修改衣橱分类</button>
        </div>

        <input className="search" data-tour="search" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="搜名字或品牌" aria-label="搜索" />

        <button className="want-switch" role="switch" aria-checked={showWant} data-tour="want" onClick={() => setShowWant(!showWant)}>
          <span className="ws-track" aria-hidden="true"><i /></span>
          <span className="ws-text">
            <b>试挂想买的{wantCount ? ` · ${wantCount}` : ''}</b>
            <em>{showWant ? '购物计划里的衣服半透明地挂进来' : '现在只看已拥有的'}</em>
          </span>
        </button>
        {/* 每一种分类方式;“主分类”排在最上面,衣柜按它分层,其它的像标签一样用来筛选 */}
        {[
          { dim: 'season', title: L.seasonTitle, addHint: `新的${L.seasonTitle},比如:换季`, cur: f.s, on: (s) => setF({ ...f, s }), list: [
            ['all', '全部', byT.length],
            ...so.map((s) => [s.name, lab(s), byT.filter((i) => inSeason(i, s.name, L)).length]),
          ] },
          { dim: 'category', title: L.categoryTitle, addHint: `新的${L.categoryTitle},比如:裙子`, cur: f.c, on: (c) => setF({ ...f, c }), list: [
            ['all', '全部', byS.length],
            ...L.categories.map((c) => [c.name, lab(c), byX(byS).filter((i) => i.category === c.name).length]),
          ] },
          ...ex.map((e) => {
            const base = byX(byS.filter((i) => f.c === 'all' || i.category === f.c), e.id);
            return { dim: e.id, canDrop: true, title: e.title, addHint: `新的${e.title}`, cur: fx[e.id] || 'all', on: (v) => setF({ ...f, x: { ...fx, [e.id]: v === 'all' ? null : v } }), list: [
              ['all', '全部', base.length],
              ...e.options.map((o) => [o.name, lab(o), base.filter((i) => (i.x || {})[e.id] === o.name).length]),
            ] };
          }),
        ].map((d) => (d.dim !== prim || !pendingInT ? d : {
          // “待整理”放在主分类那一栏的最后(主分类还没选的衣服)
          ...d,
          cur: f.s === 'pending' ? 'pending' : d.cur,
          on: (v) => {
            if (v === 'pending') return setF({ ...f, s: f.s === 'pending' ? 'all' : 'pending' });
            const base = f.s === 'pending' ? { ...f, s: 'all' } : f;
            if (d.dim === 'season') setF({ ...base, s: v });
            else if (d.dim === 'category') setF({ ...base, c: v });
            else setF({ ...base, x: { ...fx, [d.dim]: v === 'all' ? null : v } });
          },
          list: [...d.list, ['pending', '待整理', pendingInT]],
        })).sort((a, b) => Number(b.dim === prim) - Number(a.dim === prim)).map((d, k) => (
          <FilterList key={d.dim} title={d.title} list={d.list} cur={d.cur} on={d.on} primary={d.dim === prim} onPrimary={() => quick(d.dim, 'primary')} tour={k === 0 ? 'dim' : undefined} />
        ))}
        <div className="side-foot">
          {filtered && <button className="link" onClick={() => { setQ(''); setF({ t: 'all', s: 'all', c: 'all', x: {} }); }}>清除筛选</button>}
          <button className="btn sm" data-tour="scan" onClick={onScan}>拍照添加</button>
        </div>
      </aside>

      <div className="wd-main">
        {rows.length === 0 ? (
          <div className="empty">
            「{W.name}」的主分类「{primTitle}」里还没有选项。<br />在左边点「＋ 添加」,或者把别的大类「设为主分类」。<br />
            <button className="btn" style={{ marginTop: 14 }} onClick={onEdit}>设置这个衣橱的分类</button>
          </div>
        ) : items.length === 0 ? (
          <div className="empty">衣橱里还没有衣服。在服装官网右键 → Wearlist → 收藏为已拥有,或者点“拍照添加”。{wantCount ? ` 购物计划里有 ${wantCount} 件想买的,可以打开左边的“试挂想买的”看看。` : ''}</div>
        ) : (
          <>
          <div className="wall-bar">
            <span className="meta">{compact ? '紧凑:衣服小一点,一屏看更多' : '舒展:衣服大一点,看得更清楚'}</span>
            <div className="seg mini" role="group" aria-label="衣柜怎么显示" data-tour="wall-mode">
              <button aria-pressed={!compact} onClick={() => setMode('hang')}>舒展</button>
              <button aria-pressed={compact} onClick={() => setMode('compact')}>紧凑</button>
            </div>
          </div>
          <div className={'wall' + (compact ? ' compact' : '')} data-tour="wall" ref={wallRef}>
            {f.s !== 'pending' && rows.filter((c) => rowOn(c.name)).map((c) => {
              const here = placed.filter((i) => valOf(i) === c.name);
              const own = here.filter((i) => i.status === 'own').reduce((n, i) => n + (i.qty || 1), 0);
              const wantN = here.filter((i) => i.status === 'want').reduce((n, i) => n + (i.qty || 1), 0);
              const shelf = prim === 'category' && isShelf(c);
              if (!here.length && narrowed) return null;
              return (
                <section key={c.name} className={'bay' + (shelf ? ' shelf' : '')} aria-label={c.name}>
                  <h3 className="bay-h">
                    <button className="bay-t" title={rowFocused(c.name) ? '看全部' : '只看这一层'} onClick={() => focusRow(c.name)}>{c.name}</button>
                    <span className="bay-n">{own ? `${own} 件` : ''}{showWant && wantN > 0 && <em className="bay-w">{own ? ' · ' : ''}想买 {wantN} 件</em>}</span>
                  </h3>
                  {here.length === 0 ? (
                    <div className="rail-wrap">
                      {shelf ? <div className="ledge" /> : <div className="rail" />}
                      <div className="hang"><p className="bay-empty">这里还空着{prim === 'category' && sName ? `——还没有${sName}的${c.name}` : ''}</p></div>
                    </div>
                  ) : drawRack(c.name, here, (i) => garment(i, prim === 'category' ? c : catOf(i), shelf), shelf)}
                </section>
              );
            })}
            {pending.length > 0 && f.c === 'all' && (
              <section className="bay shelf box" aria-label="待整理">
                <h3 className="bay-h">
                  <span className="bay-t">待整理</span>
                  <span className="bay-n">{pending.length}</span>
                  <span className="bay-note">还没选{primTitle},点开衣服就能分</span>
                </h3>
                {drawRack('__pending', pending, (i) => garment(i, catOf(i), true), true)}
              </section>
            )}
            {narrowed && !placed.length && !pending.length && <div className="empty">没有找到符合的衣服。</div>}
            {!narrowed && f.c === 'all' && f.s === 'all' && (
              <div className="add-bay" data-tour="add-bay">
                <button className="btn" onClick={onEdit}>＋ 加一层 / 修改分类</button>
                <span className="meta">分类的名字、增加或删除,都在「修改衣橱分类」里改</span>
              </div>
            )}
          </div>
          </>
        )}
        <p className="note wall-note">
          {allName(L) ? `“${allName(L)}”的衣服会出现在每个${L.seasonTitle}里。` : ''}
          {showWant ? '半透明的是购物计划里想买的衣服,看看买了以后衣柜会是什么样。' : ''}
        </p>
      </div>
    </div>
  );
}

// 几件衣服加起来的价格(不同货币分开算,比如 “$120 + ¥300”)
const sumPrice = (list) => {
  const m = {};
  list.forEach((i) => { if (i.price) m[i.currency || ''] = (m[i.currency || ''] || 0) + Number(i.price) * (i.qty || 1); });
  return Object.entries(m).map(([c, v]) => money(v, c || null)).join(' + ');
};

// “购物计划”:想买的衣服排成一张购物清单。看价格、等降价、排优先级、写备注,买到了就移进衣橱。
const PRIO = [['must', '必买'], ['want', '想要']];
const PRIO_RANK = { must: 0, want: 1, maybe: 1 };
const prioOf = (i) => (i.priority === 'must' ? 'must' : 'want'); // 以前的「再看看」算想要
const dropOf = (i) => (i.price && i.orig_price ? (i.price - i.orig_price) / i.orig_price : 0);

// 价格状态
const PSTAT = [
  ['all', '全部', () => true],
  ['drop', '降价了', (i) => dropOf(i) < 0],
  ['hit', '到目标价', hit],
  ['notarget', '没填目标价', (i) => !!i.price && !i.target_price],
  ['noprice', '没有价格', (i) => !i.price],
];
// 只算某一种货币的总价(预算用)
const sumIn = (list, cur) => list.reduce((n, i) => n + (i.price && (i.currency || '') === cur ? Number(i.price) * (i.qty || 1) : 0), 0);
// 左边的选项:没有衣服的(0 件)不显示,除非正选着它
const no0 = (list, cur) => list.filter(([v, , n]) => v === 'all' || v === cur || n > 0);

// ---------- 购物日历 ----------
const mdOf = (date) => { const d = parseYmd(date); return `${d.getMonth() + 1}/${d.getDate()}`; };
// 一件衣服的「什么时候买」小标签
function WhenPill({ i, onClick }) {
  const w = whenOf(i);
  if (!w.kind) return null;
  const n = daysUntil(w.date);
  if (w.kind === 'now') return <button className="when-p now" onClick={onClick} title={w.auto ? w.why : '你设的'}>现在就能买</button>;
  const name = w.kind === 'event' ? '等' + (EVENT_NAME[w.event] || '大促') : mdOf(w.date) + ' 之后买';
  const left = n == null ? '' : n <= 0 ? ' · 今天' : n === 1 ? ' · 明天' : ` · 还有 ${n} 天`;
  return <button className={'when-p ' + (n != null && n <= 0 ? 'now' : 'wait')} onClick={onClick} title={w.auto ? w.why : '你设的'}>{w.auto ? '' : '⏱ '}{name}{left}</button>;
}

// 页面上的一条时间线:今天 → 6 周后,标出大促和每件衣服打算哪天买
function ShopTimeline({ want, day, setDay }) {
  const DAYS = 42;
  const today = new Date();
  const evs = upcomingEvents(today, DAYS);
  const pos = (n) => Math.min(100, Math.max(0, (n / DAYS) * 100));
  const slots = {}; let later = 0;
  want.forEach((i) => {
    const w = whenOf(i);
    if (!w.kind) return;
    const date = w.kind === 'now' ? ymd(today) : w.date;
    const n = daysUntil(date);
    if (n == null) return;
    if (n > DAYS) { later++; return; }
    (slots[date] = slots[date] || []).push(i);
  });
  const dates = [...new Set([ymd(today), ...evs.map((e) => e.date), ...Object.keys(slots)])].sort();
  const weeks = Array.from({ length: 7 }, (_, k) => { const d = new Date(today.getTime() + k * 7 * 86400000); return { n: k * 7, t: `${d.getMonth() + 1}/${d.getDate()}` }; });
  return (
    <div className="stl" data-tour="wish-cal">
      <div className="stl-head">
        <span className="stl-t">购物日历</span>
        <span className="meta">接下来 6 周:哪天有大促、你打算哪天买</span>
        {day && <button className="stl-clear" onClick={() => setDay(null)}>只看 {day === ymd(today) ? '现在能买的' : mdOf(day) + ' 的'} ×</button>}
      </div>
      <div className="stl-track">
        <div className="stl-line" />
        {weeks.map((w) => <span key={w.n} className="stl-wk" style={{ left: pos(w.n) + '%' }}>{w.t}</span>)}
        {dates.map((date) => {
          const n = daysUntil(date);
          if (n < 0 || n > DAYS) return null;
          const ev = evs.filter((e) => e.date === date);
          const its = slots[date] || [];
          const isToday = n === 0;
          return (
            <button key={date} className={'stl-pin' + (pos(n) < 6 ? ' l' : pos(n) > 92 ? ' r' : '') + (isToday ? ' today' : '') + (ev.length ? ' ev' : '') + (day === date ? ' on' : '')} style={{ left: pos(n) + '%' }}
              onClick={() => its.length && setDay(day === date ? null : date)} title={its.length ? `点一下只看这天要买的 ${its.length} 件` : ''}>
              <span className="stl-name">{isToday ? '今天' : ev.map((e) => e.name).join(' / ')}</span>
              <span className="stl-dot" />
              {its.length > 0 && (
                <span className="stl-its">
                  {its.slice(0, 3).map((i) => <span key={i.id} className="stl-th">{imgOf(i) ? <img src={imgOf(i)} alt="" referrerPolicy="no-referrer" /> : '👕'}</span>)}
                  {its.length > 3 && <span className="stl-more">+{its.length - 3}</span>}
                </span>
              )}
            </button>
          );
        })}
        {later > 0 && <span className="stl-later">之后还有 {later} 件 ›</span>}
      </div>
    </div>
  );
}

// ---------- 购物方案(免费规则版) ----------
// 上面填预算 → 左边看衣橱缺什么(可以改)→ 右边三个方案任选,勾掉不想要的 → 「用这个计划」保存,之后跟进度
const lineKey = (l) => (l.type === 'item' ? l.id : l.key);
function PlanView({ items, L, budget, setBudget, bCur, curs, rule, habit, gaps, season, plan, setPlan, onOpen, onDone, onBack }) {
  const [off, setOff] = useState({}); // 每个方案里勾掉的
  const [bEdit, setBEdit] = useState(false);
  const B = budget && budget.amount ? Number(budget.amount) : 0;
  const m = (v) => money(Math.round(v), bCur);

  const { plans, otherCur, noPrice } = makePlans({ items, L, budget: B, cur: bCur, season, rule, gaps, look: (rule.looks || [])[0], habit });
  const offOf = (id) => off[id] || new Set();
  const flip = (id, k) => setOff((o) => { const n = new Set(o[id] || []); n.has(k) ? n.delete(k) : n.add(k); return { ...o, [id]: n }; });
  const use = (p) => {
    const on = p.lines.filter((l) => !offOf(p.id).has(lineKey(l)));
    if (!on.length) return alert('这个方案里一件都没选。');
    setPlan({
      name: p.name, cur: bCur, budget: B || null, season, at: new Date().toISOString(),
      lines: on.map(({ type, id, key, name, brand, cat, color, price, lo, hi, q, why }) => ({ type, id, key, name, brand, cat, color, price, lo, hi, q, why })),
    });
    onDone();
  };
  const lack = gaps.filter((g) => g.need > 0);
  const occ = occNames(habit.occasions);

  return (
    <div className="bpv">
      <aside className="bpv-side">
        <div className="bpv-step"><b>1</b> 这次的预算</div>
        <div className="bpv-budget">
          {bEdit || !B ? (
            <div className="wb-in">
              <select value={bCur} onChange={(e) => setBudget({ amount: B || null, currency: e.target.value })} aria-label="预算货币">
                {curs.map((c) => <option key={c} value={c}>{SYM[c] || c || '—'}</option>)}
              </select>
              <input autoFocus={bEdit} type="number" min="0" step="any" defaultValue={B || ''} placeholder="这次最多花多少,比如 500"
                onBlur={(e) => { const v = e.target.value ? Number(e.target.value) : null; if ((v || 0) !== B) setBudget({ amount: v, currency: bCur }); setBEdit(false); }}
                onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} aria-label="预算金额" />
            </div>
          ) : (
            <button className="bpv-bnum" onClick={() => setBEdit(true)} title="点一下修改">{m(B)} <span>✎</span></button>
          )}
        </div>

        <div className="bpv-step"><b>2</b> 按你的情况</div>
        <dl className="bpv-me">
          <dt>目标</dt><dd>{goalName(habit.goal) || <span className="meta">没填</span>}</dd>
          <dt>常去</dt><dd>{occ.length ? occ.join('、') : <span className="meta">没填</span>}</dd>
          <dt>风格</dt><dd>{rule.looks && rule.looks.length ? rule.looks.join('、') : <span className="meta">没填</span>}</dd>
          <dt>配色</dt><dd>{rule.name}</dd>
          <dt>还缺</dt><dd>{lack.length ? lack.map((g) => `${g.cat} ${g.need}`).join(' · ') : '衣橱都齐了'}<span className="meta">(按「{season}」)</span></dd>
        </dl>
        <p className="note">这些来自你的个人资料和页面上的「衣橱还缺」。想改:资料在「设置」里,缺几件在页面上点「改」。</p>
        {(otherCur > 0 || noPrice > 0) && <p className="note">{otherCur ? `${otherCur} 件不是 ${SYM[bCur] || bCur} 标价` : ''}{otherCur && noPrice ? ',' : ''}{noPrice ? `${noPrice} 件没有价格` : ''},没放进方案。</p>}
        {plan && <button className="link" onClick={onBack}>← 回到我现在的方案</button>}
      </aside>

      <div className="bpv-main">
        <div className="bpv-step"><b>3</b> 选一个方案 <span className="meta">勾掉不想要的,合计马上重算</span></div>
        <p className="bpv-hint">标了「必买」、到了目标价的衣服会优先放进方案;想调整就先关掉窗口,在列表里改好再生成。</p>
        <div className="bpv-cards">
          {plans.map((p) => {
            const o = offOf(p.id);
            const on = p.lines.filter((l) => !o.has(lineKey(l)));
            const tot = on.reduce((n, l) => n + l.price, 0);
            const over = B && tot > B;
            const nSug = on.filter((l) => l.type === 'sug').length;
            return (
              <section key={p.id} className={'bpc' + (p.best ? ' best' : '')}>
                <header>
                  <div className="bpc-t">{p.name}{p.best && <span className="bpc-badge">推荐</span>}</div>
                  <div className="bpc-d">{p.desc}</div>
                  <div className={'bpc-sum' + (over ? ' over' : '')}>{m(tot)}{nSug > 0 && <span className="bpc-ab">约</span>}</div>
                  <div className="bpc-left">{!B ? '还没填预算' : over ? `超预算 ${m(tot - B)}${p.id === 'ideal' ? ` · 可以分 ${Math.ceil(tot / B)} 个月买` : ''}` : `预算还剩 ${m(B - tot)}`}</div>
                </header>
                {p.lines.length === 0 ? (
                  <p className="bpc-empty">{p.id === 'save' ? '购物计划里还没有「必买」或者降价的衣服。' : '购物计划是空的,衣橱也不缺什么。'}</p>
                ) : (
                  <ul className="bpc-list">
                    {p.lines.map((l) => {
                      const k = lineKey(l);
                      const sel = !o.has(k);
                      return (
                        <li key={k} className={(l.type === 'sug' ? 'sug' : '') + (sel ? '' : ' off')}>
                          <label className="wl-chk"><input type="checkbox" checked={sel} onChange={() => flip(p.id, k)} aria-label={`选 ${l.name}`} /><span /></label>
                          <div className="pl-b">
                            <div className="pl-n">
                              {l.type === 'sug' ? <><i className="pl-dot" style={{ background: COLOR_HEX[l.color] || 'var(--line)' }} />建议补:{l.name}</>
                                : <button className="link-plain" onClick={() => onOpen(l.id)}>{l.brand && <span className="pl-br">{l.brand} </span>}{l.name}</button>}
                            </div>
                            <div className="pl-w">{l.why}</div>
                            {l.type === 'sug' && <div className="pl-s"><a href={shopSearch(l.q)} target="_blank" rel="noreferrer">搜同款</a><a href={xhsSearch(l.q)} target="_blank" rel="noreferrer">小红书灵感</a></div>}
                          </div>
                          <div className="pl-p">{l.type === 'sug' ? `${m(l.lo)}–${Math.round(l.hi)}` : m(l.price)}</div>
                        </li>
                      );
                    })}
                  </ul>
                )}
                <button className={'btn' + (p.best ? ' p' : '')} disabled={!on.length} onClick={() => use(p)}>用这个方案</button>
              </section>
            );
          })}
        </div>
      </div>
    </div>
  );
}

// 保存好的计划:买到一件划掉一件,看已经花了多少
function PlanProgress({ items, plan, setPlan, onRedo, onOpen, onBoughtMany }) {
  const cur = plan.cur;
  const m = (v) => money(Math.round(v), cur);
  const rows = plan.lines.map((l) => {
    if (l.type === 'sug') return { ...l, done: !!l.done, gone: false };
    const it = items.find((x) => x.id === l.id);
    return { ...l, it, done: !!it && it.status === 'own', gone: !it, price: it && it.price ? Number(it.price) * (it.qty || 1) : l.price };
  });
  const live = rows.filter((r) => !r.gone);
  const done = live.filter((r) => r.done);
  const spent = done.reduce((n, r) => n + r.price, 0);
  const total = live.reduce((n, r) => n + r.price, 0);
  const B = plan.budget || 0;
  const pct = total ? Math.min(100, Math.round((spent / total) * 100)) : 0;
  const markSug = (key, v) => setPlan({ ...plan, lines: plan.lines.map((l) => (l.type === 'sug' && l.key === key ? { ...l, done: v } : l)) });
  return (
    <div className="pp">
      <aside className="pp-side">
        <div className="pp-name">{plan.name}</div>
        <div className="meta">{new Date(plan.at).toLocaleDateString('zh-CN')} 做的 · 按{plan.season || ''}天</div>
        <div className="pp-big">{m(spent)}<span> / {m(total)}</span></div>
        <div className="pp-bar"><i style={{ width: pct + '%' }} /></div>
        <div className="pp-meta">
          <span>买到 <b>{done.length}</b> / {live.length} 件</span>
          {B > 0 && <span className={spent > B ? 'bad' : ''}>预算 {m(B)} · {spent > B ? `超了 ${m(spent - B)}` : `还剩 ${m(B - spent)}`}</span>}
        </div>
        {done.length === live.length && live.length > 0 && <p className="pp-yay">全部买齐啦 🎉 你的衣橱又完整了一点</p>}
        <div className="pp-act">
          <button className="btn sm" onClick={onRedo}>重新做方案</button>
          <button className="link danger" onClick={() => confirm('删掉这个购物方案?(购物计划里的衣服不会被删)') && setPlan(null)}>删掉方案</button>
        </div>
      </aside>
      <ul className="pp-list">
        {rows.map((r) => (
          <li key={lineKey(r)} className={(r.type === 'sug' ? 'sug' : '') + (r.done ? ' done' : '') + (r.gone ? ' gone' : '')}>
            <span className="pp-st">{r.done ? '✓' : ''}</span>
            <div className="pl-b">
              <div className="pl-n">
                {r.type === 'sug' ? <><i className="pl-dot" style={{ background: COLOR_HEX[r.color] || 'var(--line)' }} />建议补:{r.name}</>
                  : r.gone ? <>{r.name}<span className="meta"> · 已经从购物计划删掉了</span></>
                    : <button className="link-plain" onClick={() => onOpen(r.id)}>{r.brand && <span className="pl-br">{r.brand} </span>}{r.name}</button>}
              </div>
              <div className="pl-w">{r.why}</div>
              {r.type === 'sug' && !r.done && <div className="pl-s"><a href={shopSearch(r.q)} target="_blank" rel="noreferrer">搜同款</a><a href={xhsSearch(r.q)} target="_blank" rel="noreferrer">小红书灵感</a></div>}
            </div>
            <div className="pl-p">{r.type === 'sug' ? `约 ${m(r.price)}` : m(r.price)}</div>
            <div className="pp-do">
              {r.type === 'sug'
                ? <button className={r.done ? 'link' : 'btn sm'} onClick={() => markSug(r.key, !r.done)}>{r.done ? '撤销' : '买到了'}</button>
                : !r.done && !r.gone && <>
                  {r.it.url && <a className="link" href={r.it.url} target="_blank" rel="noreferrer">去官网</a>}
                  <button className="btn sm" onClick={() => onBoughtMany([r.it])}>买到了</button>
                </>}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Wishlist({ items, L, wid, wardrobes, onWardrobe, q, setQ, check, busy, info, onOpen, patch, onBought, onBoughtMany, del, budget, setBudget, plan, setPlan, rule, profile, gapNeed, setGapNeed }) {
  const [planOpen, setPlanOpen] = useState(null); // 'gen' 生成方案 / 'view' 看进度
  const habit = { goal: (profile || {}).goal, occasions: (profile || {}).occasions || [] };
  const [pvSel, setPvSel] = useState(null); // 「衣橱还缺」上面选的主分类
  const [day, setDay] = useState(null); // 购物日历上点的那一天
  const [gapEdit, setGapEdit] = useState(false);
  const [sort, setSort] = useState('new');
  const [prio, setPrio] = useState('all');
  const [cat, setCat] = useState('all');
  const [pstat, setPstat] = useState('all');
  const [brand, setBrand] = useState('all');
  const [moreBrand, setMoreBrand] = useState(false);
  const [bEdit, setBEdit] = useState(false);
  const [sel, setSel] = useState(() => new Set()); // 勾选的衣服(算总价、一起操作)
  const want = items.filter((i) => i.status === 'want');
  const kw = q.trim().toLowerCase();
  const byQ = kw ? want.filter((i) => `${i.name} ${i.brand || ''} ${i.note || ''}`.toLowerCase().includes(kw)) : want;
  const byP = byQ.filter((i) => prio === 'all' || prioOf(i) === prio);
  const brandOf = (i) => (i.brand || '').trim();
  const pf = (PSTAT.find((x) => x[0] === pstat) || PSTAT[0])[2];
  // 每组的件数按“其它条件都满足”来算
  const okCat = (i) => cat === 'all' || i.category === cat;
  const okBrand = (i) => brand === 'all' || brandOf(i).toLowerCase() === brand;
  const okDay = (i) => { if (!day) return true; const w = whenOf(i); return (w.kind === 'now' ? ymd(new Date()) : w.date) === day; };
  const list = byP.filter((i) => okCat(i) && okBrand(i) && pf(i) && okDay(i));
  const brands = [...new Map(byQ.filter(brandOf).map((i) => [brandOf(i).toLowerCase(), brandOf(i)])).entries()].sort((a, b) => a[1].localeCompare(b[1]));
  // 离目标价还差多少(比例);没填目标价的排最后
  const gap = (i) => (i.price && i.target_price ? (Number(i.price) - Number(i.target_price)) / Number(i.target_price) : 1e9);
  const sorted = [...list].sort((a, b) =>
    sort === 'drop' ? dropOf(a) - dropOf(b)
      : sort === 'cheap' ? (a.price ? Number(a.price) : 1e12) - (b.price ? Number(b.price) : 1e12)
        : sort === 'pricey' ? (b.price ? Number(b.price) : -1) - (a.price ? Number(a.price) : -1)
          : sort === 'near' ? gap(a) - gap(b)
        : sort === 'prio' ? (PRIO_RANK[a.priority || 'want'] - PRIO_RANK[b.priority || 'want']) || (new Date(b.created_at) - new Date(a.created_at))
          : new Date(b.created_at) - new Date(a.created_at));
  const hits = want.filter(hit).length;
  const total = sumPrice(list);
  const unpriced = list.filter((i) => !i.price).length;
  // 预算:用购物计划里最常见的货币
  const curCount = {};
  want.forEach((i) => { if (i.price) curCount[i.currency || ''] = (curCount[i.currency || ''] || 0) + 1; });
  const bCur = (budget && budget.currency != null) ? budget.currency : (Object.entries(curCount).sort((a, b) => b[1] - a[1])[0] || ['USD'])[0];
  const bAmt = budget && budget.amount ? Number(budget.amount) : 0;
  const listIn = sumIn(list, bCur);
  // 只算还在列表里的勾选
  const picked = sorted.filter((i) => sel.has(i.id));
  const allOn = sorted.length > 0 && picked.length === sorted.length;
  const toggle = (id) => setSel((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const pickAll = () => setSel(allOn ? new Set() : new Set(sorted.map((i) => i.id)));
  const pickedPrice = sumPrice(picked);
  const pickedNoPrice = picked.filter((i) => !i.price).length;
  const pickedPcs = picked.reduce((n, i) => n + (i.qty || 1), 0);
  // 和收藏时比省了多少;按目标价买要多少
  const saved = sumPrice(picked.filter((i) => i.price && i.orig_price && Number(i.orig_price) > Number(i.price))
    .map((i) => ({ ...i, price: Number(i.orig_price) - Number(i.price) })));
  const pickedIn = sumIn(picked, bCur);
  const atTarget = picked.some((i) => i.target_price) ? sumPrice(picked.map((i) => ({ ...i, price: i.target_price || i.price }))) : '';
  const bulk = (fn) => { picked.forEach(fn); setSel(new Set()); };
  const planIds = new Set(plan ? plan.lines.filter((l) => l.type === 'item').map((l) => l.id) : []);
  const curs = [...new Set([bCur, ...Object.keys(curCount), 'USD', 'CNY', 'EUR', 'GBP', 'JPY'])];
  // 衣橱还缺什么:跟着当前衣橱自己的分类走。主分类的选项在上面切换,别的分类每个一行
  const dims = dimsOf(L).map((d) => ({ ...d, opts: d.id === 'season' ? d.opts.filter((o) => o.name !== allName(L)) : d.opts })).filter((d) => d.opts.length);
  const prim = dims[0];
  const pOpts = prim ? prim.opts : [];
  const defPv = (() => {
    if (!prim) return null;
    if (prim.id === 'season') {
      const want = habit.goal === 'season' ? nextSeason(nowSeason()) : nowSeason();
      return (pOpts.find((o) => o.name.includes(want)) || pOpts[0]).name;
    }
    return pOpts[0].name;
  })();
  const pv = pvSel && pOpts.some((o) => o.name === pvSel) ? pvSel : defPv;
  const needAll = (gapNeed || {})[wid] || {};
  const adj = needAll[pv] || {};
  const rows = prim && dims.length > 1 ? gapRows({ items, L, dims, pv, rule, habit, adj }) : [];
  const setNeed = (key, n) => setGapNeed({ ...(gapNeed || {}), [wid]: { ...needAll, [pv]: { ...adj, [key]: Math.max(0, n) } } });
  const needTotal = rows.reduce((n, r) => n + r.cells.reduce((m, c) => m + c.need, 0), 0);
  const gaps = prim ? planGaps({ items, L, dims, pv, rule, habit, adjAll: needAll }) : [];
  const season = prim && prim.id === 'season' ? pv : (nowSeasonName(L) || nowSeason());
  // 购物方案的进度(给顶部小横条用)
  const planRows = plan ? plan.lines.map((l) => {
    if (l.type === 'sug') return { done: !!l.done, price: l.price };
    const it = items.find((x) => x.id === l.id);
    return it ? { done: it.status === 'own', price: it.price ? Number(it.price) * (it.qty || 1) : l.price } : null;
  }).filter(Boolean) : [];
  const planDone = planRows.filter((r) => r.done);
  const planSpent = planDone.reduce((n, r) => n + r.price, 0);
  const planTotal = planRows.reduce((n, r) => n + r.price, 0);
  const planModal = planOpen && (
    <div className="sheet-bg center detail-bg" onClick={() => setPlanOpen(null)}>
      <div className="sheet bp-modal" role="dialog" aria-modal="true" aria-label="购物方案" onClick={(e) => e.stopPropagation()}>
        <button className="sheet-x" onClick={() => setPlanOpen(null)} aria-label="关闭">✕</button>
        {planOpen === 'view' && plan
          ? <PlanProgress items={items} plan={plan} setPlan={(v) => { setPlan(v); if (!v) setPlanOpen(null); }} onRedo={() => setPlanOpen('gen')} onOpen={(id) => { setPlanOpen(null); onOpen(id); }} onBoughtMany={onBoughtMany} />
          : <>
            <h2 className="bp-title">✨ 生成购物方案</h2>
            <PlanView items={items} L={L} budget={budget} setBudget={setBudget} bCur={bCur} curs={curs} rule={rule} habit={habit} gaps={gaps} season={season} plan={plan} setPlan={setPlan}
              onOpen={(id) => { setPlanOpen(null); onOpen(id); }} onDone={() => setPlanOpen('view')} onBack={() => setPlanOpen('view')} />
          </>}
      </div>
    </div>
  );

  return (
    <>
    {planModal}
    <div className="wd-layout">
      <aside className="wd-side wl-wish-side" aria-label="筛选">
        <WardrobePick wardrobes={wardrobes} wid={wid} onChange={onWardrobe} />
        {rows.length > 0 && (
          <div className={'gp side' + (gapEdit ? ' editing' : '')} data-tour="wish-gaps">
            <div className="gp-head">
              <span className="gp-t">衣橱还缺</span>
              <span className="gp-sum">{needTotal ? <><b>{needTotal}</b> 件</> : '都够了 ✓'}</span>
              {gapEdit
                ? <button className="btn sm p gp-edit" onClick={() => setGapEdit(false)}>完成</button>
                : <button className="btn sm p gp-edit" onClick={() => setGapEdit(true)}>修改</button>}
            </div>
            <div className="seg mini gp-tabs" role="group" aria-label={prim.title}>
              {pOpts.map((o) => <button key={o.name} aria-pressed={pv === o.name} onClick={() => setPvSel(o.name)}>{o.icon ? o.icon + ' ' : ''}{o.name}</button>)}
            </div>
            {gapEdit && <p className="gp-tip">点 − + 改件数,改完点「完成」。{Object.keys(adj).length > 0 && <button className="link" onClick={() => setGapNeed({ ...(gapNeed || {}), [wid]: { ...needAll, [pv]: {} } })}>恢复系统算的</button>}</p>}
            {rows.map((r) => {
              const cells = gapEdit ? r.cells : r.cells.filter((c) => c.need > 0 || c.have > 0);
              if (!cells.length) return null;
              return (
                <div key={r.id} className="gp-row">
                  <span className="gp-rt">{r.title}</span>
                  <div className="gp-list">
                    {cells.map((c) => (
                      <span key={c.key} className={'gp-chip' + (c.need ? '' : ' ok') + (r.id === 'category' && cat === c.opt ? ' on' : '')}>
                        <button className="gp-c" onClick={() => r.id === 'category' && setCat(cat === c.opt ? 'all' : c.opt)} title={r.id === 'category' ? `只看想买的${c.opt}` : undefined}>
                          {c.icon && <span className="ico">{c.icon}</span>}{c.opt}
                          {c.need ? <b>缺 {c.need}</b> : c.ruled || c.edited ? <b>够了</b> : null}
                          <span className="gp-have">有 {c.have}</span>
                        </button>
                        {gapEdit && <span className="pg-q"><button onClick={() => setNeed(c.key, c.need - 1)} aria-label={`${c.opt} 少一件`}>−</button><button onClick={() => setNeed(c.key, c.need + 1)} aria-label={`${c.opt} 多一件`}>+</button></span>}
                      </span>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        )}
        <SideList tour="wish-pstat" title="价格状态" cur={pstat} on={setPstat} list={no0(PSTAT.map(([v, t, fn]) => [v, t, byP.filter((i) => okCat(i) && okBrand(i) && fn(i)).length]), pstat)} />
        <SideList tour="wish-prio" title="优先级" cur={prio} on={setPrio} list={no0([
          ['all', '全部', byQ.length],
          ...PRIO.map(([v, t]) => [v, t, byQ.filter((i) => prioOf(i) === v).length]),
        ], prio)} />
        {L.categories.length > 0 && (
          <SideList title={L.categoryTitle} cur={cat} on={setCat} list={no0([
            ['all', '全部', byP.filter((i) => okBrand(i) && pf(i)).length],
            ...L.categories.map((c) => [c.name, lab(c), byP.filter((i) => i.category === c.name && okBrand(i) && pf(i)).length]),
          ], cat)} />
        )}
        {brands.length > 0 && (
          <SideList tour="wish-brand" title="品牌" cur={brand} on={setBrand} list={no0([
            ['all', '全部', byP.filter((i) => okCat(i) && pf(i)).length],
            ...brands.filter(([k], n) => moreBrand || n < 4 || k === brand).map(([k, name]) => [k, name, byP.filter((i) => brandOf(i).toLowerCase() === k && okCat(i) && pf(i)).length]),
          ], brand)} />
        )}
        {brands.length > 4 && <button className="link sl-more" onClick={() => setMoreBrand(!moreBrand)}>{moreBrand ? '收起' : `还有 ${brands.length - 4} 个品牌`}</button>}
        {info && <div className="side-foot col"><p className="note ok">{info}</p></div>}
      </aside>

      <div className="wd-main">
        <div className="wl-top">
          <div className={'wl-budget' + (bAmt && listIn > bAmt ? ' wl-over' : '')} data-tour="wish-budget">
            {bEdit ? (
              <div className="wb-in">
                <select value={bCur} onChange={(e) => setBudget({ amount: bAmt || null, currency: e.target.value })} aria-label="预算货币">
                  {curs.map((c) => <option key={c} value={c}>{SYM[c] || c || '—'}</option>)}
                </select>
                <input autoFocus type="number" min="0" step="any" defaultValue={bAmt || ''} placeholder="预算,比如 500"
                  onBlur={(e) => { const v = e.target.value ? Number(e.target.value) : null; if ((v || 0) !== bAmt) setBudget({ amount: v, currency: bCur }); setBEdit(false); }}
                  onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') setBEdit(false); }} aria-label="预算金额" />
              </div>
            ) : bAmt > 0 ? (
              <>
                <div className="wb-line">
                  <span className="wb-l">预算</span>
                  <button className="wb-num" onClick={() => setBEdit(true)} title="点一下修改">{money(bAmt, bCur)}<span>✎</span></button>
                  <span className="wb-res">{listIn > bAmt ? <>全买会超出 <b>{money(listIn - bAmt, bCur)}</b></> : <>全买完还剩 <b>{money(bAmt - listIn, bCur)}</b></>}</span>
                </div>
              </>
            ) : (
              <button className="wb-add" onClick={() => setBEdit(true)}>＋ 设个预算</button>
            )}
            <div className="wl-stats">
              <span><b>{list.length}</b> 件想买</span>
              <span>全买 <b>{total || '—'}</b></span>
              {hits > 0 && <span className="ok"><b>{hits}</b> 件到目标价</span>}
              {unpriced > 0 && <span>{unpriced} 件没有价格</span>}
            </div>
          </div>
          <div className="wl-check">
            <div className="wl-btns">
              <button className="btn sm" data-tour="wish-check" onClick={check} disabled={busy}>{busy ? '检查中…' : '↻ 立即检查价格'}</button>
              <button className="btn sm p wl-plan-btn" data-tour="wish-plan" onClick={() => setPlanOpen('gen')}>✨ 生成购物方案</button>
            </div>
            <span className="meta">价格每天也会自动检查一次</span>
          </div>
          {bAmt > 0 && (() => {
            const pct = Math.round((listIn / bAmt) * 100);
            const w = Math.max(2, Math.min(100, pct));
            return (
              <div className="wb-track" title={`全买是预算的 ${pct}%`}>
                <i style={{ width: w + '%', backgroundSize: (10000 / w) + '% 100%' }} />
                <span className={'wb-pct' + (pct > 100 ? ' over' : pct >= 70 ? ' warn' : '')}>{pct}%</span>
              </div>
            );
          })()}
        </div>
        {plan && (
          <button className="plan-strip" onClick={() => setPlanOpen('view')} data-tour="wish-plan-strip">
            <span className="ps-t">当前方案</span>
            <span className="ps-n">{plan.name}</span>
            <span className="ps-bar"><i style={{ width: (planTotal ? Math.min(100, Math.round((planSpent / planTotal) * 100)) : 0) + '%' }} /></span>
            <span>已买 <b>{planDone.length}</b> / {planRows.length} 件</span>
            <span>{money(Math.round(planSpent), plan.cur)} / {money(Math.round(planTotal), plan.cur)}</span>
            <span className="ps-go">查看 ›</span>
          </button>
        )}
        {want.length > 0 && <ShopTimeline want={want} day={day} setDay={setDay} />}
        {want.length > 0 && (
          <div className="wl-selbar">
            {sorted.length > 0 && <label className="wl-chk all"><input type="checkbox" checked={allOn} ref={(el) => el && (el.indeterminate = picked.length > 0 && !allOn)} onChange={pickAll} /><span />全选{picked.length ? ` · 已选 ${picked.length} 件` : ''}</label>}
            {sorted.length > 0 && <span className="meta">勾选几件,下面会算出加起来多少钱</span>}
            <input className="search wl-search" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="🔍 搜名字、品牌或备注" aria-label="搜索" />
            <label className="wl-sort" data-tour="wish-sort">排序
              <select value={sort} onChange={(e) => setSort(e.target.value)}>
                {[['new', '最新收藏'], ['drop', '降价最多'], ['near', '离目标价最近'], ['cheap', '价格从低到高'], ['pricey', '价格从高到低'], ['prio', '优先级']].map(([v, t]) => <option key={v} value={v}>{t}</option>)}
              </select>
            </label>
          </div>
        )}
        {want.length === 0 ? (
          <div className="empty">购物计划还是空的。在服装官网右键 → Wearlist → 收藏为想买。</div>
        ) : sorted.length === 0 ? (
          <div className="empty">没有符合的衣服。</div>
        ) : (
          <>
          <ul className="wl">
                    {sorted.map((i) => {
                      const d = Math.round(dropOf(i) * 100);
                      // 是不是已经有一件一样的了(衣橱里优先;明知重复还添加的会记下 dup_of)
                      const twin = (i.dup_of && items.find((x) => x.id === i.dup_of))
                        || items.find((x) => x.id !== i.id && x.status === 'own' && sameItem(i, x))
                        || items.find((x) => x.id !== i.id && x.status === 'want' && sameItem(i, x));
                      // 同一款、别的颜色(每个颜色算一件,只是提醒一下)
                      const colorsHad = twin ? [] : findColors(i, items);
                      return (
                        <li key={i.id} className={'wl-row' + (sel.has(i.id) ? ' on' : '')}>
                          <label className="wl-chk" title="选择"><input type="checkbox" checked={sel.has(i.id)} onChange={() => toggle(i.id)} aria-label={`选择 ${i.name}`} /><span /></label>
                          <button className={'wl-img' + (isCut(i) ? ' cut' : imgOf(i) ? ' photo' : '')} onClick={() => onOpen(i.id)} aria-label={`看 ${i.name} 的详情`}>
                            {imgOf(i) ? <img src={imgOf(i)} alt="" referrerPolicy="no-referrer" loading="lazy" decoding="async" /> : <span className="gm-ph">{iconOf(L, i.category) || '👕'}</span>}
                          </button>
                          <div className="wl-info">
                            {i.brand && <div className="gm-b">{i.brand}</div>}
                            <button className="wl-name" onClick={() => onOpen(i.id)}>{i.demo && <span className="demo-b">示例</span>}{planIds.has(i.id) && <span className="plan-b">方案里</span>}{i.name}{(i.qty || 1) > 1 && <span className="qty-b">×{i.qty}</span>}</button>
                            <div className="wl-sub">
                              {i.attrs && i.attrs.colors && i.attrs.colors.length > 1 && (
                                <button className="wl-cols" onClick={() => onOpen(i.id)} title="点开看所有颜色">
                                  {i.attrs.colors.slice(0, 8).map((c) => <i key={c.name} className={c.name.toLowerCase() === (i.attrs.variant || '').toLowerCase() ? 'mine' : ''} style={{ background: dotBg(c) }} />)}
                                  <span>{i.attrs.variant || ''}</span>
                                </button>
                              )}
                              <WhenPill i={i} onClick={() => onOpen(i.id)} />
                              {i.target_price && <span className="wl-tg">目标 {money(i.target_price, i.currency)}</span>}
                              {i.note && <span className="wl-nt" title={i.note}>✎ {i.note}</span>}
                            </div>
                            {twin && (
                              <div className="dup">
                                {twin.status === 'own' ? '衣橱里' : '购物计划里'}已经有一件了{i.dup_of ? ' · 这是再添加的' : ''}
                                <button className="link" onClick={() => onOpen(twin.id)}>看看</button>
                              </div>
                            )}
                            {colorsHad.length > 0 && (
                              <div className="dup soft">
                                已经有这款的 {colorsHad.map((x) => `${x.attrs.variant}(${x.status === 'own' ? '已拥有' : '想买'})`).join('、')}
                                <button className="link" onClick={() => onOpen(colorsHad[0].id)}>看看</button>
                              </div>
                            )}
                          </div>
                          <div className="wl-pc">
                            <PriceClick i={i} patch={patch} className="price" />
                            <div className="wl-pc-sub">
                              {d < 0 && <span className="down">↓{Math.abs(d)}%</span>}
                              {d > 0 && <span className="up">↑{d}%</span>}
                              {(i.price_history || []).length > 1 && <Spark pts={[...i.price_history].sort((a1, b1) => new Date(a1.checked_at) - new Date(b1.checked_at))} />}
                            </div>
                            {hit(i) && <span className="pill">到目标价了</span>}
                          </div>
                          <div className="wl-act">
                            <button className="btn sm p" onClick={() => onBought(i)}>买到了</button>
                            <div className="wl-act-s">
                              {i.url && <a className="link" href={i.url} target="_blank" rel="noreferrer">官网 ↗</a>}
                              <button className="link danger" onClick={() => confirm('从购物计划里删掉这件?') && del(i.id)}>删除</button>
                            </div>
                          </div>
                        </li>
                      );
                    })}
          </ul>
          </>
        )}
      </div>

      {picked.length > 0 && (
        <div className="wl-tray" role="region" aria-label="已选的衣服">
          <div className="wt-sum">
            <div className="wt-n">已选 <b>{picked.length}</b> 件{pickedPcs !== picked.length ? `(共 ${pickedPcs} 件)` : ''}</div>
            <div className="wt-total">{pickedPrice || '—'}</div>
            <div className="wt-sub">
              {saved && <span className="ok">比收藏时省 {saved}</span>}
              {atTarget && <span>都等到目标价:{atTarget}</span>}
              {bAmt > 0 && (pickedIn > bAmt
                ? <span className="bad">超预算 {money(pickedIn - bAmt, bCur)}</span>
                : <span className="ok">预算内,还剩 {money(bAmt - pickedIn, bCur)}</span>)}
              {pickedNoPrice > 0 && <span>{pickedNoPrice} 件没有价格,没算进去</span>}
            </div>
          </div>
          <div className="wt-act">
            <div className="wl-prio" role="group" aria-label="一起改优先级">
              {PRIO.map(([v, t]) => <button key={v} onClick={() => bulk((i) => patch(i.id, { priority: v }))}>{t}</button>)}
            </div>
            <button className="btn sm p" onClick={() => confirm(`这 ${picked.length} 件都买到了?会一起移进衣橱。`) && (onBoughtMany(picked), setSel(new Set()))}>都买到了</button>
            <button className="link danger" onClick={() => confirm(`从购物计划里删掉这 ${picked.length} 件?`) && bulk((i) => del(i.id))}>删除</button>
            <button className="wt-x" onClick={() => setSel(new Set())} aria-label="取消选择">×</button>
          </div>
        </div>
      )}
    </div>
    </>
  );
}

// “搭配”:每个品类一行,用箭头换衣服,可以锁住、随机、保存
// ---------- 智能搭配(免费规则版) ----------
const WEATHER = [['cold', '冷', '10°C 以下'], ['cool', '凉', '10–18°C'], ['warm', '暖', '18–26°C'], ['hot', '热', '26°C 以上']];
const WANT_WARM = { cold: ['厚', '加绒'], cool: ['常规', '厚'], warm: ['常规', '薄'], hot: ['薄'] };
const BAD_WARM = { cold: ['薄'], cool: [], warm: ['加绒'], hot: ['厚', '加绒'] };
const OUTER_RE = /coat|jacket|parka|blazer|outer|puffer|trench|外套|夹克|大衣|风衣|羽绒|西装/i;
// 这个品类在一套衣服里是什么角色:外套 / 上衣 / 下装 / 连衣裙 / 鞋 / 配饰
function roleOf(c) {
  const t = `${c.name} ${(c.keywords || []).join(' ')}`;
  if (OUTER_RE.test(c.name)) return 'outer';
  const g = groupOf(c);
  if (g === 'upper') return OUTER_RE.test(t) && !/shirt|tee|top|衬衫|上衣|T恤/i.test(c.name) ? 'outer' : 'top';
  if (g === 'pants') return 'bottom';
  if (g === 'dress') return /skirt|半身|短裙|长裙/i.test(c.name) && !/dress|连衣/i.test(c.name) ? 'bottom' : 'dress';
  if (g === 'shoes') return 'shoes';
  if (g) return 'acc';
  return 'other';
}
// 给一件衣服打分,返回 [分数, 理由]
function scoreItem(i, ctx) {
  const a = i.attrs || {};
  let sc = Math.random() * 0.8; const why = [];
  if (a.warmth) {
    if (WANT_WARM[ctx.weather].includes(a.warmth)) { sc += 3; why.push(`${a.warmth},适合${WEATHER.find((w) => w[0] === ctx.weather)[1]}天`); }
    else if (BAD_WARM[ctx.weather].includes(a.warmth)) sc -= 4;
  }
  if (ctx.style !== 'any' && a.style) {
    if (a.style === ctx.style) { sc += 3; why.push(`${a.style}风`); } else sc -= 1;
  }
  if (i.status === 'own') sc += 1;
  if (ctx.color && a.color === ctx.color) { sc += 3; why.push(`你想要的${a.color}`); }
  if (ctx.mood === 'tired' && a.fit === '宽松') { sc += 1.5; why.push('宽松舒服'); }
  // 配色:按这个人的配色原则(资料里算出来的,跳过就是三色原则)
  const [cs, cw] = colorScore(a.color, ctx.colors, ctx.rule, ctx.nearFace);
  sc += cs; if (cw) why.push(cw);
  return [sc, why];
}

// ---------- 衣橱管家:像聊天一样一问一答,按你自己的分类提问 ----------
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function Stylist({ L, rule, profile, roles, poolOf, run, byId, onOpen, onSave, onLook }) {
  const P = useRef({});
  P.current = { run, poolOf, onSave, onLook }; // 对话是异步的,用最新的函数(不然会用到旧的筛选条件)
  const [msgs, setMsgs] = useState([]);
  const [chips, setChips] = useState(null);
  const chipsRef = useRef(null);  // 每个选项:[按钮文字, 要做的事, 打字时能对上的关键词]
  const hintRef = useRef('');     // 当前在问什么(听不懂时提醒一下)
  const [typing, setTyping] = useState(false);
  const [text, setText] = useState('');
  const busy = useRef(false);
  const ctx = useRef({});
  const box = useRef(null);
  const alive = useRef(0); // 重新开始时,旧的对话不再继续
  useEffect(() => { const b = box.current; if (b) b.scrollTop = b.scrollHeight; }, [msgs, typing, chips]);

  const bot = async (m, run0) => {
    const me = alive.current;
    setTyping(true);
    await sleep(typeof m === 'string' ? Math.min(1100, 350 + m.length * 18) : 500);
    if (me !== alive.current) throw new Error('stop');
    setTyping(false);
    setMsgs((a) => [...a, { from: 'bot', ...(typeof m === 'string' ? { text: m } : m) }]);
  };
  const me = (text) => setMsgs((a) => [...a, { from: 'me', text }]);
  const ask = (list, hint) => { chipsRef.current = list; hintRef.current = hint || '可以直接点下面的按钮回答我~'; setChips(list); };
  const runStep = async (fn) => { busy.current = true; try { await fn(); } catch { /* 重新开始了 */ } busy.current = false; };
  const answer = (label, fn) => { if (busy.current) return; chipsRef.current = null; setChips(null); me(label); runStep(fn); };
  // 打字:不管现在问到哪一步,一句话里能听出的天气、场合、心情、想穿什么、颜色……全部记下来,
  // 然后只问还不知道的;已经搭好了的话,「暖和一点」「换条裙子」「要红色」这种就直接重新搭
  const COLDER = { hot: 'warm', warm: 'cool', cool: 'cold', cold: 'cold' };
  const WARMER = { cold: 'cool', cool: 'warm', warm: 'hot', hot: 'hot' };
  const send = () => {
    const t = text.trim();
    if (!t || busy.current) return;
    setText('');
    me(t);
    runStep(async () => {
      const c = ctx.current;
      const u = understand(t, { cats: L.categories.map((x) => x.name) });
      if (u.restart) return start(true);
      const f = feeling(t);
      if (f) {
        await bot(empathy(f));
        if (f === 'sad' || f === 'unsure') c.mood = 'praise';
        if (f === 'tired') c.mood = 'tired';
        if ((f === 'stress' || f === 'nervous') && !c.mood) c.mood = 'praise';
      }
      if (u.help) { await bot(HELP_TEXT); return; }
      // 已经搭好一套了:保存 / 看上身效果 / 发型妆容
      if (c.last && u.save) { await P.current.onSave(c.last.ids, null, beautyPick({ looks: rule.looks, occasion: c.occasion, gender: profile && profile.gender })); await bot('存好啦!连发型妆容一起存进了右边「我的搭配」📌 还想再换换吗?'); ask(lastChips()); return; }
      if (c.last && u.look) { await bot('这一套已经摆在左边的搭配板上啦~ 可以拖一拖、叠一叠调位置 👈'); ask(lastChips()); return; }
      if (u.beauty) {
        await bot({ tips: beautyTips({ looks: rule.looks, occasion: c.occasion || u.occ, gender: profile && profile.gender, weather: c.weather || u.weather, wet: c.wet || u.wet }) });
        await bot(pick2(['弄好了一定超好看 ✨', '照着弄一下,出门回头率 +100 😆']));
        return;
      }
      // 把听懂的都记下来
      const had = { ...c };
      if (u.weather) c.weather = u.weather;
      if (u.warmer) c.weather = COLDER[c.weather || 'cool'];
      if (u.cooler) c.weather = WARMER[c.weather || 'cool'];
      if (u.wet) c.wet = true;
      if (u.occ) {
        const o = OCCASIONS.find((x) => x[0] === u.occ);
        c.occasion = u.occ;
        c.style = o[2] === 'any' ? (STYLES.includes(rule.style) ? rule.style : 'any') : o[2];
      }
      if (u.style) c.style = u.style;
      if (u.mood && !c.mood) c.mood = u.mood;
      if (u.shape) { c.shape = u.shape; c.prefer = null; }
      if (u.prefer) {
        c.prefer = u.prefer;
        const role = roles[u.prefer];
        if (role === 'dress') c.shape = 'dress'; else if (role === 'bottom' || role === 'top') c.shape = 'tb';
      }
      if (u.color) c.color = u.color;
      const changed = ['weather', 'occasion', 'style', 'mood', 'shape', 'prefer', 'color', 'wet'].some((k) => c[k] !== had[k]);
      const ack = ackLine(u);
      if (ack) await bot(ack);
      if (u.checkWeather && !u.weather) { chipsRef.current = null; setChips(null); return askWeather(); }
      // 已经搭过:改了条件就按新条件重新搭;说「换一套」就换
      if (c.last && (changed || u.again || u.decide)) { chipsRef.current = null; setChips(null); return dress(true); }
      // 让我直接搭:没说的就按默认
      if (u.decide) { chipsRef.current = null; setChips(null); if (!c.weather) c.weather = 'cool'; if (!c.mood) c.mood = 'meh'; await bot('好,交给我~ 没说到的我就按你的配色原则来挑 ✨'); return dress(); }
      if (changed) { chipsRef.current = null; setChips(null); return next(); }
      // 都没听出来:看是不是在点按钮的意思,或者闲聊
      const hit = (chipsRef.current || []).find(([, , re]) => re && re.test(t));
      if (hit) { chipsRef.current = null; setChips(null); return hit[1](); }
      const small = smallTalk(t);
      if (small) { await bot(small); return; }
      if (!f) await bot(confused(hintRef.current + ' 也可以说「怎么用」看看我能听懂什么~'));
      else if (chipsRef.current) await bot(hintRef.current);
    });
  };
  const pick2 = (a) => a[Math.floor(Math.random() * a.length)];
  // 还缺什么就问什么;都知道了就直接搭
  const next = async () => {
    const c = ctx.current;
    if (!c.weather) {
      await bot('今天天气怎么样呀?要我帮你查一下吗?');
      ask([
        ['📍 帮我查一下', askWeather, WEATHER_RE.check],
        ...WEATHER_ORDER.filter((v) => v !== 'check').map((v) => [WEATHER_CHIPS.find((w) => w[0] === v)[1], async () => { c.weather = v; await next(); }, WEATHER_RE[v]]),
      ], '说「帮我查一下」,或者告诉我冷不冷、几度都行~');
      return;
    }
    if (!c.shape && !c.prefer) return askShape();
    if (!c.occasion) return askOccasion();
    if (!c.mood) return askMood();
    return dress();
  };

  const avail = (r) => L.categories.filter((c) => roles[c.name] === r && P.current.poolOf(c).length > 0);
  const start = async (keep) => {
    alive.current++;
    ctx.current = {};
    if (!keep) setMsgs([]);
    setChips(null); chipsRef.current = null; busy.current = false;
    try {
      await bot(greeting(profile && profile.nick));
      if (!L.categories.some((c) => P.current.poolOf(c).length)) {
        await bot('不过……衣橱里还没有能搭的衣服呢 🥲 先去收藏几件,或者在衣橱页「拍照添加」,我再来帮你搭~');
        return;
      }
      await bot('先看看天气吧~ 要我帮你查一下你那边现在的天气吗?');
      ask([
        ['📍 帮我查一下', askWeather, WEATHER_RE.check],
        ...WEATHER_ORDER.filter((v) => v !== 'check').map((v) => [WEATHER_CHIPS.find((w) => w[0] === v)[1], async () => { ctx.current.weather = v; await bot(v === 'cold' ? '那要穿暖和一点哦 🧣' : v === 'hot' ? '那就清爽一点~' : '好的,记下啦~'); await askShape(); }, WEATHER_RE[v]]),
      ], '你可以说“帮我查一下”,或者告诉我冷不冷~');
    } catch { /* 重新开始了 */ }
  };
  const askWeather = async () => {
    try {
      const w = await getWeather();
      ctx.current.weather = w.level; ctx.current.wet = w.wet;
      await bot(weatherLine(w));
    } catch (e) {
      await bot(`哎呀,我没查到天气(${e.message})。你那边今天冷不冷呀?`);
      ask(WEATHER_ORDER.filter((v) => v !== 'check').map((v) => [WEATHER_CHIPS.find((w) => w[0] === v)[1], async () => { ctx.current.weather = v; await askShape(); }, WEATHER_RE[v]]), '告诉我今天冷不冷就好~');
      return;
    }
    await askShape();
  };
  // 按用户自己的分类来问:想穿裙子,还是上衣 + 裤子 / 半身裙……
  const askShape = async () => {
    if (ctx.current.shape || ctx.current.prefer) return askOccasion();
    const dress = rule.noDress ? [] : avail('dress');
    const tops = avail('top'), bottoms = avail('bottom');
    const opts = [
      ...dress.map((c) => [`${c.icon || '👗'} ${c.name}`, { shape: 'dress', prefer: c.name }, new RegExp(c.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + (/裙/.test(c.name) ? '|裙' : ''))]),
      ...(tops.length ? bottoms.map((c) => [`${(tops[0].icon || '👕')} ${tops.length === 1 ? tops[0].name : '上衣'} + ${c.name}`, { shape: 'tb', prefer: c.name }, new RegExp(c.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + (/裤/.test(c.name) ? '|裤' : ''))]) : []),
    ];
    if (opts.length >= 2) {
      const cold = ctx.current.weather === 'cold';
      const q = dress.length
        ? `${cold ? '今天这么冷,' : ''}你今天想穿${dress.map((c) => c.name).join('、')}吗?还是${bottoms.map((c) => c.name).join('、') || '别的'}?`
        : `今天下面想穿${bottoms.map((c) => c.name).join('还是')}呀?`;
      await bot(q);
      ask([...opts.map(([t, v, re]) => [t, async () => {
        Object.assign(ctx.current, v);
        if (v.shape === 'dress' && cold) await bot('冷天穿裙子也可以很好看!我会给你配件厚外套,记得穿打底袜哦~');
        await askOccasion();
      }, re]), ['🤔 你帮我决定', async () => { await bot('好,交给我~'); await askOccasion(); }, DECIDE_RE]], `想穿${opts.map(([t]) => t.replace(/^\S+\s/, '')).join('、')}都可以直接告诉我~`);
    } else await askOccasion();
  };
  const askOccasion = async () => {
    if (ctx.current.occasion) return ctx.current.mood ? dress() : askMood();
    const pre = ctx.current.preOcc && OCCASIONS.find((o) => o[0] === ctx.current.preOcc);
    if (pre) {
      ctx.current.preOcc = null;
      ctx.current.occasion = pre[0];
      ctx.current.style = pre[2] === 'any' ? (STYLES.includes(rule.style) ? rule.style : 'any') : pre[2];
      await bot(`你说要${pre[1].replace(/^\S+\s/, '')},${pre[3]}`);
      if (ctx.current.mood || ctx.current.preMood) { if (!ctx.current.mood) ctx.current.mood = ctx.current.preMood; await dress(); } else await askMood();
      return;
    }
    await bot('今天要去哪儿呀?');
    ask(OCCASIONS.map(([k, t, style, reply]) => [t, async () => {
      ctx.current.occasion = k;
      ctx.current.style = style === 'any' ? (STYLES.includes(rule.style) ? rule.style : 'any') : style;
      await bot(reply);
      if (ctx.current.mood) { await bot('你刚刚说的心情我记住啦,给你挑一套 💛'); await dress(); } else await askMood();
    }, OCC_RE[k]]), '比如“去上班”“和朋友吃饭”“约会”,直接说就好~');
  };
  const askMood = async () => {
    if (ctx.current.mood) return dress();
    if (ctx.current.preMood) { ctx.current.mood = ctx.current.preMood; await bot(moodReply[ctx.current.mood]()); await dress(); return; }
    await bot('那你今天心情怎么样?');
    ask(MOODS.map(([k, t]) => [t, async () => { ctx.current.mood = k; await bot(moodReply[k]()); await dress(); }, MOOD_RE[k]]), '开心、有点累、想被夸,都可以跟我说~');
  };
  const dress = async (again) => {
    const c = ctx.current;
    const r = P.current.run({ weather: c.weather || 'cool', style: c.style || 'any', shape: c.shape, prefer: c.prefer, mood: c.mood, color: c.color }, true);
    ctx.current.last = r;
    if (!r.ids.length) {
      await bot('嗯……符合条件的衣服不太够 😅 可以在下面放宽一下筛选,或者多收藏几件,我再试试~');
      ask([['🔁 重新聊', async () => start(), RESTART_RE]]);
      return;
    }
    await bot(again ? '换一套看看这个~' : '我帮你搭好啦,看看喜不喜欢 👇');
    await bot({ outfit: r.ids, reasons: r.reasons, note: r.tips[0] });
    if (!again) {
      await bot(compliment(c.mood, r.colors));
      await bot({ tips: beautyTips({ looks: rule.looks, occasion: c.occasion, gender: profile && profile.gender, weather: c.weather, wet: c.wet }) });
    }
    ask([
      ['🔄 换一套', async () => dress(true), AGAIN_RE],
      ['💾 保存这套', async () => { await P.current.onSave(r.ids, [OCCASIONS.find((o) => o[0] === c.occasion)?.[1].replace(/^\S+\s/, ''), (c.weather ? WEATHER_CHIPS.find((w) => w[0] === c.weather)[1].replace(/^\S+\s/, '') + '天' : null)].filter(Boolean).join(' · '), beautyPick({ looks: rule.looks, occasion: c.occasion, gender: profile && profile.gender })); await bot('存好啦!连我推荐的发型妆容一起存进了右边「我的搭配」📌 想换发型妆容,在左边「这一套的发型和妆容」里改就行~'); ask(lastChips()); }, SAVE_RE],
      ['🔁 重新聊', async () => start(), RESTART_RE],
    ], '喜欢就保存,不喜欢就说“换一套”~');
  };
  const lastChips = () => [['🔄 换一套', async () => dress(true), AGAIN_RE], ['🔁 重新聊', async () => start(), RESTART_RE]];

  useEffect(() => { start(); return () => { alive.current++; }; }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="card chat" data-tour="chat">
      <div className="chat-h">
        <span className="chat-av">W</span>
        <div><b>衣橱管家</b><span className="meta">按天气、场合和你的心情帮你搭 · 配色原则:{rule.name}</span></div>
        <button className="link" onClick={() => start()}>重新开始</button>
      </div>
      <div className="chat-box" ref={box}>
        {msgs.map((m, k) => (
          <div key={k} className={'bub ' + m.from}>
            {m.text && <p>{m.text}</p>}
            {m.outfit && (
              <div className="bub-of">
                <div className="of-row">
                  {m.outfit.map(byId).filter(Boolean).map((i) => (
                    <button key={i.id} className={'of-thumb' + (isCut(i) ? ' cut' : '')} title={i.name} onClick={() => onOpen(i.id)}>
                      {imgOf(i) ? <img src={imgOf(i)} alt={i.name} referrerPolicy="no-referrer" /> : <span>👕</span>}
                    </button>
                  ))}
                </div>
                <ul>{m.reasons.map((r) => <li key={r}>{r}</li>)}</ul>
                {m.note && <p className="meta">{m.note}</p>}
              </div>
            )}
            {m.tips && <><p>再给你一点小建议 💡</p><ul>{m.tips.map((t) => <li key={t}>{t}</li>)}</ul></>}
          </div>
        ))}
        {typing && <div className="bub bot typing"><i /><i /><i /></div>}
      </div>
      {chips && (
        <div className="chat-chips" data-tour="chat-chips">
          {chips.map(([t, fn]) => <button key={t} className="chip" onClick={() => answer(t, fn)}>{t}</button>)}
        </div>
      )}
      <form className="chat-in" onSubmit={(e) => { e.preventDefault(); send(); }}>
        <input value={text} onChange={(e) => setText(e.target.value)} maxLength={200} placeholder="直接打字也行,比如:今天 12 度,要去约会,想穿红色~" aria-label="和衣橱管家说话" />
        <button className="btn p sm" disabled={!text.trim()}>发送</button>
      </form>
    </div>
  );
}

// ---------- 看上身效果:搭配拼图 + 用自己的全身照试穿 ----------
// 拼图里每种角色的位置(占画面的比例):[x, y, 宽, 高]
const BOARD = {
  outer: [0.05, 0.05, 0.42, 0.46], top: [0.5, 0.05, 0.42, 0.4], dress: [0.5, 0.05, 0.42, 0.62],
  bottom: [0.28, 0.47, 0.44, 0.45], shoes: [0.66, 0.76, 0.3, 0.2], acc: [0.04, 0.56, 0.22, 0.18], other: [0.04, 0.76, 0.22, 0.18],
};
// 照片试穿的默认位置(占照片的比例):[x, y, 宽]
const BODY = { outer: [0.2, 0.17, 0.6], top: [0.25, 0.19, 0.5], dress: [0.25, 0.19, 0.5], bottom: [0.28, 0.45, 0.44], shoes: [0.34, 0.88, 0.32], acc: [0.06, 0.42, 0.2], other: [0.74, 0.42, 0.2] };
const LAYER = { shoes: 0, bottom: 1, dress: 2, top: 3, outer: 4, acc: 5, other: 6 };
// 「用哪个衣橱」:购物计划和搭配各自记住上次选的
function WardrobePick({ wardrobes, wid, onChange }) {
  if (!wardrobes || wardrobes.length < 2) return null;
  return (
    <label className="wpick" title="用哪个衣橱里的衣服和分类">
      <span>衣橱</span>
      <select value={wid} onChange={(e) => onChange(e.target.value)}>
        {wardrobes.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
      </select>
    </label>
  );
}
// 官网名字里的 &amp; 这种转义还原成 &
const unEnt = (t) => String(t).replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');
const lsGet = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? d; } catch { return d; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };

// 把一套衣服整体放大到填满卡片(去掉多余的空白),保持衣服之间的相对位置
function fitRects(list, pad = 0.04) {
  if (!list.length) return list;
  const x0 = Math.min(...list.map((x) => x.r[0])), y0 = Math.min(...list.map((x) => x.r[1]));
  const x1 = Math.max(...list.map((x) => x.r[0] + x.r[2])), y1 = Math.max(...list.map((x) => x.r[1] + x.r[3]));
  const k = Math.min((1 - pad * 2) / (x1 - x0), (1 - pad * 2) / (y1 - y0));
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  return list.map((x) => ({ ...x, r: [0.5 + (x.r[0] - cx) * k, 0.5 + (x.r[1] - cy) * k, x.r[2] * k, x.r[3] * k] }));
}
function boardRects(list) {
  const has = (r) => list.some((x) => x.role === r);
  const acc = { acc: 0, other: 0 };
  return list.map((x) => {
    let r = [...(BOARD[x.role] || BOARD.other)];
    if (x.role === 'top' && !has('outer')) r = [0.28, 0.05, 0.44, 0.4];
    if (x.role === 'dress' && !has('outer')) r = [0.26, 0.05, 0.48, 0.66];
    if (x.role === 'acc' || x.role === 'other') { r[1] += acc[x.role] * 0.2; acc[x.role]++; }
    return { ...x, r };
  });
}
async function drawFit(ctx, bmp, x, y, w, h, multiply) {
  const k = Math.min(w / bmp.width, h / bmp.height);
  const dw = bmp.width * k, dh = bmp.height * k;
  ctx.globalCompositeOperation = multiply ? 'multiply' : 'source-over';
  ctx.drawImage(bmp, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
  ctx.globalCompositeOperation = 'source-over';
}
const download = (canvas, name) => {
  const a = document.createElement('a');
  a.download = name; a.href = canvas.toDataURL('image/png'); a.click();
};

function TryOn({ list, getToken, onClose }) {
  const [mode, setMode] = useState('board');
  const [body, setBody] = useState(() => lsGet('wl_body', null));   // 全身照只存在这台电脑的浏览器里
  const [pos, setPos] = useState(() => lsGet('wl_tryon', {}));       // 每件衣服在照片上的位置
  const [cur, setCur] = useState(null);
  const [busy, setBusy] = useState('');
  const stage = useRef(null);
  const sorted = [...list].sort((a, b) => (LAYER[a.role] ?? 9) - (LAYER[b.role] ?? 9));
  const [order, setOrder] = useState(sorted.map((x) => x.i.id));
  // 搭配拼图:先自动按 外套/上衣/下装/鞋 摆好,用户可以自己拖动、缩放(位置按这一套记住)
  const bKey = 'wl_board:' + list.map((x) => x.i.id).sort().join(',');
  const auto = Object.fromEntries(boardRects(sorted).map((x) => [x.i.id, x.r]));
  const [bpos, setBpos] = useState(() => ({ ...auto, ...lsGet(bKey, {}) }));
  const [bcur, setBcur] = useState(null);
  const [border, setBorder] = useState(sorted.map((x) => x.i.id));
  const board = useRef(null);
  const setB = (id, r) => setBpos((p) => { const n = { ...p, [id]: r }; lsSet(bKey, n); return n; });
  const bdrag = (e, id) => {
    e.preventDefault();
    setBcur(id);
    setBorder((o) => [...o.filter((x) => x !== id), id]);
    const box = board.current.getBoundingClientRect();
    const r0 = bpos[id], sx = e.clientX, sy = e.clientY;
    const move = (ev) => setB(id, [Math.max(-0.2, Math.min(0.95, r0[0] + (ev.clientX - sx) / box.width)), Math.max(-0.2, Math.min(0.95, r0[1] + (ev.clientY - sy) / box.height)), r0[2], r0[3]]);
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
  };
  const bscale = (id, k) => { const r = bpos[id]; const w = Math.max(0.08, Math.min(1, r[2] * k)), h = Math.max(0.06, Math.min(1, r[3] * k)); setB(id, [r[0] + (r[2] - w) / 2, r[1] + (r[3] - h) / 2, w, h]); };
  const bcurX = list.find((x) => x.i.id === bcur);
  const pOf = (x) => pos[x.i.id] || BODY[x.role] || BODY.other;
  const setP = (id, v) => setPos((p) => { const n = { ...p, [id]: v }; lsSet('wl_tryon', n); return n; });

  const onPhoto = async (f) => {
    if (!f) return;
    const bmp = await createImageBitmap(f);
    const k = Math.min(1, 1100 / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    const url = c.toDataURL('image/jpeg', 0.85);
    setBody(url);
    if (!lsSet('wl_body', url)) setBusy('照片太大,这次能用,但刷新后要重新选');
  };
  // 拖动衣服
  const drag = (e, x) => {
    e.preventDefault();
    setCur(x.i.id);
    setOrder((o) => [...o.filter((id) => id !== x.i.id), x.i.id]);
    const box = stage.current.getBoundingClientRect();
    const p0 = pOf(x), sx = e.clientX, sy = e.clientY;
    const move = (ev) => setP(x.i.id, [p0[0] + (ev.clientX - sx) / box.width, p0[1] + (ev.clientY - sy) / box.height, p0[2]]);
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
  };
  const curX = list.find((x) => x.i.id === cur);

  const saveBoard = async () => {
    setBusy('正在生成图片…');
    try {
      const W = 900, H = 1200, c = document.createElement('canvas');
      c.width = W; c.height = H;
      const g = c.getContext('2d');
      g.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--wall').trim() || '#ECEBE7';
      g.fillRect(0, 0, W, H);
      const t = await getToken();
      for (const id of border) {
        const x = list.find((y) => y.i.id === id), r = bpos[id];
        if (!x || !r || !imgOf(x.i)) continue;
        try { await drawFit(g, await loadBitmap(imgOf(x.i), t), r[0] * W, r[1] * H, r[2] * W, r[3] * H, !isCut(x.i)); } catch { /* 这张读不到就跳过 */ }
      }
      download(c, 'wearlist-搭配.png'); setBusy('');
    } catch (e) { setBusy('生成失败:' + (e.message || e)); }
  };
  const saveBody = async () => {
    setBusy('正在生成图片…');
    try {
      const photo = await loadBitmap(body);
      const c = document.createElement('canvas');
      c.width = photo.width; c.height = photo.height;
      const g = c.getContext('2d');
      g.drawImage(photo, 0, 0);
      const t = await getToken();
      for (const id of order) {
        const x = list.find((y) => y.i.id === id);
        if (!x || !imgOf(x.i)) continue;
        try {
          const b = await loadBitmap(imgOf(x.i), t), p = pOf(x);
          const w = p[2] * c.width, h = w * (b.height / b.width);
          await drawFit(g, b, p[0] * c.width, p[1] * c.height, w, h, !isCut(x.i));
        } catch { /* 跳过 */ }
      }
      download(c, 'wearlist-试穿.png'); setBusy('');
    } catch (e) { setBusy('生成失败:' + (e.message || e)); }
  };

  return (
    <div className="sheet-bg center" onClick={onClose}>
      <div className="sheet tryon" role="dialog" aria-modal="true" aria-label="看上身效果" onClick={(e) => e.stopPropagation()}>
        <div className="to-head">
          <h2 className="wel-h">看上身效果</h2>
          <div className="seg mini" role="group" aria-label="显示方式">
            <button aria-pressed={mode === 'board'} onClick={() => setMode('board')}>搭配拼图</button>
            <button aria-pressed={mode === 'body'} onClick={() => setMode('body')}>用我的照片试穿</button>
          </div>
          <button className="iconbtn" onClick={onClose} aria-label="关闭">✕</button>
        </div>

        {mode === 'board' ? (
          <>
            <div className="to-body">
              <div className="board" ref={board} onPointerDown={(e) => { if (e.target === e.currentTarget) setBcur(null); }}>
                {border.map((id) => list.find((x) => x.i.id === id)).filter(Boolean).map((x) => {
                  const r = bpos[x.i.id] || [0.3, 0.3, 0.4, 0.4];
                  return (
                    <span key={x.i.id} className={'board-it' + (isCut(x.i) ? ' cut' : ' photo') + (bcur === x.i.id ? ' on' : '')}
                      style={{ left: `${r[0] * 100}%`, top: `${r[1] * 100}%`, width: `${r[2] * 100}%`, height: `${r[3] * 100}%` }}
                      onPointerDown={(e) => bdrag(e, x.i.id)} onWheel={(e) => bscale(x.i.id, e.deltaY < 0 ? 1.06 : 0.94)}>
                      {imgOf(x.i) ? <img src={imgOf(x.i)} alt={x.i.name} referrerPolicy="no-referrer" draggable={false} /> : <em>{x.i.name}</em>}
                    </span>
                  );
                })}
              </div>
              <div className="to-side">
                <p className="meta">我先按「外套 · 上衣 · 下装 · 鞋」帮你摆好了。想换位置就直接拖,选中一件后可以调大小(或在衣服上滚动鼠标滚轮)。</p>
                {bcurX ? (
                  <div className="to-ctl">
                    <b>{bcurX.i.name}</b>
                    <div className="ctl">
                      <button className="btn sm" onClick={() => bscale(bcur, 1.1)}>放大</button>
                      <button className="btn sm" onClick={() => bscale(bcur, 0.9)}>缩小</button>
                      <button className="btn sm" onClick={() => setBorder((o) => [...o.filter((id) => id !== bcur), bcur])}>放到最上面</button>
                      <button className="btn sm" onClick={() => setBorder((o) => [bcur, ...o.filter((id) => id !== bcur)])}>放到最下面</button>
                    </div>
                  </div>
                ) : <p className="meta">👆 点一件衣服来调整</p>}
                <div className="ctl">
                  <button className="btn p" onClick={saveBoard}>保存成图片</button>
                  <button className="link" onClick={() => { setBpos(auto); lsSet(bKey, {}); setBorder(sorted.map((x) => x.i.id)); }}>回到自动排列</button>
                </div>
                {busy && <p className="meta">{busy}</p>}
              </div>
            </div>
          </>
        ) : !body ? (
          <div className="to-empty">
            <p>上传一张<b>站着的全身照</b>(正面、背景简单最好),然后把衣服拖到身上对齐。</p>
            <p className="meta">🔒 照片只存在这台电脑的浏览器里,不会上传到网上。</p>
            <label className="btn p">选择照片<input type="file" accept="image/*" hidden onChange={(e) => onPhoto(e.target.files[0])} /></label>
          </div>
        ) : (
          <div className="to-body">
            <div className="stage" ref={stage} onPointerDown={(e) => { if (e.target === e.currentTarget || e.target.tagName === 'IMG' && e.target.classList.contains('stage-photo')) setCur(null); }}>
              <img className="stage-photo" src={body} alt="我的全身照" draggable={false} />
              {order.map((id) => list.find((x) => x.i.id === id)).filter((x) => x && imgOf(x.i)).map((x) => {
                const p = pOf(x);
                return (
                  <img key={x.i.id} src={imgOf(x.i)} alt={x.i.name} referrerPolicy="no-referrer" draggable={false}
                    className={'layer' + (isCut(x.i) ? '' : ' photo') + (cur === x.i.id ? ' on' : '')}
                    style={{ left: `${p[0] * 100}%`, top: `${p[1] * 100}%`, width: `${p[2] * 100}%` }}
                    onPointerDown={(e) => drag(e, x)}
                    onWheel={(e) => { const q = pOf(x); setP(x.i.id, [q[0], q[1], Math.max(0.05, Math.min(1.2, q[2] * (e.deltaY < 0 ? 1.06 : 0.94)))]); }} />
                );
              })}
            </div>
            <div className="to-side">
              <p className="meta">拖动衣服对齐身体;选中一件后用滑块调大小(或在衣服上滚动鼠标滚轮)。</p>
              {curX ? (
                <div className="to-ctl">
                  <b>{curX.i.name}</b>
                  <label className="meta">大小
                    <input type="range" min="0.05" max="1.2" step="0.01" value={pOf(curX)[2]} onChange={(e) => { const q = pOf(curX); setP(curX.i.id, [q[0], q[1], Number(e.target.value)]); }} />
                  </label>
                  <div className="ctl">
                    <button className="btn sm" onClick={() => setOrder((o) => [...o.filter((id) => id !== cur), cur])}>放到最上面</button>
                    <button className="btn sm" onClick={() => setOrder((o) => [cur, ...o.filter((id) => id !== cur)])}>放到最下面</button>
                    <button className="link" onClick={() => { const n = { ...pos }; delete n[cur]; setPos(n); lsSet('wl_tryon', n); }}>回到默认位置</button>
                  </div>
                </div>
              ) : <p className="meta">👆 先点一件衣服</p>}
              <div className="ctl">
                <button className="btn p" onClick={saveBody}>保存成图片</button>
                <label className="btn">换一张照片<input type="file" accept="image/*" hidden onChange={(e) => onPhoto(e.target.files[0])} /></label>
                <button className="link danger" onClick={() => { setBody(null); try { localStorage.removeItem('wl_body'); } catch {} }}>删除照片</button>
              </div>
              {busy && <p className="meta">{busy}</p>}
              <p className="note">只有「只有衣服」的抠图效果才像穿在身上;没抠成功的会是一整张图。效果像贴纸,不会贴合身体的姿势。</p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function Outfits({ items, L, st, setSt, saved, savedErr, onSave, onDelete, onOpen, rule, onProfile, profile, getToken, wardrobes, wid, onWardrobe, beauty = {}, setBeauty }) {
  const [name, setName] = useState('');
  const so = seasonItems(L);
  const byId = (id) => items.find((i) => i.id === id);
  const set = (v) => setSt({ ...st, ...v });
  const A = (i, k) => (i.attrs || {})[k];
  const fits = (i, f) => (f.t === 'all' || i.status === f.t) && (f.s === 'all' || inSeason(i, f.s, L))
    && (!f.color || f.color === 'all' || A(i, 'color') === f.color)
    && (!f.warmth || f.warmth === 'all' || A(i, 'warmth') === f.warmth)
    && (!f.style || f.style === 'all' || A(i, 'style') === f.style)
    && (L.extras || []).every((e) => !(f.x || {})[e.id] || (i.x || {})[e.id] === f.x[e.id]);
  // 资料卡里出现过的值(没出现过的不显示,免得一排空标签)
  const present = (k) => ATTR_FIELDS.find((x) => x[0] === k)[2].filter((v) => items.some((i) => A(i, k) === v));
  const [smart, setSmart] = useState({ weather: 'cool', style: STYLES.includes(rule.style) ? rule.style : 'any' });
  const [why, setWhy] = useState(null);
  const [look, setLook] = useState(null); // 打开“看上身效果”的那几件衣服 id
  const [tabCat, setTabCat] = useState(null); // 衣柜抽屉:现在看哪一类
  const [hair, setHair] = useState(''); // 这一套配什么发型、妆容(和搭配一起保存)
  const [makeup, setMakeup] = useState('');
  const gender = (profile || {}).gender;
  const STYLE_OCC = { 通勤: 'work', 正式: 'formal', 运动: 'sport', 度假: 'trip', 休闲: 'friends', 街头: 'friends' };
  const suggestBeauty = () => { const b = beautyPick({ looks: rule.looks, occasion: STYLE_OCC[smart.style] || null, gender }); setHair(b.hair); setMakeup(b.makeup); };
  const [chat, setChat] = useState(0); // 0 没开过 / 1 开着 / 2 收起(对话还在)
  // 搭配板:先自动按 外套/上衣/下装/鞋 摆好,拖过的衣服记住位置(按衣服记,换搭配也还在原处)
  const [manual, setManual] = useState(() => lsGet('wl_du_pos', {}));
  const [zmap, setZmap] = useState(() => lsGet('wl_du_z', {})); // 每件衣服在第几层(像笔记软件那样上移一层、置顶)
  const [selId, setSelId] = useState(null); // 搭配板上选中的那件
  const boardEl = useRef(null);
  const wheelRef = useRef(null);
  const toolEl = useRef(null);
  const [, setToolTick] = useState(0); // 工具条量好宽度后再摆一次
  // 滚轮缩放要用原生监听(React 的 wheel 不能阻止页面滚动)
  useEffect(() => {
    const el = boardEl.current;
    if (!el) return;
    const h = (e) => { const t = e.target.closest('[data-bid]'); if (t && wheelRef.current) { e.preventDefault(); wheelRef.current(t.dataset.bid, e.deltaY < 0 ? 1.08 : 0.92); } };
    el.addEventListener('wheel', h, { passive: false });
    return () => el.removeEventListener('wheel', h);
  });
  const roleMap = Object.fromEntries(L.categories.map((c) => [c.name, roleOf(c)]));
  const lookList = (look || []).map(byId).filter(Boolean).map((i) => ({ i, role: roleMap[i.category] || 'other' }));
  // o:天气、场合风格,以及(衣橱管家问出来的)shape = 'dress' | 'tb'、prefer = 想穿的品类、mood
  const smartPick = (o = smart, silent) => {
    const roles = Object.fromEntries(L.categories.map((c) => [c.name, roleOf(c)]));
    const sel = {}, reasons = [], colors = [];
    const lockedIds = L.categories.filter((c) => st.locks[c.name] && st.sel[c.name]).map((c) => { sel[c.name] = st.sel[c.name]; return byId(st.sel[c.name]); }).filter(Boolean);
    lockedIds.forEach((i) => { if (A(i, 'color')) colors.push(A(i, 'color')); });
    const cats = (r) => L.categories.filter((c) => roles[c.name] === r && !st.locks[c.name]);
    const has = (r) => cats(r).some((c) => pool(c).length) || L.categories.some((c) => roles[c.name] === r && st.locks[c.name] && st.sel[c.name]);
    const pickFrom = (c) => {
      const p = pool(c);
      if (!p.length) return null;
      const nearFace = ['top', 'outer', 'dress'].includes(roles[c.name]);
      const ranked = p.map((i) => [i, ...scoreItem(i, { ...o, colors, rule, nearFace })]).sort((a, b) => b[1] - a[1]);
      const top = ranked.filter((x) => x[1] >= ranked[0][1] - 1.5).slice(0, 3);
      const [i, , w] = top[Math.floor(Math.random() * top.length)];
      sel[c.name] = i.id;
      if (A(i, 'color')) colors.push(A(i, 'color'));
      reasons.push(`${c.name}:${i.name}${w.length ? ` —— ${w.join(',')}` : ''}`);
      return i;
    };
    // 连衣裙,还是上衣 + 下装
    const lockedDress = lockedIds.some((i) => roles[i.category] === 'dress');
    const lockedTB = lockedIds.some((i) => roles[i.category] === 'top' || roles[i.category] === 'bottom');
    const dressOk = has('dress') && o.weather !== 'cold' && !rule.noDress;
    const useDress = o.shape === 'dress' && has('dress') ? true : o.shape === 'tb' && has('top') ? false
      : lockedDress || (!lockedTB && dressOk && (!(has('top') && has('bottom')) || Math.random() < 0.35));
    const order = useDress ? ['dress'] : ['top', 'bottom'];
    // 外套:冷天一定穿,凉天大概率穿,暖和热就不穿
    if (o.weather === 'cold' || (o.weather === 'cool' && Math.random() < 0.7)) order.push('outer');
    order.push('shoes', 'acc', 'other');
    for (const r of order) {
      let cs = cats(r).filter((c) => pool(c).length);
      if (!cs.length) continue;
      if (o.prefer && cs.some((c) => c.name === o.prefer)) cs = cs.filter((c) => c.name === o.prefer); // 用户说了想穿哪一类
      if (r === 'acc' || r === 'other') cs.forEach((c) => { if (Math.random() < 0.5) pickFrom(c); });
      else pickFrom(cs[Math.floor(Math.random() * cs.length)]);
    }
    // 没被选到的品类清空(锁住的保留)
    L.categories.forEach((c) => { if (!(c.name in sel)) sel[c.name] = null; });
    const tips = [colorSummary(colors, rule)];
    if (o.weather === 'cold' && !order.includes('outer')) tips.push('天冷,记得加件外套');
    if (!Object.values(sel).some(Boolean)) tips.push('没有可选的衣服,试试放宽上面的筛选');
    set({ sel });
    if (!silent) setWhy({ reasons, tips });
    return { sel, reasons, tips, colors, ids: Object.values(sel).filter(Boolean) };
  };
  const pool = (c) => items.filter((i) => i.category === c.name && fits(i, st));
  // 换筛选条件时,不符合的衣服从搭配里拿掉(锁住的保留)
  const setFilter = (v) => {
    const f = { ...st, ...v }, sel = {};
    Object.entries(st.sel).forEach(([c, id]) => { const i = byId(id); if (i && (st.locks[c] || fits(i, f))) sel[c] = id; });
    setSt({ ...f, sel });
  };
  const picked = L.categories.map((c) => byId(st.sel[c.name])).filter(Boolean);
  const want = picked.filter((i) => i.status === 'want');

  // 箭头:在这一行的衣服里循环,最前面有一个“不选”
  const cycle = (c, d) => {
    const p = pool(c);
    if (!p.length) return;
    let n = p.findIndex((i) => i.id === st.sel[c.name]) + d;
    if (n < -1) n = p.length - 1;
    if (n >= p.length) n = -1;
    set({ sel: { ...st.sel, [c.name]: n === -1 ? null : p[n].id } });
  };
  const shuffle = () => {
    const sel = { ...st.sel };
    L.categories.forEach((c) => {
      if (st.locks[c.name]) return;
      const p = pool(c);
      sel[c.name] = p.length ? p[Math.floor(Math.random() * p.length)].id : null;
    });
    set({ sel });
  };
  const save = async () => {
    const id = crypto.randomUUID();
    await onSave({ id, name: name.trim().slice(0, 40) || null, item_ids: picked.map((i) => i.id) });
    if ((hair || makeup) && setBeauty) setBeauty(id, { hair: hair.trim(), makeup: makeup.trim() });
    setName('');
  };
  const load = (o) => {
    const sel = {};
    o.item_ids.map(byId).filter(Boolean).forEach((i) => { if (i.category) sel[i.category] = i.id; });
    setSt({ ...st, s: 'all', t: 'all', color: 'all', warmth: 'all', style: 'all', sel, locks: {} });
    const b = beauty[o.id] || {};
    setHair(b.hair || ''); setMakeup(b.makeup || ''); setName(o.name || '');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const wPick = <WardrobePick wardrobes={wardrobes} wid={wid} onChange={onWardrobe} />;
  if (L.categories.length === 0) return <div className="card empty">{wPick}<p>这个衣橱还没有{L.categoryTitle},先在衣橱页点「修改衣橱分类」加几个,才能搭配。</p></div>;
  const cur = L.categories.find((c) => c.name === tabCat) || L.categories[0];
  const curPool = pool(cur);
  const curLocked = !!st.locks[cur.name];
  const wear = (c, id) => set({ sel: { ...st.sel, [c]: st.sel[c] === id ? null : id } });
  // 搭配板上用「只有衣服」的图:AI 抠好的图,或者官网本来就是平铺的图;都没有就先用原图,并标出来
  const boardImg = (i) => i.cutout || imgOf(i);
  const cleanOf = (i) => !!i.cutout || i.cutout_status === 'flat';
  const zOf = (x) => (zmap[x.i.id] != null ? zmap[x.i.id] : LAYER[x.role] ?? 9);
  const onBoard = boardRects(picked.map((i) => ({ i, role: roleMap[i.category] || 'other' })).sort((a, b) => (LAYER[a.role] ?? 9) - (LAYER[b.role] ?? 9)))
    .map((x) => ({ ...x, r: manual[x.i.id] || x.r }))
    .sort((a, b) => zOf(a) - zOf(b));
  const setM = (id, r) => setManual((m) => { const n = { ...m, [id]: r }; lsSet('wl_du_pos', n); return n; });
  const setZ = (patchZ) => setZmap((m) => { const n = { ...m, ...patchZ }; lsSet('wl_du_z', n); return n; });
  // 层级:上移一层 / 下移一层 / 置顶 / 置底
  const layer = (id, how) => {
    const list = onBoard.map((x) => ({ id: x.i.id, z: zOf(x) }));
    const k = list.findIndex((x) => x.id === id);
    if (k < 0) return;
    const zs = list.map((x) => x.z);
    if (how === 'top') return setZ({ [id]: Math.max(...zs) + 1 });
    if (how === 'bottom') return setZ({ [id]: Math.min(...zs) - 1 });
    const j = how === 'up' ? k + 1 : k - 1;
    if (j < 0 || j >= list.length) return;
    // 和上(下)面那件换位置;层号一样时拉开一点
    const a = list[k], b = list[j];
    const nz = { [a.id]: b.z, [b.id]: a.z };
    if (a.z === b.z) nz[a.id] = b.z + (how === 'up' ? 0.5 : -0.5);
    setZ(nz);
  };
  const scaleIt = (id, k) => {
    const x = onBoard.find((y) => y.i.id === id);
    if (!x) return;
    const r = x.r, w = Math.max(0.08, Math.min(1, r[2] * k)), h = Math.max(0.06, Math.min(1, r[3] * k));
    setM(id, [r[0] + (r[2] - w) / 2, r[1] + (r[3] - h) / 2, w, h]);
  };
  wheelRef.current = scaleIt;
  const dragIt = (e, x) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    setSelId(x.i.id);
    const box = boardEl.current.getBoundingClientRect();
    const r0 = x.r, sx = e.clientX, sy = e.clientY;
    const move = (ev) => setM(x.i.id, [Math.max(-0.2, Math.min(0.95, r0[0] + (ev.clientX - sx) / box.width)), Math.max(-0.2, Math.min(0.95, r0[1] + (ev.clientY - sy) / box.height)), r0[2], r0[3]]);
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
  };
  const tidy = () => {
    const n = { ...manual }, z = { ...zmap };
    picked.forEach((i) => { delete n[i.id]; delete z[i.id]; });
    setManual(n); lsSet('wl_du_pos', n); setZmap(z); lsSet('wl_du_z', z);
  };
  const selX = onBoard.find((x) => x.i.id === selId);
  const dirty = onBoard.filter((x) => !cleanOf(x.i));
  const moved = picked.some((i) => manual[i.id] || zmap[i.id] != null);
  const sel1 = (k, v) => setFilter({ [k]: v });
  return (
    <div className="of-layout du-page">
    <div className="of-main">
      <div className="du-bar" data-tour="filters">
        {wPick}
        <div className="seg mini" role="group" aria-label="用哪些衣服">
          {[['all', '全部衣服'], ['own', '只用已拥有'], ['want', '只看想买']].map(([v, t]) => (
            <button key={v} aria-pressed={st.t === v} onClick={() => setFilter({ t: v })}>{t}</button>
          ))}
        </div>
        {so.length > 0 && (
          <select className={'du-f' + (st.s !== 'all' ? ' on' : '')} value={st.s} onChange={(e) => sel1('s', e.target.value)} aria-label={L.seasonTitle}>
            <option value="all">{L.seasonTitle}:全部</option>
            {so.map((x) => <option key={x.name} value={x.name}>{withIcon(x)}</option>)}
          </select>
        )}
        {(L.extras || []).filter((e) => e.options.length).map((e) => (
          <select key={e.id} className={'du-f' + ((st.x || {})[e.id] ? ' on' : '')} value={(st.x || {})[e.id] || 'all'} aria-label={e.title}
            onChange={(ev) => setFilter({ x: { ...(st.x || {}), [e.id]: ev.target.value === 'all' ? null : ev.target.value } })}>
            <option value="all">{e.title}:全部</option>
            {e.options.map((o) => <option key={o.name} value={o.name}>{withIcon(o)}</option>)}
          </select>
        ))}
        {[['color', '颜色'], ['warmth', '厚薄'], ['style', '风格']].map(([k, label]) => present(k).length > 0 && (
          <select key={k} className={'du-f' + (st[k] && st[k] !== 'all' ? ' on' : '')} value={st[k] || 'all'} onChange={(e) => sel1(k, e.target.value)} aria-label={label}>
            <option value="all">{label}:全部</option>
            {present(k).map((v) => <option key={v} value={v}>{v}</option>)}
          </select>
        ))}
      </div>

      <div className="du">
        <div className="du-left">
        <div className="du-stage" data-tour="look" ref={boardEl} onPointerDown={() => setSelId(null)}>
          {onBoard.map((x, k) => (
            <div key={x.i.id} data-bid={x.i.id} className={'du-it' + (selId === x.i.id ? ' sel' : '') + (cleanOf(x.i) ? '' : ' raw')}
              style={{ left: `${x.r[0] * 100}%`, top: `${x.r[1] * 100}%`, width: `${x.r[2] * 100}%`, height: `${x.r[3] * 100}%`, zIndex: k + 1 }}
              onPointerDown={(e) => dragIt(e, x)} title={`${x.i.name} · 拖动换位置,滚轮调大小`}>
              {boardImg(x.i) ? <img src={boardImg(x.i)} alt={x.i.name} referrerPolicy="no-referrer" draggable={false} /> : <em>{x.i.name}</em>}
              {!cleanOf(x.i) && <span className="du-warn" title="这件还没有抠成只有衣服的图">⚠</span>}
              <button className="du-x" onPointerDown={(e) => e.stopPropagation()} onClick={() => { wear(x.i.category, x.i.id); if (selId === x.i.id) setSelId(null); }} aria-label={`拿下 ${x.i.name}`}>×</button>
            </div>
          ))}
          {selX && (
            <div className="du-tool" ref={(el) => { if (el && !toolEl.current) { toolEl.current = el; setToolTick((t) => t + 1); } }} style={(() => {
              // 工具条跟着衣服走:放在这件衣服上面,太靠上就放到下面;左右不超出搭配板
              const box = boardEl.current, W = box ? box.clientWidth : 360, H = box ? box.clientHeight : 480;
              const tw = toolEl.current ? toolEl.current.offsetWidth : 300, th = 36;
              const cx = (selX.r[0] + selX.r[2] / 2) * W;
              const left = Math.min(Math.max(cx, tw / 2 + 6), W - tw / 2 - 6);
              let top = selX.r[1] * H - th - 10;
              if (top < 6) top = Math.min((selX.r[1] + selX.r[3]) * H + 10, H - th - 6);
              return { left, top, zIndex: 999 };
            })()}
              onPointerDown={(e) => e.stopPropagation()}>
              <button onClick={() => layer(selId, 'up')} title="上移一层">↑ 上移</button>
              <button onClick={() => layer(selId, 'down')} title="下移一层">↓ 下移</button>
              <button onClick={() => layer(selId, 'top')} title="放到最上面">置顶</button>
              <button onClick={() => layer(selId, 'bottom')} title="放到最下面">置底</button>
              <i />
              <button onClick={() => scaleIt(selId, 1.12)} title="放大">＋</button>
              <button onClick={() => scaleIt(selId, 0.9)} title="缩小">－</button>
              <i />
              <button onClick={() => { wear(selX.i.category, selId); setSelId(null); }} title="拿下来">拿下</button>
            </div>
          )}
          {picked.length === 0 && <p className="du-empty">从右边的衣柜里点一件,<br />就放到这里;可以拖来拖去</p>}
        </div>

          <p className="du-tip">💡 点一件衣服可以调层级(上移一层、置顶…)。抠图不完美的衣服,可以拿别的衣服盖住瑕疵。</p>
          {dirty.length > 0 && (
            <p className="du-note">⚠ {dirty.map((x) => x.i.name).join('、')} 还没有抠成「只有衣服」的图{dirty.some((x) => x.i.cutout_status == null) ? ',AI 正在后台处理' : ''}。
              <button className="link" onClick={() => onOpen(dirty[0].i.id)}>去详情里抠图</button></p>
          )}
          <div className="du-sum">
            {moved && <button className="link du-tidy" onClick={tidy}>回到自动排列</button>}
            {picked.length === 0 ? '还没选衣服' : <>这套 {picked.length} 件 · 一共 <b>{sumPrice(picked) || '—'}</b>{picked.some((i) => !i.price) ? '(有的没有价格)' : ''}</>}
          </div>
            <div className="du-beauty" data-tour="beauty">
            <div className="dub-h"><b>这一套的发型和妆容</b><button className="link" onClick={suggestBeauty}>✨ 帮我推荐</button></div>
            <label className="dub-row"><span>💇 发型</span>
              <input list="dl-hair" value={hair} maxLength={40} placeholder="点一下选,或者直接打字" onChange={(e) => setHair(e.target.value)} />
            </label>
            <label className="dub-row"><span>{gender === 'male' ? '🧴 打理' : '💄 妆容'}</span>
              <input list="dl-makeup" value={makeup} maxLength={40} placeholder="点一下选,或者直接打字" onChange={(e) => setMakeup(e.target.value)} />
            </label>
            <datalist id="dl-hair">{hairList(gender).map((x) => <option key={x} value={x} />)}</datalist>
            <datalist id="dl-makeup">{makeupList(gender).map((x) => <option key={x} value={x} />)}</datalist>
          </div>
        </div>

        <div className="du-closet" data-tour="slots">
          <div className="du-tabs" role="tablist">
            {L.categories.map((c) => {
              const on = c.name === cur.name;
              const worn = !!st.sel[c.name];
              return (
                <button key={c.name} role="tab" aria-selected={on} className={'du-tab' + (worn ? ' worn' : '')} onClick={() => setTabCat(c.name)}>
                  {c.icon && <span className="ico">{c.icon}</span>}{c.name}<span className="n">{pool(c).length}</span>
                  {st.locks[c.name] && <span className="du-lk">🔒</span>}
                </button>
              );
            })}
          </div>
          <div className="du-sub">
            <span className="meta">{curPool.length ? `${curPool.length} 件 · 点一下放上去,再点一下拿下来` : `这里没有符合的${cur.name}`}</span>
            <button className={'du-lock' + (curLocked ? ' on' : '')} aria-pressed={curLocked} onClick={() => set({ locks: { ...st.locks, [cur.name]: !curLocked } })}
              title="锁住后,随机搭配和管家都不会换掉这一类">{curLocked ? '🔒 已锁住' : '🔓 锁住这类'}</button>
          </div>
          <div className="du-grid">
            {curPool.map((i) => {
              const on = st.sel[cur.name] === i.id;
              return (
                <button key={i.id} className={'du-cell' + (on ? ' on' : '') + (isCut(i) ? ' cut' : ' photo')} onClick={() => wear(cur.name, i.id)} title={i.name}>
                  {imgOf(i) ? <img src={imgOf(i)} alt="" referrerPolicy="no-referrer" loading="lazy" /> : <span className="du-ph">{cur.icon || '👕'}</span>}
                  {i.status === 'want' && <span className="du-want">想买</span>}
                  {on && <span className="du-on">✓</span>}
                  <span className="du-nm">{i.name}</span>
                  {i.price && (() => { const d = i.orig_price ? Math.round(((i.price - i.orig_price) / i.orig_price) * 100) : 0; return (
                    <span className="du-pr">{money(i.price, i.currency)}{d < 0 && <em>↓{-d}%</em>}</span>
                  ); })()}
                </button>
              );
            })}
          </div>
          <div className="du-act" data-tour="smart-adv">
            <div className="du-smart">
              <div className="seg mini" role="group" aria-label="天气">
                {WEATHER.map(([v, t, d]) => <button key={v} aria-pressed={smart.weather === v} title={d} onClick={() => setSmart({ ...smart, weather: v })}>{t}</button>)}
              </div>
              <select value={smart.style} onChange={(e) => setSmart({ ...smart, style: e.target.value })} aria-label="场合">
                <option value="any">场合不限</option>
                {STYLES.map((v) => <option key={v} value={v}>{v}</option>)}
              </select>
              <button className="btn sm p" onClick={() => smartPick()}>✨ 帮我搭一套</button>
            </div>
            <div className="du-btns">
              <button className="btn sm" onClick={shuffle}>🎲 随机</button>
              <button className="btn sm" onClick={() => { set({ sel: {}, locks: {} }); setHair(''); setMakeup(''); }}>清空</button>
            </div>
            <div className="ed-row">
              <input className="name" value={name} maxLength={40} placeholder="给这套起个名字(可选)" onChange={(e) => setName(e.target.value)} />
              <button className="btn p" onClick={save} disabled={!picked.length || !!savedErr}>保存这套</button>
            </div>
            {savedErr && <p className="err">还不能保存搭配:请先在 Supabase 运行 005-outfits.sql。</p>}
            {why && (
              <div className="smart-why">
                {why.reasons.length > 0 && <ul>{why.reasons.map((r) => <li key={r}>{r}</li>)}</ul>}
                {why.tips.map((t) => <p key={t} className="meta">{t}</p>)}
              </div>
            )}
          </div>
        </div>
      </div>

      {look && <TryOn list={lookList} getToken={getToken} onClose={() => setLook(null)} />}

      {/* 衣橱管家:右下角的小圆按钮,点开是一个聊天小窗 */}
      {chat > 0 && (
        <div className={'chat-pop' + (chat === 1 ? '' : ' hide')} role="dialog" aria-label="衣橱管家">
          <button className="chat-pop-x" onClick={() => setChat(2)} aria-label="收起">—</button>
          <Stylist L={L} rule={rule} profile={profile} roles={roleMap} poolOf={pool} run={smartPick} byId={byId} onOpen={onOpen}
            onSave={async (ids, nm, b) => { const id = crypto.randomUUID(); await onSave({ id, name: nm || null, item_ids: ids }); if (b && setBeauty) setBeauty(id, b); if (b) { setHair(b.hair || ''); setMakeup(b.makeup || ''); } }} onLook={() => {}} />
        </div>
      )}
      <button className={'chat-fab' + (chat === 1 ? ' open' : '')} data-tour="chat" onClick={() => setChat(chat === 1 ? 2 : 1)} aria-label="衣橱管家">
        <span className="chat-fab-av">W</span><span className="chat-fab-t">{chat === 1 ? '收起' : '衣橱管家'}</span>
      </button>
    </div>

      {/* 右边:我的搭配(像杂志里的搭配卡) */}
      <aside className="of-side" data-tour="saved">
        <div className="of-side-h">
          <span className="of-side-k">LOOKBOOK</span>
          <h2>我的搭配</h2>
          <span className="meta">{saved.length ? `${saved.length} 套` : '还没有保存的搭配'}</span>
        </div>
        {saved.length === 0 && <p className="of-side-empty">搭好喜欢的一套,点「保存搭配」,它就会出现在这里 ✨</p>}
        {saved.map((o, n) => {
          const its = o.item_ids.map(byId).filter(Boolean);
          const placed = fitRects(boardRects(its.map((i) => ({ i, role: roleMap[i.category] || 'other' })).sort((a, b) => (LAYER[a.role] ?? 9) - (LAYER[b.role] ?? 9))));
          return (
            <article key={o.id} className="look">
              <button className="look-board" onClick={() => load(o)} title="放回搭配板改改" disabled={!its.length}>
                {placed.map((x) => (
                  <span key={x.i.id} className={'board-it' + (isCut(x.i) ? ' cut' : ' photo') + (x.i.status === 'want' ? ' ghost' : '')}
                    style={{ left: `${x.r[0] * 100}%`, top: `${x.r[1] * 100}%`, width: `${x.r[2] * 100}%`, height: `${x.r[3] * 100}%` }}>
                    {(x.i.cutout || imgOf(x.i)) ? <img src={x.i.cutout || imgOf(x.i)} alt="" referrerPolicy="no-referrer" /> : <em>{x.i.name}</em>}
                  </span>
                ))}
                {its.length === 0 && <em className="look-none">这套里的衣服都被删掉了</em>}
                <span className="look-no">{String(saved.length - n).padStart(2, '0')}</span>
              </button>
              <div className="look-body">
                <b className="look-name">{o.name || '未命名搭配'}</b>
                <span className="look-meta">{its.length} 件 · 一共 <b>{sumPrice(its) || '—'}</b></span>
                {beauty[o.id] && (beauty[o.id].hair || beauty[o.id].makeup) && (
                  <span className="look-beauty" title={[beauty[o.id].hair, beauty[o.id].makeup].filter(Boolean).join(' · ')}>
                    {beauty[o.id].hair && <>💇 {beauty[o.id].hair}</>}{beauty[o.id].hair && beauty[o.id].makeup && ' · '}{beauty[o.id].makeup && <>{gender === 'male' ? '🧴' : '💄'} {beauty[o.id].makeup}</>}
                  </span>
                )}
                <div className="look-act">
                  <button className="btn sm p" onClick={() => load(o)}>修改</button>
                  <button className="btn sm danger-o" onClick={() => { if (confirm('删除这套搭配?(衣服本身不会被删)')) { onDelete(o.id); if (beauty[o.id] && setBeauty) setBeauty(o.id, null); } }}>删除</button>
                </div>
              </div>
            </article>
          );
        })}
      </aside>
    </div>
  );
}

// 拍照添加:每张照片识别出一件衣服,确认名字、分类后保存
function ScanSheet({ list, setList, L, busy, onSave, onClose }) {
  const so = seasonItems(L);
  const set = (k, v) => setList(list.map((x) => (x.key === k ? { ...x, ...v } : x)));
  const ready = list.filter((x) => x.state !== 'working');
  return (
    <div className="sheet-bg" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label="拍照添加" onClick={(e) => e.stopPropagation()}>
        <h2>拍照添加</h2>
        <p className="note" style={{ marginTop: 0 }}>AI 会把衣服从照片里抠出来,认出{L.categoryTitle}和颜色。确认一下再保存。</p>
        {list.map((x) => (
          <div key={x.key} className="card scan">
            <div className="scan-img">
              {x.state === 'working' ? <span className="meta">识别中…</span> : <img src={x.cutUrl || x.photoUrl} alt="" />}
            </div>
            <div className="grow">
              {x.state === 'working' ? <p className="meta">{x.note || '正在识别…'}</p> : (
                <>
                  <input className="name" style={{ width: '100%' }} value={x.name} maxLength={60} onChange={(e) => set(x.key, { name: e.target.value })} aria-label="名字" />
                  {x.state === 'nocut' && <p className="meta small">没能把衣服抠出来,会先用原照片。</p>}
                  <div className="prow" style={{ marginTop: 6 }}>
                    {[['own', '已拥有'], ['want', '想买']].map(([v, t]) => (
                      <button key={v} className="chip sm" aria-pressed={x.status === v} onClick={() => set(x.key, { status: v })}>{t}</button>
                    ))}
                  </div>
                  {L.categories.length > 0 && (
                    <div className="prow"><span className="plabel">{L.categoryTitle}</span>
                      {L.categories.map((c) => (
                        <button key={c.name} className="chip sm" aria-pressed={x.category === c.name} onClick={() => set(x.key, { category: x.category === c.name ? null : c.name })}>{withIcon(c)}</button>
                      ))}
                    </div>
                  )}
                  {so.length > 0 && (
                    <div className="prow"><span className="plabel">{L.seasonTitle}</span>
                      {so.map((s) => (
                        <button key={s.name} className="chip sm" aria-pressed={x.season === s.name} onClick={() => set(x.key, { season: x.season === s.name ? null : s.name })}>{withIcon(s)}</button>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>
            <button className="iconbtn" aria-label="不要这张" onClick={() => setList(list.filter((y) => y.key !== x.key))}>×</button>
          </div>
        ))}
        <div className="ctl">
          <button className="btn p" disabled={busy || !ready.length || ready.length < list.length} onClick={onSave}>
            {busy ? '保存中…' : ready.length < list.length ? `识别中(${ready.length}/${list.length})` : `保存 ${ready.length} 件`}
          </button>
          <button className="btn" onClick={onClose}>取消</button>
        </div>
      </div>
    </div>
  );
}

// “分类设置”页面
const PRESET_ICON = {}; // 预设不自动加图标,保持简洁(用户可以自己加)

// 自己加的大类:按改名 / 删除的计划,更新一件衣服的 x = { 大类id: 选项名 }
function fixX(x, extraOps) {
  if (!extraOps) return x || {};
  const out = {};
  for (const [id, v] of Object.entries(x || {})) {
    const op = (extraOps || []).find((o) => o.id === id);
    if (!op) continue;                 // 整个大类被删掉了
    if (op.removed.includes(v)) continue;
    const r = op.renames.find(([a]) => a === v);
    out[id] = r ? r[1] : v;
  }
  return out;
}

function Settings({ L, main, items, onSave }) {
  // from = 这一行原来对应的标签(改名时 1 个,合并时多个),用来同步更新已有的衣服
  const mk = (x) => ({ id: uid(), from: [x.name], name: x.name, icon: x.icon || '' });
  const [sTitle, setSTitle] = useState(L.seasonTitle);
  const [cTitle, setCTitle] = useState(L.categoryTitle);
  const [prim, setPrim] = useState(L.primary || 'category'); // 主分类:衣柜按它分层
  const PrimBtn = ({ id }) => (prim === id
    ? <span className="sl-prim">★ 主分类</span>
    : <button className="sl-setprim" onClick={() => setPrim(id)}>☆ 设为主分类</button>);
  const [seasons, setSeasons] = useState(L.seasons.map(mk));
  const [cats, setCats] = useState(L.categories.map((c) => ({ ...mk(c), display: c.display || guessDisplay(c.name), kw: (c.keywords || []).join(', ') })));
  const [extras, setExtras] = useState((L.extras || []).map((e) => ({ id: e.id, title: e.title, rows: e.options.map(mk) })));
  const setExtra = (id, v) => setExtras((a) => a.map((e) => (e.id === id ? { ...e, ...v } : e)));
  const [allOn, setAllOn] = useState(!!L.allSeason);
  const [all, setAll] = useState(L.allSeason ? mk(L.allSeason) : { id: uid(), from: [], name: '通用', icon: '' });
  const [err, setErr] = useState('');
  const [saving, setSaving] = useState(false);
  const st = sTitle.trim() || '季节', ct = cTitle.trim() || '品类';

  // 快速设置:map 表示旧标签合并到哪个新标签,比如 春、夏 → 春夏
  const preset = (names, map = {}) => setSeasons(names.map((n) => {
    const old = seasons.filter((r) => (map[r.name] || r.name) === n);
    const same = old.find((r) => r.name === n);
    return { id: uid(), name: n, icon: same ? same.icon : PRESET_ICON[n] || '', from: old.flatMap((r) => r.from) };
  }));

  const save = async () => {
    const sNames = seasons.map((r) => r.name.trim()), cNames = cats.map((r) => r.name.trim());
    const aName = allOn ? all.name.trim() : null;
    if ([...sNames, ...cNames].some((n) => !n) || (allOn && !aName)) return setErr('标签名不能为空');
    if (new Set(sNames).size !== sNames.length || (aName && sNames.includes(aName))) return setErr(`“${st}”里的名字不能重复`);
    if (new Set(cNames).size !== cNames.length) return setErr(`“${ct}”里的名字不能重复`);
    for (const e of extras) {
      const n = e.rows.map((r) => r.name.trim());
      if (n.some((x) => !x)) return setErr('标签名不能为空');
      if (new Set(n).size !== n.length) return setErr(`“${e.title.trim() || '新大类'}”里的名字不能重复`);
    }
    setErr('');
    // 算出哪些标签被改名、哪些被删除,好同步更新已有的衣服
    const plan = (rows, oldList) => {
      const list = rows.map((r) => ({ from: r.from, name: r.name.trim() }));
      const renames = list.flatMap((r) => r.from.filter((o) => o !== r.name).map((o) => [o, r.name]));
      const kept = new Set(list.flatMap((r) => r.from));
      const names = new Set(list.map((r) => r.name));
      const removed = oldList.filter((o) => !kept.has(o) && !names.has(o));
      return { renames, removed };
    };
    const ops = {
      season: plan(allOn ? [...seasons, all] : seasons, seasonOptions(L)),
      category: plan(cats, L.categories.map((c) => c.name)),
      extras: extras.map((e) => ({ id: e.id, ...plan(e.rows, ((L.extras || []).find((o) => o.id === e.id) || { options: [] }).options.map((o) => o.name)) })),
    };
    const n = items.filter((i) => ops.season.removed.includes(i.season) || ops.category.removed.includes(i.category)).length;
    if (n && !confirm(`有 ${n} 件衣服用了被删除的标签,保存后它们会变回“待分类”。继续吗?`)) return;
    setSaving(true);
    const pick = (r) => ({ name: r.name.trim(), icon: r.icon.trim() });
    const pickCat = (r) => ({ ...pick(r), display: r.display, keywords: splitKeywords(r.kw) });
    await onSave(cleanLabels({
      seasonTitle: st, categoryTitle: ct,
      seasons: seasons.map(pick), allSeason: allOn ? pick(all) : null, categories: cats.map(pickCat),
      extras: extras.map((e) => ({ id: e.id, title: e.title.trim() || '新大类', options: e.rows.map(pick) })),
      primary: prim,
    }), ops);
    setSaving(false);
  };

  return (
    <>
      <p className="note" style={{ marginTop: 0 }}>
        每个大类的名字点一下就能改;里面的选项可以改名、加图标、排顺序、删除;最后可以再加更多大类。改完点最下面的「保存分类」。
        {main ? '这是主衣橱:保存后,插件右键菜单里的「选品类」也会马上跟着更新。' : '这个衣橱的分类只在网站上用;右键菜单用的是主衣橱的分类。'}
      </p>
      <div className="org-grid">
      <div className="card">
        <div className="org-ch"><input className="h2in" value={sTitle} maxLength={10} onChange={(e) => setSTitle(e.target.value)} aria-label="第一个大类的名字" /><PrimBtn id="season" /></div>
        <span className="meta"> ✎ 大类名字可以改,比如“场合”</span>
        <div className="presets">
          <span className="meta">快速设置:</span>
          <button className="chip sm" onClick={() => preset(['春', '夏', '秋', '冬'])}>春 / 夏 / 秋 / 冬</button>
          <button className="chip sm" onClick={() => preset(['春夏', '秋冬'], { 春: '春夏', 夏: '春夏', 秋: '秋冬', 冬: '秋冬' })}>春夏 / 秋冬</button>
          <button className="chip sm" onClick={() => preset([])}>不用这个大类</button>
        </div>
        <ListEditor rows={seasons} setRows={setSeasons} withIcon placeholder={`新的${st},比如:换季`} />
        <label className="ed-row" style={{ marginTop: 8, flexWrap: 'wrap' }}>
          <input type="checkbox" checked={allOn} onChange={(e) => setAllOn(e.target.checked)} />
          <span>再加一个“都适用”的选项:</span>
          <input className="icon" value={all.icon} placeholder="图标" maxLength={4} disabled={!allOn} onChange={(e) => setAll({ ...all, icon: e.target.value })} aria-label="图标" />
          <input className="name" style={{ maxWidth: 120 }} value={all.name} maxLength={20} disabled={!allOn} onChange={(e) => setAll({ ...all, name: e.target.value })} />
        </label>
        <p className="note">这个选项的衣服会出现在衣橱的每一个{st}里。</p>
      </div>
      <div className="card">
        <div className="org-ch"><input className="h2in" value={cTitle} maxLength={10} onChange={(e) => setCTitle(e.target.value)} aria-label="第二个大类的名字" /><PrimBtn id="category" /></div>
        <span className="meta"> ✎ 大类名字可以改,比如“类型”</span>
        <p className="note">
          图标可以留空,也可以粘贴一个表情符号(比如 👗 👜 🧣)。
          “挂 / 隔板”决定在衣柜里是用衣架挂起来,还是摆在隔板上(适合鞋、包、配饰)。
          每个{ct}下面的“识别关键词”用来自动分类:在右键菜单里选“直接收藏”时,衣服名字里有这些词,就会自动放进这个{ct}。
        </p>
        <ListEditor rows={cats} setRows={setCats} withIcon placeholder={`新的${ct},比如:裙子`}
          onNew={(n) => ({ display: guessDisplay(n), kw: knownKeywords(n).join(', ') })}
          rowExtra={(r, setv) => (
            <button className="iconbtn wide" aria-label={`衣柜里${r.display === 'shelf' ? '放隔板' : '挂起来'},点击切换`}
              title="在衣柜里挂起来,还是放在隔板上" onClick={() => setv({ display: r.display === 'shelf' ? 'hang' : 'shelf' })}>
              {r.display === 'shelf' ? '隔板' : '挂'}
            </button>
          )}
          below={(r, setv) => (
            <input className="kw" value={r.kw} onChange={(e) => setv({ kw: e.target.value })}
              placeholder="识别关键词(选填),用逗号分开,比如:skirt, dress, 裙" aria-label={`${r.name} 的识别关键词`} />
          )} />
      </div>
      {extras.map((e) => (
        <div className="card" key={e.id}>
          <div className="ex-head">
            <div className="org-ch"><input className="h2in" value={e.title} maxLength={10} placeholder="大类名字" onChange={(ev) => setExtra(e.id, { title: ev.target.value })} aria-label="大类名字" /><PrimBtn id={e.id} /></div>
            <button className="link danger" onClick={() => confirm(`删除「${e.title || '这个大类'}」?衣服上这一类的标签也会一起去掉。`) && setExtras((a) => a.filter((x) => x.id !== e.id))}>删除这个大类</button>
          </div>
          <ListEditor rows={e.rows} setRows={(f) => setExtra(e.id, { rows: typeof f === 'function' ? f(e.rows) : f })} withIcon placeholder={`新的${e.title || '标签'}`} />
        </div>
      ))}
      {extras.length < 8 && (
        <button className="add-extra" onClick={() => setExtras((a) => [...a, { id: 'x' + uid(), title: ['场合', '状态', '场景', '心情'].find((t) => !a.some((e) => e.title === t) && t !== st && t !== ct) || '新大类', rows: [] }])}>
          ＋ 再加一个大类<span className="meta">比如:场合(上班 / 约会 / 运动)、状态(常穿 / 闲置 / 待出)……</span>
        </button>
      )}
      </div>
      {err && <p className="err">{err}</p>}
      <div className="org-save"><button className="btn p" onClick={save} disabled={saving}>{saving ? '保存中…' : '保存分类'}</button></div>
    </>
  );
}

// “设置”:外观、语言、AI 抠图、插件、账号
const WALLS = [['stone', '跟主题', '#ECEBE7'], ['fog', '雾蓝', '#E3E7EA'], ['sage', '鼠尾草', '#E2E6DE'], ['sand', '暖沙', '#ECE5DA'], ['white', '素白', '#F3F3F1']];
// 个人资料:性别、出生年份、喜欢的风格、肤色冷暖、配色偏好(全部可以不填)
function ProfileForm({ init, onDone, onSkip, skipText = '跳过', askShop, part }) {
  const show = (k) => !part || part === k;
  const [shop, setShop] = useState('quick'); // 第一次进来时问:逛街时喜欢怎么收藏
  const [p, setP] = useState({ gender: 'other', birth: '', styles: [], undertone: 'unsure', palette: 'auto', goal: '', occasions: [], shopBudget: null, ...(init || {}) });
  const toggleOcc = (v) => set({ occasions: (p.occasions || []).includes(v) ? p.occasions.filter((x) => x !== v) : [...(p.occasions || []), v] });
  const sb = p.shopBudget || {};
  const setSb = (v) => set({ shopBudget: { currency: sb.currency || 'USD', ...sb, ...v } });
  const set = (v) => setP({ ...p, ...v });
  const toggleStyle = (v) => set({ styles: p.styles.includes(v) ? p.styles.filter((x) => x !== v) : [...p.styles, v] });
  const year = new Date().getFullYear();
  const r = ruleOf(p);
  return (
    <div className="pf">
      {askShop && (
        <div className="pf-row top">
          <span className="pf-l">逛街收藏时</span>
          <div style={{ flex: 1, minWidth: 0 }}>
            <MenuModePick value={shop} onChange={setShop} />
            <span className="meta">决定右键菜单有几个选项,以后在「设置」里随时改</span>
          </div>
        </div>
      )}
      {show('basic') && (<>
      <div className="pf-row">
        <span className="pf-l">怎么称呼你</span>
        <input value={p.nick || ''} maxLength={12} placeholder="输入你的昵称(衣橱管家会这样叫你)" onChange={(e) => set({ nick: e.target.value })} style={{ width: 280 }} aria-label="怎么称呼你" />
      </div>
      <div className="pf-row">
        <span className="pf-l">性别</span>
        <div className="seg mini" role="group" aria-label="性别">
          {GENDERS.map(([v, t]) => <button key={v} aria-pressed={(p.gender || 'other') === v} onClick={() => set({ gender: v })}>{t}</button>)}
        </div>
      </div>
      <div className="pf-row">
        <span className="pf-l">出生年份</span>
        <input type="number" min={year - 100} max={year} placeholder="比如 2002" value={p.birth} onChange={(e) => set({ birth: e.target.value })} style={{ width: 120 }} aria-label="出生年份" />
      </div>
      </>)}
      {show('style') && (<>
      <div className="pf-row top">
        <span className="pf-l">喜欢的风格<em>可多选</em></span>
        <div className="pf-grid three">
          {LOOKS.map(([v, d]) => (
            <button key={v} className="pf-opt" aria-pressed={p.styles.includes(v)} onClick={() => toggleStyle(v)}><b>{v}</b><span>{d}</span></button>
          ))}
        </div>
      </div>
      </>)}
      {show('color') && (<>
      <div className="pf-row">
        <span className="pf-l">肤色冷暖</span>
        <div className="seg mini" role="group" aria-label="肤色冷暖">
          {UNDERTONES.map(([v, t, d]) => <button key={v} aria-pressed={p.undertone === v} title={d} onClick={() => set({ undertone: v })}>{t}</button>)}
        </div>
        <span className="meta">看手腕血管:偏绿是暖,偏蓝紫是冷</span>
      </div>
      <div className="pf-row top">
        <span className="pf-l">配色偏好</span>
        <div className="pf-grid">
          {PALETTES.map(([v, t, d, sw]) => (
            <button key={v} className="pf-opt" aria-pressed={p.palette === v} onClick={() => set({ palette: v })}>
              <b>{t}{sw.length > 0 && <i className="pf-sw">{sw.map((c) => <i key={c} style={{ background: COLOR_HEX[c] }} />)}</i>}</b><span>{d}</span>
            </button>
          ))}
        </div>
      </div>
      </>)}
      {show('shop') && (<>
      <div className="pf-sec">购物习惯 <span className="meta">用来帮你做购物方案,都可以跳过</span></div>
      <div className="pf-row top">
        <span className="pf-l">买衣服的目标</span>
        <div className="pf-grid">
          {GOALS.map(([v, t, d]) => (
            <button key={v} className="pf-opt" aria-pressed={p.goal === v} onClick={() => set({ goal: p.goal === v ? '' : v })}><b>{t}</b><span>{d}</span></button>
          ))}
        </div>
      </div>
      <div className="pf-row">
        <span className="pf-l">平时常去<em>可多选</em></span>
        <div className="pf-chips">
          {OCCASIONS_SHOP.map(([v, t]) => <button key={v} className="chip" aria-pressed={(p.occasions || []).includes(v)} onClick={() => toggleOcc(v)}>{t}</button>)}
        </div>
      </div>
      <div className="pf-row">
        <span className="pf-l">每个月大概花</span>
        <div className="wb-in pf-bud">
          <select value={sb.currency || 'USD'} onChange={(e) => setSb({ currency: e.target.value })} aria-label="货币">
            {['USD', 'CNY', 'EUR', 'GBP', 'JPY', 'CAD', 'AUD'].map((c) => <option key={c} value={c}>{SYM[c] || c}</option>)}
          </select>
          <input type="number" min="0" step="any" value={sb.amount || ''} placeholder="比如 300" onChange={(e) => setSb({ amount: e.target.value ? Number(e.target.value) : null })} aria-label="每月预算" />
        </div>
        <span className="meta">会当成购物方案的默认预算</span>
      </div>
      </>)}
      {show('color') && <p className="pf-res">你的配色原则会是:<b>{r.name}</b> —— {r.desc}<span className="meta">({r.why})</span></p>}
      <div className="ctl">
        <button className="btn p" onClick={() => onDone({ ...p, styles: p.styles, done: true, skipped: false }, shop)}>保存</button>
        {onSkip && <button className="btn" onClick={onSkip}>{skipText}</button>}
      </div>
    </div>
  );
}

// ---------- 登录页:谷歌 或 邮箱 + 密码 ----------
const AUTH_ERR = (m) => {
  const t = String(m || '');
  if (/Invalid login credentials/i.test(t)) return '邮箱或密码不对,再检查一下~ 忘了密码可以点下面的「忘记密码」';
  if (/already registered|already been registered|User already/i.test(t)) return '这个邮箱已经注册过啦,直接登录就好~';
  if (/Email not confirmed/i.test(t)) return '还差一步:去邮箱点一下确认链接,再回来登录 📬';
  if (/not authorized/i.test(t)) return '网站暂时发不了邮件到这个邮箱(管理员还没设置发邮件服务)。';
  if (/rate limit|too many|security purposes/i.test(t)) return '操作太频繁了,等一会儿再试吧~';
  if (/Password should be|at least 6/i.test(t)) return '密码至少要 6 位哦';
  if (/valid email|invalid format|Unable to validate email/i.test(t)) return '邮箱格式好像不对,检查一下~';
  if (/signups? not allowed|Signups not allowed/i.test(t)) return '现在暂时不开放注册。';
  return '出了点小问题:' + t;
};
function LoginScreen({ onGoogle }) {
  const [mode, setMode] = useState('in'); // in 登录 / up 注册 / forgot 忘记密码
  const [email, setEmail] = useState('');
  const [pw, setPw] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null); // [ok?, 文字]
  const submit = async (e) => {
    e.preventDefault();
    const em = email.trim();
    if (!/^\S+@\S+\.\S+$/.test(em)) return setMsg([false, '先填一个正确的邮箱~']);
    if (mode !== 'forgot' && pw.length < 6) return setMsg([false, '密码至少要 6 位哦']);
    setBusy(true); setMsg(null);
    try {
      if (mode === 'in') {
        const { error } = await supabase.auth.signInWithPassword({ email: em, password: pw });
        if (error) setMsg([false, AUTH_ERR(error.message)]);
      } else if (mode === 'up') {
        const { data, error } = await supabase.auth.signUp({ email: em, password: pw, options: { emailRedirectTo: window.location.origin } });
        if (error) setMsg([false, AUTH_ERR(error.message)]);
        else if (!data.session) setMsg([true, `注册好啦 🎉 我们给 ${em} 发了一封确认邮件,点一下里面的链接就能登录(没收到的话看看垃圾邮件)。`]);
      } else {
        const { error } = await supabase.auth.resetPasswordForEmail(em, { redirectTo: window.location.origin });
        if (error) setMsg([false, AUTH_ERR(error.message)]);
        else setMsg([true, `已经发了一封重设密码的邮件到 ${em},点里面的链接就能设新密码 📬`]);
      }
    } finally { setBusy(false); }
  };
  return (
    <div className="wrap hero login">
      <h1 className="mark">WEARLIST</h1>
      <p className="sub">在任意服装官网收藏喜欢的衣服,挂进你自己的衣柜 ✨</p>
      <div className="lg-card">
        <button className="btn lg-google" onClick={onGoogle}><span className="lg-g">G</span>用 Google 账号登录</button>
        <div className="lg-or"><span>或者用邮箱</span></div>
        {mode !== 'forgot' && (
          <div className="seg mini lg-tabs" role="group" aria-label="登录还是注册">
            <button aria-pressed={mode === 'in'} onClick={() => { setMode('in'); setMsg(null); }}>登录</button>
            <button aria-pressed={mode === 'up'} onClick={() => { setMode('up'); setMsg(null); }}>注册新账号</button>
          </div>
        )}
        {mode === 'forgot' && <p className="lg-t">输入注册时的邮箱,我们发一封重设密码的邮件给你~</p>}
        <form className="lg-form" onSubmit={submit}>
          <input type="email" autoComplete="email" placeholder="邮箱" value={email} onChange={(e) => setEmail(e.target.value)} aria-label="邮箱" />
          {mode !== 'forgot' && (
            <input type="password" autoComplete={mode === 'up' ? 'new-password' : 'current-password'} placeholder={mode === 'up' ? '设一个密码(至少 6 位)' : '密码'} value={pw} onChange={(e) => setPw(e.target.value)} aria-label="密码" />
          )}
          <button className="btn p" disabled={busy}>{busy ? '请稍等…' : mode === 'in' ? '登录' : mode === 'up' ? '注册' : '发送重设邮件'}</button>
        </form>
        {msg && <p className={'lg-msg' + (msg[0] ? ' ok' : '')}>{msg[1]}</p>}
        <div className="lg-links">
          {mode === 'forgot'
            ? <button className="link" onClick={() => { setMode('in'); setMsg(null); }}>← 回到登录</button>
            : <button className="link" onClick={() => { setMode('forgot'); setMsg(null); }}>忘记密码?</button>}
        </div>
      </div>
      <p className="note">第一次用 Google 登录会自动创建账号;用邮箱的话先点「注册新账号」。</p>
    </div>
  );
}
// 点了「重设密码」邮件里的链接回来:设一个新密码
function NewPassword({ onDone }) {
  const [pw, setPw] = useState('');
  const [msg, setMsg] = useState('');
  const save = async (e) => {
    e.preventDefault();
    if (pw.length < 6) return setMsg('密码至少要 6 位哦');
    const { error } = await supabase.auth.updateUser({ password: pw });
    if (error) return setMsg(AUTH_ERR(error.message));
    onDone();
  };
  return (
    <div className="sheet-bg center">
      <form className="sheet welcome lg-new" onSubmit={save}>
        <h2 className="wel-h">设一个新密码 🔑</h2>
        <input type="password" autoFocus autoComplete="new-password" placeholder="新密码(至少 6 位)" value={pw} onChange={(e) => setPw(e.target.value)} aria-label="新密码" />
        {msg && <p className="lg-msg">{msg}</p>}
        <div className="ctl"><button className="btn p">保存新密码</button></div>
      </form>
    </div>
  );
}

// ---------- 「收藏按钮」书签:不用装插件,在商品页点一下就能收藏 ----------
// 书签在当前页面里读名字、价格、图片(JSON-LD 和 og 标签),然后开一个小窗口到 /save
const bookmarkletCode = (site) => `javascript:(()=>{const q=s=>document.querySelector(s),m=n=>(q('meta[property="'+n+'"]')||q('meta[name="'+n+'"]')||{}).content;let p=null,c=null,b=null,im=[];try{document.querySelectorAll('script[type="application/ld+json"]').forEach(s=>{let j=JSON.parse(s.textContent);[].concat(j['@graph']||j).forEach(x=>{const t=[].concat(x['@type']||[]);if(t.includes('Product')||t.includes('ProductGroup')){const o=[].concat(x.offers||[])[0]||{};p=p||o.price||o.lowPrice;c=c||o.priceCurrency;b=b||(x.brand&&(x.brand.name||x.brand));im=im.concat([].concat(x.image||[]).map(i=>i&&(i.url||i)))}})})}catch(e){}const d={url:location.href,name:m('og:title')||document.title,image:m('og:image')||im[0]||'',images:im.filter(x=>typeof x==='string').slice(0,8),price:p||m('product:price:amount')||m('og:price:amount')||null,currency:c||m('product:price:currency')||m('og:price:currency')||null,brand:typeof b==='string'?b:(m('og:site_name')||location.hostname.replace(/^www\\./,'').split('.')[0])};window.open('${site}/save#'+encodeURIComponent(JSON.stringify(d)),'wearlist','width=460,height=700')})();`;
function BookmarkletBtn() {
  const [hint, setHint] = useState(false);
  const site = typeof window !== 'undefined' ? window.location.origin : 'https://wearlist.vercel.app';
  return (
    <span className="bm-wrap">
      {/* href 用 ref 设置:React 不让直接写 javascript: 链接 */}
      <a className="bm-btn" ref={(el) => el && el.setAttribute('href', bookmarkletCode(site))} onClick={(e) => { e.preventDefault(); setHint(true); }} draggable title="把我拖到书签栏">♡ 收藏到 Wearlist</a>
      {hint && <span className="bm-hint">要<b>按住拖</b>到书签栏哦,不是点我~</span>}
    </span>
  );
}
function BookmarkletSteps() {
  return (
    <ol className="bm-steps">
      <li>先让书签栏显示出来:Mac 按 <kbd>⌘</kbd> <kbd>Shift</kbd> <kbd>B</kbd>,Windows 按 <kbd>Ctrl</kbd> <kbd>Shift</kbd> <kbd>B</kbd>(Safari 是 <kbd>⌘</kbd> <kbd>Shift</kbd> <kbd>B</kbd> 或「显示 → 显示个人收藏栏」)。</li>
      <li>用鼠标<b>按住</b>这个黑色按钮,<b>拖到</b>浏览器上方的书签栏,松手:<BookmarkletBtn /></li>
      <li>以后在任何服装官网的<b>商品页</b>,点一下书签栏里的「♡ 收藏到 Wearlist」,会弹出一个小窗口,选「想买」或「已经有了」就存好啦。</li>
    </ol>
  );
}

// ---------- 讲解都看完以后:问要不要装插件,要的话一步步教 ----------
const EXT_STEPS = [
  ['⬇', '下载并解压', (
    <>
      <a className="btn p eg-big" href="/wearlist-extension.zip" download>⬇ 下载插件</a>
      <p>下载后双击解压(Windows:右键 → 全部解压)。</p>
    </>
  )],
  ['🔧', '打开开发者模式', (
    <>
      <p>新标签页粘贴这个,回车,然后打开右上角「<b>开发者模式</b>」:</p>
      <CopyLine text="chrome://extensions" />
    </>
  )],
  ['📥', '加载插件', (
    <p>点左上角「<b>加载已解压的扩展程序</b>」,选刚才解压的文件夹。完成 🎉</p>
  )],
];
function CopyLine({ text }) {
  const [ok, setOk] = useState(false);
  return (
    <div className="eg-copy">
      <code>{text}</code>
      <button className="btn sm" onClick={async () => { try { await navigator.clipboard.writeText(text); setOk(true); setTimeout(() => setOk(false), 1600); } catch {} }}>{ok ? '已复制 ✓' : '复制'}</button>
    </div>
  );
}
function ExtGuide({ ext, nick, onClose }) {
  const [view, setView] = useState('ask'); // ask / install / no
  const [k, setK] = useState(0);
  const name = (nick || '').trim();
  return (
    <div className="sheet-bg center">
      <div className="sheet welcome wz eg" role="dialog" aria-modal="true" aria-label="安装插件">
        {view === 'ask' && (
          <div className="wz-body">
            <div className="wz-emoji">🧩</div>
            <h2 className="wel-h">{name ? `${name},` : ''}要不要装上 Wearlist 插件呀?</h2>
            <p className="wz-p">装好后在官网<b>右键</b>就能收藏衣服,降价还会提醒你。只要 3 步~</p>
            <div className="wz-foot">
              <button className="link" onClick={() => setView('no')}>先不用</button>
              <span className="wz-sp" />
              <button className="btn p wz-go" onClick={() => { setView('install'); setK(0); }}>好呀 →</button>
            </div>
            <button className="link eg-never" onClick={() => onClose('never')}>不再提醒</button>
          </div>
        )}
        {view === 'install' && (
          <>
            <div className="wz-top">
              <div className="wz-dots">{EXT_STEPS.map((x, n) => <i key={n} className={n === k ? 'on' : n < k ? 'past' : ''} />)}</div>
              <span className="meta">第 {k + 1} / {EXT_STEPS.length} 步</span>
            </div>
            <div className="wz-body" key={k}>
              <div className="wz-emoji">{EXT_STEPS[k][0]}</div>
              <h2 className="wel-h">{EXT_STEPS[k][1]}</h2>
              <div className="eg-body">{EXT_STEPS[k][2]}</div>
              {k === EXT_STEPS.length - 1 && ext && <p className="wz-reply">✓ 插件已经连上啦!以后右键就能收藏了 🎉</p>}
            </div>
            <div className="wz-foot">
              <button className="btn" onClick={() => (k ? setK(k - 1) : setView('ask'))}>上一步</button>
              <span className="wz-sp" />
              {k < EXT_STEPS.length - 1
                ? <button className="btn p wz-go" onClick={() => setK(k + 1)}>下一步 →</button>
                : ext ? <button className="btn p wz-go" onClick={() => onClose('done')}>完成 ✨</button>
                  : <button className="btn p wz-go" onClick={() => { onClose('done'); setTimeout(() => window.location.reload(), 50); }}>装好了</button>}
            </div>
            <button className="link eg-later" onClick={() => onClose('later')}>先跳过</button>
          </>
        )}
        {view === 'no' && (
          <div className="wz-body">
            <div className="wz-emoji">(｡•ᴗ-)✧</div>
            <h2 className="wel-h">哎,没事~</h2>
            <p className="wz-p">把下面的按钮拖到书签栏,也能收藏 👇</p>
            <BookmarkletSteps />
            <div className="wz-foot">
              <button className="link" onClick={() => { setView('install'); setK(0); }}>还是装插件吧</button>
              <span className="wz-sp" />
              <button className="btn p wz-go" onClick={() => onClose('no')}>好的</button>
            </div>
            <button className="link eg-never" onClick={() => onClose('never')}>不再提醒</button>
          </div>
        )}
      </div>
    </div>
  );
}

// 界面主题:[id, 名字, 一句话, 明暗, 配色, 预览色(背景, 墙, 字)]
const THEMES = [
  ['system', '跟随系统', '电脑是深色就变深色', null, null, ['linear-gradient(90deg,#F7F7F5 50%,#141413 50%)', '#8A8984', '#8A8984']],
  ['light', '纯白', '干净明亮', 'light', null, ['#F7F7F5', '#ECEBE7', '#1B1B1B']],
  ['oat', '燕麦奶油', '暖暖的米色,温柔', 'light', 'oat', ['#F3EEE6', '#E9E1D4', '#2A2420']],
  ['mist', '雾霾蓝', '安静的灰蓝,很高级', 'light', 'mist', ['#EEF1F3', '#E1E6EA', '#1C2630']],
  ['sage', '鼠尾草', '淡淡的灰绿,很治愈', 'light', 'sage', ['#EEF0EA', '#E1E6DC', '#1F2A22']],
  ['blush', '豆沙粉', '低饱和的粉,很温柔', 'light', 'blush', ['#F5EEEC', '#EBDFDC', '#2E2224']],
  ['dark', '纯黑', '晚上看不刺眼', 'dark', null, ['#141413', '#2C2C2A', '#ECEBE7']],
  ['mocha', '摩卡', '咖啡色的深色,有质感', 'dark', 'mocha', ['#1C1815', '#2A241F', '#EFE7DD']],
  ['navy', '午夜蓝', '深蓝色的夜晚', 'dark', 'navy', ['#11151C', '#1C2330', '#E8ECF1']],
];
function ThemePick({ value, onChange }) {
  return (
    <div className="thp">
      {THEMES.map(([v, t, d, , , [bg, wall, ink]]) => (
        <button key={v} className="thp-o" aria-pressed={(value || 'system') === v} onClick={() => onChange(v)}>
          <span className="thp-pv" style={{ background: bg }}>
            <i style={{ background: wall }} /><b style={{ background: ink }} /><b style={{ background: ink, width: '55%' }} />
          </span>
          <strong>{t}</strong><em>{d}</em>
        </button>
      ))}
    </div>
  );
}

// ---------- 第一次登录:一步一步认识你(每一步都能跳过;全部跳过 = 默认设置) ----------
// 问到的东西都存在 prefs.profile 里,以后在「设置 → 我的资料」随时改
const WEL_STEPS = ['hi', 'theme', 'nick', 'gender', 'style', 'color', 'shop', 'done']; // 右键菜单默认极简,想换去设置
function Welcome({ onDone, theme, onTheme }) {
  const [k, setK] = useState(0);
  const [p, setP] = useState({ nick: '', gender: 'other', birth: '', styles: [], undertone: 'unsure', palette: 'auto', goal: '', occasions: [], shopBudget: null });
  const [menu, setMenu] = useState('quick');
  const set = (v) => setP((x) => ({ ...x, ...v }));
  const step = WEL_STEPS[k];
  const go = (d) => setK((x) => Math.max(0, Math.min(WEL_STEPS.length - 1, x + d)));
  const finish = (skipped) => onDone(skipped ? { skipped: true, gender: 'other', done: true } : { ...p, nick: (p.nick || '').trim(), done: true, skipped: false }, skipped ? 'quick' : menu);
  const name = (p.nick || '').trim();
  const r = ruleOf(p);
  const sb = p.shopBudget || {};
  const body = {
    hi: (
      <>
        <div className="wz-emoji">(｡･ω･｡)ﾉ♡</div>
        <h2 className="wel-h">欢迎来到 Wearlist ✨</h2>
        <p className="wz-p">问你几个小问题,都可以跳过 💛</p>
      </>
    ),
    theme: (
      <>
        <div className="wz-emoji">🌗</div>
        <h2 className="wel-h">喜欢什么颜色的界面?</h2>
        <ThemePick value={theme} onChange={onTheme} />
      </>
    ),
    nick: (
      <>
        <div className="wz-emoji">🌷</div>
        <h2 className="wel-h">我该怎么称呼你呀?</h2>
        <input className="wz-in" autoFocus value={p.nick} maxLength={12} placeholder="输入你的昵称" onChange={(e) => set({ nick: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && go(1)} aria-label="怎么称呼你" />
        {name && <p className="wz-reply">你好呀,{name} (≧▽≦)</p>}
      </>
    ),
    gender: (
      <>
        <div className="wz-emoji">🪞</div>
        <h2 className="wel-h">{name ? name + ',' : ''}你的性别是?</h2>
        <div className="wz-opts three">
          {[['female', '👩 女生'], ['male', '👨 男生'], ['other', '🙊 不方便透露']].map(([v, t]) => (
            <button key={v} className="pf-opt" aria-pressed={p.gender === v} onClick={() => set({ gender: v })}><b>{t}</b></button>
          ))}
        </div>
      </>
    ),
    style: (
      <>
        <div className="wz-emoji">👗</div>
        <h2 className="wel-h">你平时喜欢什么风格?</h2>
        <p className="wz-p">可以多选~</p>
        <div className="pf-grid three wz-grid">
          {LOOKS.map(([v, d]) => (
            <button key={v} className="pf-opt" aria-pressed={p.styles.includes(v)} onClick={() => set({ styles: p.styles.includes(v) ? p.styles.filter((x) => x !== v) : [...p.styles, v] })}><b>{v}</b><span>{d}</span></button>
          ))}
        </div>
        {p.styles.length > 0 && <p className="wz-reply">好有品味 ✨</p>}
      </>
    ),
    color: (
      <>
        <div className="wz-emoji">🎨</div>
        <h2 className="wel-h">配色和肤色</h2>
        <p className="wz-p">手腕血管偏绿是暖皮,偏蓝紫是冷皮。</p>
        <div className="seg mini wz-seg" role="group" aria-label="肤色冷暖">
          {UNDERTONES.map(([v, t]) => <button key={v} aria-pressed={p.undertone === v} onClick={() => set({ undertone: v })}>{t}</button>)}
        </div>
        <div className="pf-grid wz-grid">
          {PALETTES.map(([v, t, d, sw]) => (
            <button key={v} className="pf-opt" aria-pressed={p.palette === v} onClick={() => set({ palette: v })}>
              <b>{t}{sw.length > 0 && <i className="pf-sw">{sw.map((c) => <i key={c} style={{ background: COLOR_HEX[c] }} />)}</i>}</b><span>{d}</span>
            </button>
          ))}
        </div>
      </>
    ),
    shop: (
      <>
        <div className="wz-emoji">🛍</div>
        <h2 className="wel-h">买衣服的小习惯</h2>
        <div className="pf-grid wz-grid">
          {GOALS.map(([v, t, d]) => (
            <button key={v} className="pf-opt" aria-pressed={p.goal === v} onClick={() => set({ goal: p.goal === v ? '' : v })}><b>{t}</b><span>{d}</span></button>
          ))}
        </div>
        <div className="wz-row"><span>平时常去(可多选)</span>
          <div className="pf-chips">
            {OCCASIONS_SHOP.map(([v, t]) => <button key={v} className="chip" aria-pressed={p.occasions.includes(v)} onClick={() => set({ occasions: p.occasions.includes(v) ? p.occasions.filter((x) => x !== v) : [...p.occasions, v] })}>{t}</button>)}
          </div>
        </div>
        <div className="wz-row"><span>每个月大概花</span>
          <div className="wb-in pf-bud">
            <select value={sb.currency || 'USD'} onChange={(e) => set({ shopBudget: { ...sb, currency: e.target.value } })} aria-label="货币">
              {['USD', 'CNY', 'EUR', 'GBP', 'JPY', 'CAD', 'AUD'].map((c) => <option key={c} value={c}>{SYM[c] || c}</option>)}
            </select>
            <input type="number" min="0" step="any" value={sb.amount || ''} placeholder="300" onChange={(e) => set({ shopBudget: { currency: sb.currency || 'USD', amount: e.target.value ? Number(e.target.value) : null } })} aria-label="每月预算" />
          </div>
        </div>
      </>
    ),
    menu: (
      <>
        <div className="wz-emoji">🖱</div>
        <h2 className="wel-h">逛街时,你想怎么收藏衣服?</h2>
        <p className="wz-p">装好 Wearlist 插件后,在购物网站的衣服图片上点右键,就能收藏。右键菜单想要几个选项?</p>
        <MenuModePick value={menu} onChange={setMenu} />
        <p className="wz-small">不管选哪个,品类都会自动认;以后在「设置」里也能换~ 还没装插件?「设置 → 插件和通知」里可以下载,有一步步的安装说明 🧩</p>
      </>
    ),
    done: (
      <>
        <div className="wz-emoji">ヽ(＾▽＾)ノ 🎉</div>
        <h2 className="wel-h">{name ? `${name},` : ''}都准备好啦!</h2>
        <p className="wz-p">以后都能在「设置」里改 💛</p>
      </>
    ),
  }[step];
  return (
    <div className="sheet-bg center">
      <div className="sheet welcome wz" role="dialog" aria-modal="true" aria-label="认识一下你">
        <div className="wz-top">
          <div className="wz-dots">{WEL_STEPS.map((x, n) => <i key={x} className={n === k ? 'on' : n < k ? 'past' : ''} />)}</div>
          {step !== 'done' && <button className="link wz-skipall" onClick={() => finish(true)}>全部跳过</button>}
        </div>
        <div className="wz-body" key={step}>{body}</div>
        <div className="wz-foot">
          {k > 0 && step !== 'done' && <button className="btn" onClick={() => go(-1)}>上一步</button>}
          <span className="wz-sp" />
          {step !== 'hi' && step !== 'done' && <button className="link" onClick={() => go(1)}>跳过</button>}
          {step === 'done'
            ? <button className="btn p wz-go" onClick={() => finish(false)}>开始使用 ✨</button>
            : <button className="btn p wz-go" onClick={() => go(1)}>{step === 'hi' ? '开始 →' : '下一步 →'}</button>}
        </div>
      </div>
    </div>
  );
}

// 右键菜单三档
const MENU_MODES = [
  ['quick', '⚡ 极简', '右键 → 「♡ 收藏到 Wearlist」,点一下就存进购物计划', '1 下'],
  ['standard', '标准', '右键 → Wearlist → 想买 / 已拥有', '2 下'],
  ['detail', '详细', '标准 + 「想买 · 选品类」,边逛边分类', '3 下'],
];
function MenuModePick({ value, onChange }) {
  return (
    <div className="mm">
      {MENU_MODES.map(([v, t, d, n]) => (
        <button key={v} className="mm-opt" aria-pressed={(value || 'quick') === v} onClick={() => onChange(v)}>
          <b>{t}<em>{n}</em></b><span>{d}</span>
        </button>
      ))}
    </div>
  );
}

// 设置:左边是目录(和衣橱、购物计划一样的左右布局),右边一次只看一块,不用上下翻
const GS_SECS = [
  ['profile', '👤', '我的资料', '称呼、性别、风格、配色、购物习惯'],
  ['ai', '✂️', 'AI 抠图', '自动把衣服抠出来'],
  ['ext', '🧩', '插件和通知', '右键收藏、降价提醒'],
  ['look', '🎨', '外观', '深浅色、衣橱墙面'],
  ['help', '📖', '使用说明', '重新看讲解和问卷'],
  ['acct', '👋', '账号和语言', '切换账号、退出'],
];
function GeneralSettings({ email, ext, prefs, setPrefs, aiOn, switchAi, failed, pending, retryFailed, onSignOut, onSwitch, sec, setSec, onRedoWelcome, onTour, onExtGuide }) {
  const cur = GS_SECS.find((x) => x[0] === sec) || GS_SECS[0];
  const [pPart, setPPart] = useState('basic');
  return (
    <div className="gs2">
      <aside className="gs-nav" aria-label="设置目录">
        <h2 className="gs-h">设置</h2>
        {GS_SECS.map(([id, ic, t, d]) => (
          <button key={id} className="gs-ni" aria-pressed={cur[0] === id} data-tour={'gs-' + id} onClick={() => setSec(id)}>
            <span className="gs-ic">{ic}</span><span><b>{t}</b><em>{d}</em></span>
          </button>
        ))}
      </aside>
      <div className="gs-main">
        <h3 className="gs-title">{cur[1]} {cur[2]}</h3>

        {cur[0] === 'profile' && (
          <section id="gs-profile">
            <p className="note">这些是第一次登录时问你的问题。衣橱管家会用你的称呼打招呼,按你的风格和配色原则搭配;购物习惯用来做购物方案。都可以不填。</p>
            <div className="seg mini gs-sub" role="group" aria-label="资料分类">
              {[['basic', '🌷 称呼和性别'], ['style', '👗 风格'], ['color', '🎨 肤色和配色'], ['shop', '🛍 购物习惯']].map(([k, t]) => (
                <button key={k} aria-pressed={pPart === k} onClick={() => setPPart(k)}>{t}</button>
              ))}
            </div>
            <ProfileForm key={JSON.stringify(prefs.profile || {})} part={pPart} init={prefs.profile} onDone={(profile) => setPrefs({ profile: { ...(prefs.profile || {}), ...profile } })} skipText="" />
          </section>
        )}

        {cur[0] === 'ai' && (
          <section>
            <label className="gs-switch">
              <input type="checkbox" checked={aiOn} onChange={(e) => switchAi(e.target.checked)} />
              <span className="gs-sw" />
              <span><b>自动 AI 抠图</b><em>{aiOn ? '已打开' : '已关闭'}</em></span>
            </label>
            <ul className="gs-list">
              <li><b>打开后:</b>每添加一件衣服(右键收藏、拍照添加都算),都会自动把模特和背景去掉,只留下衣服。衣橱、搭配板上就都是干干净净的衣服啦 ✨</li>
              <li><b>官网本来就有「只有衣服」的平铺图</b>时,会直接用那张,不用抠。</li>
              <li><b>关掉后:</b>新衣服就保持原图。</li>
              <li><b>每件衣服都可以单独改:</b>点开衣服详情,可以「AI 抠出衣服」、换一张图重新抠,或者改回原图。</li>
              <li>在你自己的浏览器里运行,免费;第一次会下载几十 MB 的模型,之后浏览器会记住。</li>
            </ul>
            <div className="ctl">
              {pending > 0 && aiOn && <span className="meta">还有 {pending} 件正在排队抠图…</span>}
              {failed > 0 && <button className="btn sm" onClick={retryFailed}>重新处理没抠成功的 {failed} 件</button>}
            </div>
          </section>
        )}

        {cur[0] === 'ext' && (
          <section>
            <div className={'gs-status' + (ext ? ' ok' : '')}>{ext ? '✓ 插件已连接' : '还没检测到插件'}</div>
            <p className="gs-p">{ext ? '在购物网站的衣服图片上点右键 → Wearlist,就能收藏到购物计划(想买)或衣橱(已拥有)。' : '装好 Wearlist 插件后刷新这个页面,就会自动连接。'}</p>
            <div className="gs-install" data-tour="ext-install">
              <div className="gi-h">
                <b>{ext ? '分享给朋友 / 重新安装' : '安装插件(Chrome,大概 1 分钟)'}</b>
                <a className="btn sm p" href="/wearlist-extension.zip" download>⬇ 下载插件</a>
              </div>
              <ol>
                <li>点「下载插件」,把下载的 zip <b>解压</b>,得到一个「Wearlist-extension」文件夹(放在不会删掉的地方,比如「文稿」)。</li>
                <li>在 Chrome 地址栏输入 <code>chrome://extensions</code> 回车。</li>
                <li>打开右上角的「<b>开发者模式</b>」。</li>
                <li>点左上角「<b>加载已解压的扩展程序</b>」,选刚才的 Wearlist-extension 文件夹。</li>
                <li>回到这个网站刷新一下,上面会变成「✓ 插件已连接」。建议点 Chrome 右上角的拼图图标,把 Wearlist 固定在工具栏 📌</li>
              </ol>
              <div className="gs-help" style={{ margin: '4px 0 10px' }}><button className="btn sm" onClick={onExtGuide}>🧭 打开一步步安装向导</button></div>
              <p className="note">想推荐给朋友?把网址 <b>{typeof window !== 'undefined' ? window.location.origin : ''}</b> 发给他们就行:他们登录后,在「设置 → 插件和通知」里就能下载、照着装。每个人的衣橱都是分开的。</p>
            </div>
            <div className="gs-install" data-tour="bookmarklet">
              <div className="gi-h"><b>不想装插件?用「收藏按钮」书签</b></div>
              <p className="note">不用装任何东西,Chrome、Safari、Edge 都能用:在商品页点一下书签,就能收藏。只是没有右键菜单和电脑弹窗通知。</p>
              <BookmarkletSteps />
            </div>
            <div className="gs-t" data-tour="menu-sec">右键菜单要几个选项</div>
            <p className="note">不管哪一档,品类都会自动认;收藏后官网页面右下角会弹个小提示,认错了点「改」就行。</p>
            <MenuModePick value={prefs.menuMode} onChange={(v) => setPrefs({ menuMode: v })} />
            <div className="gs-t" data-tour="notify" style={{ marginTop: 22 }}>降价通知</div>
            <label className="gs-switch">
              <input type="checkbox" checked={prefs.notify !== false} onChange={(e) => setPrefs({ notify: e.target.checked })} />
              <span className="gs-sw" />
              <span><b>想买的衣服降价时,在电脑右上角弹通知</b><em>{prefs.notify !== false ? '已打开' : '已关闭'}</em></span>
            </label>
            <p className="note">只在降价、或者降到你填的目标价时才提醒,同一件同一个价格只提醒一次。网站每天自动查一次价格;Chrome 开着时插件每小时看一次。第一次可能要在电脑的「系统设置 → 通知」里允许 Chrome 发通知。</p>
          </section>
        )}

        {cur[0] === 'look' && (
          <section data-tour="look-sec">
            <div className="gs-row">
              <span className="gs-l">主题</span>
              <ThemePick value={prefs.theme} onChange={(v) => setPrefs({ theme: v })} />
            </div>
            <div className="gs-row">
              <span className="gs-l">衣橱墙面</span>
              <div className="swatches" role="group" aria-label="衣橱墙面颜色">
                {WALLS.map(([v, t, c]) => (
                  <button key={v} className="swatch" aria-pressed={(prefs.wall || 'stone') === v} onClick={() => setPrefs({ wall: v })} title={t}>
                    <span style={{ background: c }} /><em>{t}</em>
                  </button>
                ))}
              </div>
            </div>
          </section>
        )}

        {cur[0] === 'help' && (
          <section>
            <p className="note">忘了怎么用也没关系~ 每个页面右上角的 ⓘ 也能随时打开那一页的讲解。</p>
            <div className="gs-help">
              <button className="btn p" onClick={() => onTour('all')}>🗺 从头讲一遍所有页面</button>
              {[['wardrobe', '衣橱'], ['wish', '购物计划'], ['outfit', '搭配'], ['shop', '商店'], ['settings', '设置']].map(([k, t]) => (
                <button key={k} className="btn" onClick={() => onTour(k)}>只看「{t}」的讲解</button>
              ))}
            </div>
            <div className="gs-help">
              <button className="btn" onClick={onRedoWelcome}>🌷 重新回答第一次的小问卷</button>
            </div>
          </section>
        )}

        {cur[0] === 'acct' && (
          <section data-tour="acct-sec">
            <p className="gs-p">现在登录的是 <b>{email}</b></p>
            <div className="ctl">
              <button className="btn sm" onClick={onSwitch}>切换账号</button>
              <button className="btn sm" onClick={onSignOut}>退出登录</button>
            </div>
            <div className="gs-row" style={{ marginTop: 22 }}>
              <span className="gs-l">界面语言</span>
              <div className="seg mini" role="group" aria-label="语言">
                <button aria-pressed>中文</button>
                <button disabled title="准备中">English(准备中)</button>
              </div>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}

// ---------- 使用说明:一步一步用对话气泡讲解(第一次使用时自动出现,之后点顶上的 ⓘ 再看) ----------
const TOURS = {
  wardrobe: [
    { title: '欢迎来到 Wearlist ✨', text: '只讲几个重点,很快~ 随时可以「跳过」,点顶上的 ⓘ 能再看。' },
    { title: '怎么放衣服进来', text: '在官网右键衣服图片 →「收藏到 Wearlist」;家里的衣服点左下角「拍照添加」。' },
    { sel: '[data-tour=wall]', title: '你的衣柜', text: '衣服按分类一层层挂好,点一件看详情。' },
    { sel: '[data-tour=wname-more]', title: '改分类', text: '想按季节、场合挂?点这里改。' },
  ],
  wish: [
    { title: '购物计划 🛍', text: '想买的衣服都在这,每天帮你查价格,降价就提醒。' },
    { sel: '[data-tour=wish-budget]', title: '预算', text: '点数字设预算,超了会变红。' },
    { sel: '[data-tour=wish-plan]', title: '生成购物方案', text: '一键给你三个方案,在预算里挑最值的。' },
    { sel: '.wl-row .wl-act', title: '买到了', text: '点「买到了」,它就搬进衣橱。' },
  ],
  outfit: [
    { title: '来搭配吧 👗', text: '点右边的衣服放上搭配板,拖一拖就拼好一套。' },
    { sel: '[data-tour=look]', title: '搭配板', text: '拖动摆位置,滚轮缩放,点一下能调前后层。' },
    { sel: '[data-tour=saved]', title: '保存的搭配', text: '保存后都在这里,点「修改」接着调。' },
    { sel: '[data-tour=chat]', title: '衣橱管家 💬', text: '不想自己挑?跟它说一句,它帮你搭。' },
  ],
  shop: [
    { title: '商店 🛍', text: '现成的衣橱模板,一键新建一个分好类的衣橱。' },
  ],
  settings: [
    { sel: '[data-tour=gs-ext]', gs: 'ext', title: '插件和通知', text: '下载插件、开降价通知都在这里。' },
    { sel: '[data-tour=gs-help]', gs: 'help', title: '使用说明', text: '忘了怎么用,来这里再看一遍。' },
  ],
};

// 第一次登录:把四个页面连起来讲一遍(每个页面的步数从 1 开始算)
const PAGE_NAME = { wardrobe: '衣橱', wish: '购物计划', outfit: '搭配', shop: '商店', settings: '设置' };
const TOUR_ALL = ['wardrobe', 'wish', 'outfit', 'shop', 'settings'].flatMap((pg) => TOURS[pg].map((st) => ({ ...st, page: pg })))
  .filter((st) => !(st.page === 'wardrobe' && st.sel === '[data-tour=info]')); // 最后统一讲 ⓘ
TOUR_ALL.push({ sel: '[data-tour=info]', page: 'settings', title: '好啦 🎉', text: '忘了就点这个 ⓘ。穿得开心 💛' });

function Tour({ steps, onClose, prep }) {
  const [k, setK0] = useState(0);
  const [retry, setRetry] = useState(0);
  const [miss, setMiss] = useState(false);
  const setK = (n) => { setRetry(0); setK0(n); };
  const [rect, setRect] = useState(null);
  const dir = useRef(1);
  const bubRef = useRef(null);
  const [bh, setBh] = useState(230); // 气泡实际有多高(字多的时候更高),用来防止跑出屏幕
  useEffect(() => { const el = bubRef.current; if (el && Math.abs(el.offsetHeight - bh) > 4) setBh(el.offsetHeight); });
  const step = steps[k];
  const last = k === steps.length - 1;
  useEffect(() => {
    if (!step) return;
    if (prep && retry === 0) prep(step); // 比如这一步要先把一件衣服的详情打开
    document.body.classList.toggle('tour-show', !!step.show);
    // 有的步骤要先把衣橱列表展开(讲完再收起来)
    const wb = document.querySelector('.wname-btn');
    if (wb && (wb.getAttribute('aria-expanded') === 'true') !== !!step.open) wb.click();
    if (!step.sel) { setRect(null); return; }
    const el = document.querySelector(step.sel);
    // 刚展开的东西可能还没画出来:稍等一下再找
    if ((!el || !el.getBoundingClientRect().width) && retry < 8) { const t0 = setTimeout(() => setRetry((r) => r + 1), 70); return () => clearTimeout(t0); }
    // 这一步要讲的东西不在页面上:有备用说明就放在中间讲,没有就跳过
    if ((!el || !el.getBoundingClientRect().width) && step.miss) { setRect(null); setMiss(true); return; }
    setMiss(false);
    if (!el || !el.getBoundingClientRect().width) {
      const n = k + dir.current;
      if (n >= 0 && n < steps.length) setK(n); else onClose();
      return;
    }
    el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    // 太高的区域只圈出看得见的那一段
    const measure = () => { const r = el.getBoundingClientRect(); const y = Math.max(8, r.top), b = Math.min(window.innerHeight - 8, r.bottom); setRect({ x: r.left, y, w: r.width, h: Math.max(24, b - y) }); };
    const t = setTimeout(measure, 380);
    measure();
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    return () => { clearTimeout(t); window.removeEventListener('resize', measure); window.removeEventListener('scroll', measure, true); };
  }, [k, retry]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const key = (e) => {
      if (e.key === 'Escape') { e.stopPropagation(); onClose(); }
      if (e.key === 'ArrowRight') go(1);
      if (e.key === 'ArrowLeft') go(-1);
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  });
  useEffect(() => () => {
    document.body.classList.remove('tour-show');
    const wb = document.querySelector('.wname-btn');
    if (wb && wb.getAttribute('aria-expanded') === 'true') wb.click(); // 讲解结束,把展开的衣橱列表收起来
  }, []);
  const go = (d) => {
    dir.current = d;
    const n = k + d;
    if (n >= steps.length) return onClose();
    if (n >= 0) setK(n);
  };
  if (!step) return null;
  // 气泡放在高亮区域旁边:右边放得下放右边,不然放左边,再不然放下面 / 上面
  const BW = 320, gap = 16, vw = window.innerWidth, vh = window.innerHeight;
  let pos = { left: vw / 2 - BW / 2, top: vh / 2 - 120 }, side = 'center';
  if (rect) {
    if (rect.x + rect.w + gap + BW < vw - 12) { pos = { left: rect.x + rect.w + gap, top: rect.y + rect.h / 2 - 90 }; side = 'right'; }
    else if (rect.x - gap - BW > 12) { pos = { left: rect.x - gap - BW, top: rect.y + rect.h / 2 - 90 }; side = 'left'; }
    else if (rect.y + rect.h + bh + gap < vh) { pos = { left: rect.x + rect.w / 2 - BW / 2, top: rect.y + rect.h + gap }; side = 'below'; }
    else { pos = { left: rect.x + rect.w / 2 - BW / 2, top: rect.y - gap - bh }; side = 'above'; }
    pos.left = Math.max(12, Math.min(vw - BW - 12, pos.left));
    pos.top = Math.max(12, Math.min(vh - bh - 12, pos.top));
  }
  return (
    <div className="tour" role="dialog" aria-modal="true" aria-label="使用说明">
      {rect
        ? <div className="tour-spot" style={{ left: rect.x - 8, top: rect.y - 8, width: rect.w + 16, height: rect.h + 16 }} />
        : <div className="tour-dim" />}
      <div className={'tour-bub ' + side} ref={bubRef} style={{ left: pos.left, top: rect ? pos.top : Math.max(12, vh / 2 - bh / 2), width: BW }} key={k}>
        <div className="tour-top">
          <span className="tour-av" aria-hidden="true">W</span>
          {(() => {
            // 连着讲好几个页面时:每个页面单独计数
            const same = step.page ? steps.filter((x) => x.page === step.page) : steps;
            return <span className="tour-n">{step.page && <b className="tour-pg">{PAGE_NAME[step.page]}</b>}{same.indexOf(step) + 1} / {same.length}</span>;
          })()}
          <button className="tour-x" onClick={onClose} aria-label="关闭说明">✕</button>
        </div>
        <b className="tour-t">{step.title}</b>
        <p className="tour-p">{miss ? step.miss : step.text}</p>
        <div className="tour-dots" aria-hidden="true">{(step.page ? steps.filter((x) => x.page === step.page) : steps).map((x, j) => <i key={j} className={x === step ? 'on' : ''} />)}</div>
        <div className="tour-btns">
          {k > 0 ? <button className="link" onClick={() => go(-1)}>上一步</button> : <button className="link" onClick={onClose}>跳过</button>}
          <button className="btn p sm" onClick={() => go(1)}>{last ? '知道啦,开始吧 ✨' : step.page && steps[k + 1] && steps[k + 1].page !== step.page ? `下一页:${PAGE_NAME[steps[k + 1].page]} →` : '下一步'}</button>
        </div>
      </div>
    </div>
  );
}

// ---------- 商店:衣橱模板(官方免费 / 社区分享 / 我的模板),以后可以付费 ----------
// 模板 = 一套分类方式(大类、选项、主分类),用了就新建一个按它分好类的衣橱
const dimsOf = (L) => {
  const c = cleanLabels(L);
  const d = [
    { id: 'season', title: c.seasonTitle, opts: seasonItems(c) },
    { id: 'category', title: c.categoryTitle, opts: c.categories },
    ...(c.extras || []).map((e) => ({ id: e.id, title: e.title, opts: e.options })),
  ].filter((x) => x.opts.length);
  const prim = c.primary || 'category';
  return d.sort((a, b) => Number(b.id === prim) - Number(a.id === prim)).map((x) => ({ ...x, primary: x.id === prim }));
};
// 卡片封面:按主分类画几根挂杆,上面挂几件小衣服
function TplCover({ labels }) {
  const d = dimsOf(labels)[0];
  const rows = d ? d.opts.slice(0, 3) : [];
  return (
    <div className="tc-cover" aria-hidden="true">
      {rows.map((o, k) => (
        <div key={o.name} className="tc-rail">
          <span className="tc-lab">{o.icon ? o.icon + ' ' : ''}{o.name}</span>
          <span className="tc-bar" />
          <span className="tc-hang">{Array.from({ length: 3 + ((k * 2) % 3) }).map((_, j) => <i key={j} style={{ opacity: 0.35 + ((j + k) % 3) * 0.2 }} />)}</span>
        </div>
      ))}
      {!rows.length && <span className="tc-empty">空白模板</span>}
    </div>
  );
}
function TplCard({ t, onOpen }) {
  return (
    <article className="tcard" onClick={() => onOpen(t)}>
      <TplCover labels={t.labels} />
      <div className="tc-body">
        <div className="tc-top"><b>{t.name}</b>{t.price > 0 ? <span className="tc-price paid">¥{t.price}</span> : <span className="tc-price">免费</span>}</div>
        <span className="tc-by">{t.official ? 'Wearlist 官方' : t.author || '匿名用户'}{t.uses ? ` · ${t.uses} 人用过` : ''}</span>
        <p className="tc-desc">{t.desc || t.description || ''}</p>
        <div className="tc-tags">{(t.tags || []).slice(0, 3).map((x) => <span key={x}>{x}</span>)}</div>
      </div>
    </article>
  );
}

function Shop({ wardrobes, email, onUse }) {
  const [tab, setTab] = useState('featured');
  const [q, setQ] = useState('');
  const [price, setPrice] = useState('all');
  const [mine, setMine] = useState([]);
  const [pub, setPub] = useState([]);
  const [dbErr, setDbErr] = useState('');
  const [open, setOpen] = useState(null);   // 正在预览的模板
  const [make, setMake] = useState(false);  // 制作模板的窗口
  const load = useCallback(async () => {
    const { data: s } = await supabase.auth.getSession();
    const uid = s.session && s.session.user.id;
    const { data, error } = await supabase.from('templates').select('*').order('created_at', { ascending: false }).limit(200);
    if (error) { setDbErr(error.message); return; }
    setDbErr('');
    setPub((data || []).filter((t) => t.public));
    setMine((data || []).filter((t) => t.user_id === uid));
  }, []);
  useEffect(() => { load(); }, [load]);

  const featured = SHOP_TEMPLATES.map((t) => ({ ...t, official: true, price: 0 }));
  const list = (tab === 'featured' ? featured : tab === 'community' ? pub : mine)
    .filter((t) => price === 'all' || (price === 'free' ? !(t.price > 0) : t.price > 0))
    .filter((t) => !q.trim() || `${t.name} ${t.desc || t.description || ''} ${(t.tags || []).join(' ')} ${t.author || ''}`.toLowerCase().includes(q.trim().toLowerCase()));

  return (
    <div className="shop">
      <header className="shop-hero">
        <span className="of-side-k">TEMPLATE STORE</span>
        <h2>衣橱模板商店</h2>
        <p>换一种方式整理衣橱。用别人做好的模板,一键新建一个分好类的衣橱;也可以把你的分类方式做成模板,分享给大家。</p>
        <button className="btn p" onClick={() => setMake(true)}>＋ 制作我的模板</button>
      </header>

      <div className="shop-bar">
        <div className="seg mini" role="group" aria-label="看哪些模板" data-tour="shop-tabs">
          {[['featured', '官方精选'], ['community', '社区分享'], ['mine', '我的模板']].map(([v, t]) => <button key={v} aria-pressed={tab === v} onClick={() => setTab(v)}>{t}</button>)}
        </div>
        <div className="seg mini" role="group" aria-label="价格">
          {[['all', '全部'], ['free', '免费'], ['paid', '付费']].map(([v, t]) => <button key={v} aria-pressed={price === v} onClick={() => setPrice(v)}>{t}</button>)}
        </div>
        <input className="search" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="搜模板,比如:通勤、断舍离" aria-label="搜模板" />
      </div>

      {tab !== 'featured' && dbErr && <p className="note">社区模板还没开通:请先在 Supabase 运行 013-templates.sql。</p>}
      {price === 'paid' && <p className="note">💡 付费模板马上开放:到时候创作者可以给模板定价,大家购买后就能使用。</p>}
      <div className="shop-grid" data-tour="shop-grid">
        {list.map((t) => <TplCard key={t.id} t={t} onOpen={setOpen} />)}
        {!list.length && (
          <div className="empty">
            {tab === 'mine' ? '你还没有做过模板。点上面的「＋ 制作我的模板」,把现在衣橱的分类方式存成模板。'
              : tab === 'community' ? '还没有人分享模板,来当第一个吧 ✨' : '没有找到符合的模板。'}
          </div>
        )}
      </div>

      {open && <TplPreview t={open} onClose={() => setOpen(null)} onUse={(name) => { onUse(name, open); setOpen(null); }}
        mine={open.user_id && mine.some((m) => m.id === open.id)} onChanged={load} />}
      {make && <TplMake wardrobes={wardrobes} email={email} onClose={() => setMake(false)} onSaved={() => { setMake(false); setTab('mine'); load(); }} />}
    </div>
  );
}

function TplPreview({ t, onClose, onUse, mine, onChanged }) {
  const [name, setName] = useState(t.name);
  const d = dimsOf(t.labels);
  const togglePublic = async () => { await supabase.from('templates').update({ public: !t.public }).eq('id', t.id); t.public = !t.public; onChanged(); };
  const remove = async () => { if (!confirm(`删除模板「${t.name}」?`)) return; await supabase.from('templates').delete().eq('id', t.id); onChanged(); onClose(); };
  return (
    <div className="sheet-bg center detail-bg" onClick={onClose}>
      <div className="sheet tpl-modal" role="dialog" aria-modal="true" aria-label={t.name} onClick={(e) => e.stopPropagation()}>
        <button className="sheet-x" onClick={onClose} aria-label="关闭">✕</button>
        <div className="tp-l"><TplCover labels={t.labels} /></div>
        <div className="tp-r">
          <span className="tc-by">{t.official ? 'Wearlist 官方' : t.author || '匿名用户'}{t.uses ? ` · ${t.uses} 人用过` : ''}</span>
          <h2 className="wel-h">{t.name}</h2>
          <p className="tc-desc">{t.desc || t.description || ''}</p>
          <div className="tp-dims">
            {d.map((x) => (
              <div key={x.id} className="tp-dim">
                <b>{x.title}{x.primary && <span className="sl-prim">★ 主分类</span>}</b>
                <div className="tp-opts">{x.opts.map((o) => <span key={o.name}>{o.icon ? o.icon + ' ' : ''}{o.name}</span>)}</div>
              </div>
            ))}
            {!d.length && <p className="meta">这是一个空白模板,用了以后自己加分类。</p>}
          </div>
          <div className="tp-use">
            {t.price > 0 ? (
              <p className="note">这是付费模板(¥{t.price}),购买功能马上开放 💳</p>
            ) : (
              <>
                <label className="meta">新衣橱叫什么</label>
                <div className="ed-row">
                  <input className="name" value={name} maxLength={20} onChange={(e) => setName(e.target.value)} />
                  <button className="btn p" disabled={!name.trim()} onClick={() => onUse(name.trim())}>用这个模板新建衣橱</button>
                </div>
                <p className="meta">会新建一个衣橱,按这个模板分好类;你现在的衣橱不会变。</p>
              </>
            )}
          </div>
          {mine && (
            <div className="ctl">
              <button className="btn sm" onClick={togglePublic}>{t.public ? '不再分享到商店' : '分享到商店'}</button>
              <button className="link danger" onClick={remove}>删除这个模板</button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function TplMake({ wardrobes, email, onClose, onSaved }) {
  const [from, setFrom] = useState(wardrobes[0].id);
  const w = wardrobes.find((x) => x.id === from) || wardrobes[0];
  const [name, setName] = useState('');
  const [desc, setDesc] = useState('');
  const [tags, setTags] = useState('');
  const [author, setAuthor] = useState((email || '').split('@')[0]);
  const [isPublic, setPublic] = useState(true);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const save = async () => {
    if (!name.trim()) return setErr('给模板起个名字吧');
    setBusy(true); setErr('');
    const { error } = await supabase.from('templates').insert({
      name: name.trim().slice(0, 30), description: desc.trim().slice(0, 200) || null, author: author.trim().slice(0, 30) || null,
      tags: splitKeywords(tags).slice(0, 5).map((x) => x.slice(0, 10)), labels: w.labels, public: isPublic, price: 0,
    });
    setBusy(false);
    if (error) return setErr(/templates/.test(error.message) ? '还不能保存:请先在 Supabase 运行 013-templates.sql。' : '保存失败:' + error.message);
    onSaved();
  };
  return (
    <div className="sheet-bg center detail-bg" onClick={onClose}>
      <div className="sheet tpl-modal" role="dialog" aria-modal="true" aria-label="制作模板" onClick={(e) => e.stopPropagation()}>
        <button className="sheet-x" onClick={onClose} aria-label="关闭">✕</button>
        <div className="tp-l"><TplCover labels={w.labels} /><p className="meta" style={{ marginTop: 10 }}>预览:按「{w.name}」的分类方式</p></div>
        <div className="tp-r">
          <h2 className="wel-h">制作我的模板</h2>
          <p className="meta">把你某个衣橱的分类方式(大类、选项、主分类)存成模板。只存分类,不会带上你的衣服。</p>
          <div className="tm-form">
            <label>用哪个衣橱的分类<select value={from} onChange={(e) => setFrom(e.target.value)}>{wardrobes.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
            <label>模板名字<input value={name} maxLength={30} placeholder="比如:留学生通勤衣橱" onChange={(e) => setName(e.target.value)} /></label>
            <label>一句话介绍<input value={desc} maxLength={200} placeholder="比如:按上课、实习、周末分,适合学生" onChange={(e) => setDesc(e.target.value)} /></label>
            <label>标签(用逗号分开)<input value={tags} placeholder="学生, 通勤" onChange={(e) => setTags(e.target.value)} /></label>
            <label>显示的作者名<input value={author} maxLength={30} onChange={(e) => setAuthor(e.target.value)} /></label>
            <label>价格<span className="tm-price"><input value="免费" disabled /> <span className="meta">付费模板马上开放,到时候可以自己定价</span></span></label>
            <label className="toggle"><input type="checkbox" checked={isPublic} onChange={(e) => setPublic(e.target.checked)} /> 分享到商店的「社区分享」,让大家都能用</label>
          </div>
          {err && <p className="err">{err}</p>}
          <div className="ctl"><button className="btn p" disabled={busy} onClick={save}>{busy ? '保存中…' : '保存模板'}</button><button className="btn" onClick={onClose}>取消</button></div>
        </div>
      </div>
    </div>
  );
}

// ---------- 用电脑 / 手机的摄像头现场拍一张 ----------
function CameraShot({ onShot, onClose }) {
  const v = useRef(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    let stream;
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1920 } }, audio: false });
        if (v.current) { v.current.srcObject = stream; await v.current.play(); }
      } catch (e) { setErr('打不开摄像头:' + (e.message || e) + '。请在浏览器地址栏左边允许使用摄像头,或者改用「上传照片」。'); }
    })();
    return () => { if (stream) stream.getTracks().forEach((t) => t.stop()); };
  }, []);
  const shoot = () => {
    const el = v.current;
    if (!el || !el.videoWidth) return;
    const c = document.createElement('canvas');
    c.width = el.videoWidth; c.height = el.videoHeight;
    c.getContext('2d').drawImage(el, 0, 0);
    c.toBlob((b) => b && onShot(b), 'image/jpeg', 0.9);
  };
  return (
    <div className="sheet-bg center" onClick={onClose} style={{ zIndex: 40 }}>
      <div className="sheet camera" role="dialog" aria-modal="true" aria-label="现场拍照" onClick={(e) => e.stopPropagation()}>
        <button className="sheet-x" onClick={onClose} aria-label="关闭">✕</button>
        <h2 className="wel-h">现场拍一张 📷</h2>
        <p className="meta">把衣服平铺或者挂起来,背景越干净,AI 抠得越好。</p>
        {err ? <p className="err">{err}</p> : <video ref={v} playsInline muted className="cam-v" />}
        <div className="ctl">
          <button className="btn p" onClick={shoot} disabled={!!err}>拍照</button>
          <button className="btn" onClick={onClose}>取消</button>
        </div>
      </div>
    </div>
  );
}

// ---------- 示例衣服:新用户还没有收藏任何衣服时,衣橱里先挂一件最简单的 T 恤,用来演示和讲解 ----------
// 不存进数据库;收藏第一件真的衣服后就自动消失
const teeSvg = (fill) => 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 150"><path d="M40 14 L53 9 Q60 19 67 9 L80 14 L104 37 L92 50 L84 43 L84 138 L36 138 L36 43 L28 50 L16 37 Z" fill="${fill}" stroke="#bdbbb5" stroke-width="1.6" stroke-linejoin="round"/></svg>`);
const DEMO_COLORS = [['White', '#ffffff'], ['Black', '#2b2b2b'], ['Grey', '#a7a7a5']];
function makeDemo(L, over) {
  const hang = L.categories.find((c) => !isShelf(c)) || L.categories[0];
  const colors = DEMO_COLORS.map(([name, fill]) => ({ name, image: teeSvg(fill), swatch: null }));
  const base = {
    id: 'demo', demo: true, name: '示例 T 恤', brand: 'Wearlist 示例', status: 'own', qty: 1,
    category: hang ? hang.name : null, season: allName(L) || (seasonItems(L)[0] || {}).name || null,
    image: colors[0].image, images: colors.map((c) => c.image), cutout: null, cutout_status: 'flat', use_cutout: false,
    price: null, currency: null, tags: {}, x: {}, hidden: false, price_history: [],
    attrs: { v: 2, variant: 'White', color: '白色', material: '棉', auto: [], colors },
  };
  return { ...base, ...over, attrs: { ...base.attrs, ...(over.attrs || {}) }, id: 'demo', demo: true };
}
// 购物计划里的示例:一件“想买”的衣服,降过价,用来演示目标价、优先级、降价
function makeDemoWant(L, over) {
  const hang = L.categories.find((c) => !isShelf(c)) || L.categories[0];
  const colors = DEMO_COLORS.map(([name, fill]) => ({ name, image: teeSvg(fill), swatch: null }));
  const now = Date.now(), day = 86400000;
  const base = {
    id: 'demo2', demo: true, name: '示例 长袖 T 恤', brand: 'Wearlist 示例', status: 'want', qty: 1, priority: 'want', note: '等打折再买',
    category: hang ? hang.name : null, season: allName(L) || (seasonItems(L)[0] || {}).name || null,
    image: colors[2].image, images: colors.map((c) => c.image), cutout: null, cutout_status: 'flat', use_cutout: false,
    price: 59, orig_price: 79, target_price: 60, currency: 'USD', tags: {}, x: {}, hidden: false,
    price_history: [{ price: 79, checked_at: new Date(now - 20 * day).toISOString() }, { price: 69, checked_at: new Date(now - 9 * day).toISOString() }, { price: 59, checked_at: new Date(now - day).toISOString() }],
    attrs: { v: 2, variant: 'Grey', color: '灰色', material: '棉', auto: [], colors },
  };
  return { ...base, ...over, attrs: { ...base.attrs, ...(over.attrs || {}) }, id: 'demo2', demo: true };
}

export default function Home() {
  const [session, setSession] = useState(undefined);
  const [items, setItems] = useState([]);
  const [labels, setLabels] = useState(null); // 主衣橱的分类;null = 还在读取
  const [wlist, setWlist] = useState([]);      // 所有衣橱(名字、顺序、其它衣橱的分类)
  const [wid, setWidState] = useState('main'); // 现在看的是哪个衣橱
  const [key, setKey] = useState(null);
  const [ext, setExt] = useState(false);
  const [tab, setTab] = useState('wardrobe');
  const [pickImg, setPickImg] = useState(null); // 详情里先点选看看的那张图(确认后才抠图)
  const [camera, setCamera] = useState(false);   // 摄像头拍照的窗口
  const [dotPv, setDotPv] = useState(null);      // 鼠标停在颜色小圆圈上:先看看那个颜色的图
  const [photoBusy, setPhotoBusy] = useState(false);
  const [tour, setTour] = useState(null); // 正在看哪一页的使用说明
  const tourOpened = useRef(false);        // 讲解时自动打开了一件衣服的详情(讲完要关掉)
  // 从降价通知点进来时网址是 /?tab=wish
  useEffect(() => { try { const t = new URLSearchParams(location.search).get('tab'); if (['wardrobe', 'wish', 'outfit', 'shop', 'settings'].includes(t)) setTab(t); } catch {} }, []);
  const [q, setQ] = useState(''); // 衣橱的搜索框
  const [wq, setWq] = useState(''); // 购物计划的搜索框
  const [openId, setOpenId] = useState(null); // 衣橱里点开的那件衣服
  useEffect(() => { setPickImg(null); setDotPv(null); }, [openId]);
  const [organize, setOrganize] = useState(false); // “整理这个衣橱”面板
  const [prefs, setPrefsState] = useState({});     // 外观、语言等通用设置
  // 衣橱里“试挂想买的”:默认打开,用户关掉后记住
  const showWant = prefs.showWant !== false;
  const setShowWant = (v) => setPrefs({ showWant: !!v });
  const [itemsLoaded, setItemsLoaded] = useState(false); // 衣服读好了(读好之前不显示示例衣服)
  const [demoOver, setDemoOver] = useState({});            // 示例衣服上做的改动(不存数据库)
  const [prefsReady, setPrefsReady] = useState(false); // 账号里的设置读好了(用来判断要不要问资料)
  // AI 抠图
  const [aiOn, setAiOn] = useState(true);
  const [ai, setAi] = useState('');           // 顶部显示的进度文字
  const [aiTick, setAiTick] = useState(0);
  const [cutBusy, setCutBusy] = useState(false);
  const aiBusy = useRef(false);
  const aiSkip = useRef(new Set());
  // 拍照添加
  const fileRef = useRef(null);
  const [scan, setScan] = useState(null);
  const [scanBusy, setScanBusy] = useState(false);
  const [outfit, setOutfit] = useState({ s: 'all', t: 'all', sel: {}, locks: {} }); // 搭配台(切换页面也保留)
  const [outfits, setOutfits] = useState([]);
  const [ofErr, setOfErr] = useState('');
  const [f, setF] = useState({ t: 'all', s: 'all', c: 'all', x: {} });
  const [msg, setMsg] = useState('');
  const [info, setInfo] = useState('');
  const [busy, setBusy] = useState(false);
  const [onlyHit, setOnlyHit] = useState(false); // 搜索 → 想买:只看降到目标价的
  const ML = labels || DEFAULT_LABELS; // 主衣橱(和右键菜单对应)
  // 所有衣橱:主衣橱用 items 的 season/category,其它衣橱的分类存在 items.tags[衣橱id]
  const wardrobes = (() => {
    const arr = Array.isArray(wlist) ? wlist : [];
    const out = arr.filter((w) => w && w.id).map((w) => (w.id === 'main'
      ? { id: 'main', main: true, name: w.name || '我的衣橱', labels: ML }
      : { id: w.id, main: false, name: w.name || '衣橱', labels: cleanLabels(w.labels) }));
    if (!out.some((w) => w.main)) out.unshift({ id: 'main', main: true, name: '我的衣橱', labels: ML });
    return out;
  })();
  const W = wardrobes.find((w) => w.id === wid) || wardrobes[0];
  const L = W.labels;
  const setWid = (id) => { setWidState(id); setF({ t: f.t, s: 'all', c: 'all' }); try { localStorage.setItem('wl_wardrobe', id); } catch {} };
  // 还没有任何衣服时,先放一件示例 T 恤
  const demoOn = itemsLoaded && items.length === 0 && !prefs.noDemo;
  const demos = demoOn ? [makeDemo(L, demoOver.demo || {}), makeDemoWant(L, demoOver.demo2 || {})] : [];
  // 当前衣橱眼里的每件衣服:季节、品类换成这个衣橱自己的分类
  const viewAll0 = W.main
    ? items.map((i) => ({ ...i, hidden: !!(i.tags && i.tags.main && i.tags.main.hidden), x: (i.tags && i.tags.main && i.tags.main.x) || {} }))
    : items.map((i) => { const t = (i.tags && i.tags[W.id]) || {}; return { ...i, season: t.season ?? null, category: t.category ?? null, hidden: !!t.hidden, x: t.x || {} }; });
  const viewAll = demos.length ? [...viewAll0, ...demos] : viewAll0;
  const view = viewAll.filter((i) => !i.hidden);
  // 购物计划、搭配:各自记住用哪个衣橱(和衣橱页面互不影响)
  const viewOf = (w) => {
    if (w.id === W.id) return viewAll;
    const base = w.main
      ? items.map((i) => ({ ...i, hidden: !!(i.tags && i.tags.main && i.tags.main.hidden), x: (i.tags && i.tags.main && i.tags.main.x) || {} }))
      : items.map((i) => { const t = (i.tags && i.tags[w.id]) || {}; return { ...i, season: t.season ?? null, category: t.category ?? null, hidden: !!t.hidden, x: t.x || {} }; });
    return demos.length ? [...base, ...demos] : base;
  };
  const useWOf = (k) => wardrobes.find((w) => w.id === (prefs.useW || {})[k]) || wardrobes[0];
  const WW = useWOf('wish'), WO = useWOf('outfit');
  const setUseW = (k, id) => setPrefs({ useW: { ...(prefs.useW || {}), [k]: id } });

  // 登录状态
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data: sub } = supabase.auth.onAuthStateChange((e, s) => { setSession(s); if (e === 'PASSWORD_RECOVERY') setRecover(true); });
    return () => sub.subscription.unsubscribe();
  }, []);

  const load = useCallback(async () => {
    const { data, error } = await supabase.from('items').select('*, price_history(price, checked_at)').order('created_at', { ascending: false });
    if (error) setMsg('读取失败:' + error.message);
    else { setItems((data || []).map((i) => (i.name && /&(amp|quot|#39|apos|lt|gt);/.test(i.name) ? { ...i, name: unEnt(i.name) } : i))); setMsg(''); setItemsLoaded(true); }
  }, []);

  const loadOutfits = useCallback(async () => {
    const { data, error } = await supabase.from('outfits').select('*').order('created_at', { ascending: false });
    if (error) setOfErr(error.message);
    else { setOutfits(data || []); setOfErr(''); }
  }, []);

  // 登录后:读取衣服、分类设置、准备插件密钥,回到页面时自动刷新(插件刚收藏的会出现)
  useEffect(() => {
    if (!session) return;
    load();
    loadOutfits();
    try { const w = localStorage.getItem('wl_wardrobe'); if (w) setWidState(w); } catch {}
    supabase.from('user_settings').select('*').maybeSingle().then(({ data }) => {
      setLabels(cleanLabels(data && data.labels));
      setWlist((data && Array.isArray(data.wardrobes)) ? data.wardrobes : []);
      if (data && data.prefs && typeof data.prefs === 'object') setPrefsState((p) => ({ ...data.prefs, ...p, ...data.prefs }));
      setPrefsReady(true);
    });
    (async () => {
      let { data } = await supabase.from('ext_keys').select('key').maybeSingle();
      if (!data) {
        const k = rand();
        const r = await supabase.from('ext_keys').insert({ key: k });
        if (!r.error) data = { key: k };
      }
      if (data) setKey(data.key);
    })();
    // 实时更新:插件、收藏按钮、别的设备上加了衣服,这里不用刷新就会出现
    // ① 数据库一有变化就通知(Supabase Realtime,需要运行 014-realtime.sql)
    // ② 插件收藏完会直接告诉这个网页(见下面的 message)③ 收藏按钮小窗口用 BroadcastChannel 告诉这个网页
    // ④ 保底:切回这个网页时也重新读一次(2 秒内最多一次)
    let t = null;
    const soon = () => { clearTimeout(t); t = setTimeout(() => load(), 400); };
    let lastLoad = Date.now();
    const onFocus = () => { if (document.visibilityState === 'visible' && Date.now() - lastLoad > 2000) { lastLoad = Date.now(); load(); } };
    document.addEventListener('visibilitychange', onFocus);
    window.addEventListener('focus', onFocus);
    let ch = null;
    try {
      if (supabase.channel) {
        ch = supabase.channel('wl-items-' + session.user.id)
          .on('postgres_changes', { event: '*', schema: 'public', table: 'items', filter: `user_id=eq.${session.user.id}` }, soon)
          .subscribe();
      }
    } catch { /* 实时连接不上就靠下面的办法 */ }
    let bc = null;
    try { bc = new BroadcastChannel('wearlist'); bc.onmessage = (e) => { if (e.data && e.data.type === 'item-added') soon(); }; } catch {}
    const onMsg = (e) => { if (e.source === window && e.data && e.data.source === 'wearlist-ext' && e.data.type === 'refresh') soon(); };
    window.addEventListener('message', onMsg);
    return () => {
      clearTimeout(t);
      document.removeEventListener('visibilitychange', onFocus); window.removeEventListener('focus', onFocus);
      window.removeEventListener('message', onMsg);
      try { if (ch) supabase.removeChannel(ch); } catch {}
      try { if (bc) bc.close(); } catch {}
    };
  }, [session, load, loadOutfits]);

  // 和插件对接:把密钥和分类标签交给插件,插件据此生成右键菜单(标签一改,菜单马上跟着变)
  useEffect(() => {
    if (!key || !labels) return;
    const send = () => window.postMessage({ source: 'wearlist-site', key, labels, notify: prefs.notify !== false, menu: prefs.menuMode || 'quick' }, window.location.origin); // 右键菜单只对应主衣橱
    const on = (e) => {
      if (e.source !== window || !e.data) return;
      if (e.data.source === 'wearlist-ext') {
        if (e.data.type === 'hello') send();
        if (e.data.type === 'saved') setExt(true);
      }
    };
    window.addEventListener('message', on);
    send();
    return () => window.removeEventListener('message', on);
  }, [key, labels, prefs.notify, prefs.menuMode]);
  // 让插件马上检查一次降价(查完价格后用)
  const pingAlerts = () => { if (key) window.postMessage({ source: 'wearlist-site', key, checkAlerts: true }, window.location.origin); };

  const patch = async (id, v) => {
    if (id === 'demo' || id === 'demo2') { setDemoOver((o) => ({ ...o, [id]: { ...(o[id] || {}), ...v } })); return null; } // 示例衣服只在这台电脑上改着玩
    setItems((a) => a.map((i) => (i.id === id ? { ...i, ...v } : i)));
    const { error } = await supabase.from('items').update(v).eq('id', id);
    if (error) { setMsg('保存失败:' + error.message); load(); }
    return error;
  };
  // 改当前衣橱里的分类:主衣橱直接改 season/category;其它衣橱改 tags[衣橱id];“不放进这个衣橱”也记在 tags 里
  const patchIn = (w, id, v) => {
    const i = items.find((x) => x.id === id) || demos.find((x) => x.id === id);
    if (!i) return;
    const direct = {}, tag = {};
    for (const [k, val] of Object.entries(v)) {
      if (k === 'hidden' || k === 'x' || (!w.main && (k === 'season' || k === 'category'))) tag[k] = val;
      else direct[k] = val;
    }
    if (Object.keys(tag).length) direct.tags = { ...(i.tags || {}), [w.id]: { ...((i.tags || {})[w.id] || {}), ...tag } };
    return patch(id, direct);
  };
  const patchW = (id, v) => patchIn(W, id, v);
  const del = async (id) => {
    if (id === 'demo' || id === 'demo2') return setPrefs({ noDemo: true });
    setItems((a) => a.filter((i) => i.id !== id));
    await supabase.from('items').delete().eq('id', id);
  };

  // ---------- 通用设置:主题、墙面颜色(先用这台电脑记住的,登录后用账号里存的) ----------
  useEffect(() => { try { const v = JSON.parse(localStorage.getItem('wl_prefs') || '{}'); if (v && typeof v === 'object') setPrefsState(v); } catch {} }, []);
  useEffect(() => {
    const r = document.documentElement;
    // 主题:跟随系统 / 白 / 黑,还有几套配色(浅色系:燕麦、雾蓝、鼠尾草、豆沙;深色系:摩卡、午夜蓝)
    const th = THEMES.find((x) => x[0] === prefs.theme);
    if (th && th[3]) r.dataset.theme = th[3]; else delete r.dataset.theme;
    if (th && th[4]) r.dataset.palette = th[4]; else delete r.dataset.palette;
    if (prefs.wall && prefs.wall !== 'stone') r.dataset.wall = prefs.wall; else delete r.dataset.wall;
  }, [prefs]);
  const setPrefs = async (v) => {
    const next = { ...prefs, ...v };
    setPrefsState(next);
    try { localStorage.setItem('wl_prefs', JSON.stringify(next)); } catch {}
    if (session) {
      const { error } = await supabase.from('user_settings').upsert({ user_id: session.user.id, labels: ML, wardrobes: listForSave(), prefs: next, updated_at: new Date().toISOString() });
      if (error && !/prefs/.test(error.message)) setMsg('保存设置失败:' + error.message);
    }
  };
  // 讲解的某一步需要先打开一件衣服的详情(讲 AI 抠图、颜色、资料卡……)
  const [redoWelcome, setRedoWelcome] = useState(false);
  const [recover, setRecover] = useState(false); // 从「重设密码」邮件回来
  const [extWait, setExtWait] = useState(true); // 刚打开时等几秒,看插件有没有连上
  const [extOpen, setExtOpen] = useState(false); // 设置里手动打开安装向导
  // 这次打开网站已经问过了(关掉这个网页、下次再来还会问;只有选了「不再提醒」才永远不问)
  const [extSkip, setExtSkip] = useState(() => { try { return sessionStorage.getItem('wl_ext_skip') === '1'; } catch { return false; } });
  const [gsSec, setGsSec] = useState('profile');
  useEffect(() => { if (!prefsReady) return; const t = setTimeout(() => setExtWait(false), 3500); return () => clearTimeout(t); }, [prefsReady]);
  // 问卷做完 → 先问要不要装插件 → 再开始讲解(装完要刷新,放在讲解前面不会把讲解打断)
  const extAuto = !extWait && !ext && !extSkip && prefsReady && !!prefs.profile && prefs.extAsk !== 'never' && !tour && !redoWelcome && !openId;
  const tourPrep = (step) => {
    if (step.gs) setGsSec(step.gs);
    if (step.page && step.page !== tab) { setTab(step.page); setInfo(''); if (tourOpened.current) { setOpenId(null); tourOpened.current = false; } return; }
    if (step.detail) {
      if (!tourOpened.current) {
        const it = view.find((i) => i.status === 'own' && i.image && i.attrs && i.attrs.colors) || view.find((i) => i.status === 'own' && i.image) || view[0];
        if (it) { setOpenId(it.id); tourOpened.current = true; }
      }
    } else if (tourOpened.current) { setOpenId(null); tourOpened.current = false; }
  };
  // 第一次打开衣橱 / 购物计划 / 搭配时,自动讲解一遍(看完就记住,不再自动出现)
  useEffect(() => {
    if (!prefsReady || !prefs.profile || !labels || tour || openId || organize || (prefs.tours || {})[tab]) return;
    if (extWait || extAuto || extOpen) return; // 先等「要不要装插件」问完
    // 第一次登录:四个页面连着讲;以前看过一部分的,只讲还没看过的这一页
    const first = !Object.keys(prefs.tours || {}).length;
    const t = setTimeout(() => { if (first) { setTab('wardrobe'); setTour('all'); } else setTour(tab); }, 700);
    return () => clearTimeout(t);
  }, [prefsReady, prefs.profile, prefs.tours, labels, tab, tour, openId, organize, extWait, extAuto, extOpen]);
  const signOut = () => supabase.auth.signOut();
  const switchAccount = async () => {
    await supabase.auth.signOut(); // 回到登录页,可以选谷歌或者邮箱
  };

  // 按 Esc 关掉衣服详情
  useEffect(() => {
    const k = (e) => { if (e.key === 'Escape') { setOpenId(null); setOrganize(false); } };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, []);

  // ---------- AI 抠图 ----------
  useEffect(() => { try { setAiOn(localStorage.getItem('wl_ai') !== '0'); } catch {} }, []);
  const switchAi = (on) => { setAiOn(on); setAi(''); try { localStorage.setItem('wl_ai', on ? '1' : '0'); } catch {} };
  const token = async () => (await supabase.auth.getSession()).data.session?.access_token;
  const upload = async (path, blob, type) => {
    const { error } = await supabase.storage.from('wardrobe').upload(path, blob, { contentType: type, upsert: true });
    if (error) throw new Error('图片上传失败:' + error.message);
    return supabase.storage.from('wardrobe').getPublicUrl(path).data.publicUrl;
  };
  const progress = (p) => setAi(`正在下载 AI 模型 ${p}%(只有第一次需要,之后浏览器会记住)`);
  // 给一件衣服抠图;sources 不填就用这件衣服的所有商品图
  const doCut = async (i, sources) => {
    const raw = items.find((x) => x.id === i.id) || i;
    // 还没分类的衣服:用名字猜是什么(比如名字里有 Jeans 就是裤子),抠图时只挑这件衣服是主角的图
    const cat = ML.categories.find((c) => c.name === raw.category) || L.categories.find((c) => c.name === i.category) || { name: raw.name || '', keywords: [] };
    // 用户在官网选的颜色(不是系统猜的)才用来挑图
    const want = raw.attrs && raw.attrs.color && !(raw.attrs.auto || []).includes('color') ? raw.attrs.color : null;
    const r = await cutoutItem(sources || [raw.image, ...(raw.images || [])], cat, { token: await token(), onProgress: progress, wantColor: want, noFlat: !!sources });
    if (!r) { await patch(i.id, { cutout_status: 'failed' }); return false; }
    if (r.flat) {
      // 官网本来就有“只有衣服”的图:直接用,不抠图;模特穿着的那张也记下,让用户自己选
      const v = { image: r.flat, use_cutout: false, cutout_status: 'flat', cutout: null };
      if ('attrs' in raw) v.attrs = { ...(raw.attrs || {}), views: { flat: r.flat, model: r.model || (raw.image !== r.flat ? raw.image : null) } };
      const err = await patch(i.id, v);
      if (err) throw err;
      return true;
    }
    const url = await upload(`${session.user.id}/${i.id}-${Date.now()}.png`, r.blob, 'image/png');
    const v = { cutout: url, cutout_status: 'done', use_cutout: true };
    // “原图”也换成抠图用的那一张(原来的主图可能是别的衣服的场景图)
    if (r.source && r.source !== raw.image && [...(raw.images || []), raw.image].includes(r.source)) v.image = r.source;
    // 抠好的图只剩衣服,顺便认一下颜色(用户自己改过颜色就不动)
    if ('attrs' in raw && r.canvas) {
      const color = colorName(r.canvas);
      if (color) v.attrs = mergeAuto(raw.attrs, { color });
    }
    const err = await patch(i.id, v);
    if (err) throw err;
    return true;
  };
  // 后台排队:还没处理过的衣服,一件一件自动抠图
  useEffect(() => {
    if (!session || !labels || !aiOn || aiBusy.current) return;
    const queue = items.filter((i) => i.image && i.cutout_status == null && !aiSkip.current.has(i.id));
    if (!queue.length) { setAi(''); return; }
    if (!('cutout_status' in queue[0])) return; // 数据库还没运行 006-cutouts.sql,先不处理
    const i = queue[0];
    aiBusy.current = true;
    setAi(`AI 正在去掉模特和背景,还剩 ${queue.length} 件`);
    doCut(i)
      .catch((e) => {
        switchAi(false);
        setMsg('AI 抠图暂停了:' + (e.message || e) + '。可以在“设置”里重新打开。');
      })
      .finally(() => { aiSkip.current.add(i.id); setTimeout(() => { aiBusy.current = false; setAiTick((t) => t + 1); }, 1200); });
  }, [session, labels, aiOn, items, aiTick]);
  // ---------- 资料卡:后台给还没识别过的衣服补上资料(名字里猜材质/厚薄/版型/风格,图片里认颜色) ----------
  const attrBusy = useRef(false);
  const attrSkip = useRef(new Set());
  const [attrTick, setAttrTick] = useState(0);
  useEffect(() => {
    if (!session || !labels || attrBusy.current) return;
    // 等 AI 抠图先处理完这件(抠好的图认颜色更准)
    const i = items.find((x) => 'attrs' in x && ((x.attrs && x.attrs.v) || 0) < 2 && !attrSkip.current.has(x.id) && !(aiOn && x.image && x.cutout_status == null));
    if (!i) return;
    attrBusy.current = true;
    (async () => {
      // 以前的版本会按衣服类型去猜(比如卫衣就猜“街头风”):把那些自动猜的厚薄、风格清掉,只留写明了的
      const old = { ...(i.attrs || {}) };
      if (((old.v || 0) < 2)) for (const k of ['warmth', 'style']) if ((old.auto || []).includes(k)) { delete old[k]; old.auto = old.auto.filter((x) => x !== k); }
      let a = mergeAuto(old, guessAttrs(i.name));
      if (!a.color && imgOf(i)) {
        try { const color = await colorOf(imgOf(i), await token(), isCut(i)); if (color) a = mergeAuto(a, { color }); } catch { /* 图片读不到就先不认颜色 */ }
      }
      await patch(i.id, { attrs: { ...a, v: 2 } });
    })().finally(() => { attrSkip.current.add(i.id); setTimeout(() => { attrBusy.current = false; setAttrTick((t) => t + 1); }, 400); });
  }, [session, labels, aiOn, items, attrTick]);

  // 详情里“＋ 上传照片 / 📷 现场拍”:把自己拍的照片加到这件衣服的图片里,然后先选中它(再决定抠不抠)
  const addOwnPhoto = async (i, file) => {
    setPhotoBusy(true); setMsg('');
    try {
      // 缩小一点再传(最长边 1600)
      const bmp = await createImageBitmap(file);
      const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
      const c = document.createElement('canvas');
      c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
      c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
      const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.88));
      const url = i.demo ? URL.createObjectURL(blob) : await upload(`${session.user.id}/${i.id}-own-${Date.now()}.jpg`, blob, 'image/jpeg');
      const raw = items.find((x) => x.id === i.id) || i;
      await patch(i.id, { images: [url, ...(raw.images || [])].slice(0, 12) });
      setPickImg(url);
    } catch (e) { setMsg('照片没传上去:' + (e.message || e)); }
    setPhotoBusy(false);
  };
  // 在详情里“重新抠图 / 用这张图抠”
  const recut = async (i, sources) => {
    setCutBusy(true); setMsg('');
    try {
      const ok = await doCut(i, sources);
      if (!ok) setMsg('这张图没能抠出衣服,可以换一张试试。');
    } catch (e) { setMsg('抠图失败:' + (e.message || e)); }
    setCutBusy(false); setAi('');
  };

  // ---------- 拍照添加 ----------
  const onFiles = async (files) => {
    const list = [...files].slice(0, 12).map((file) => ({
      key: Math.random().toString(36).slice(2), file, state: 'working', photoUrl: URL.createObjectURL(file),
      name: '', status: 'own', category: null, season: null,
    }));
    if (!list.length) return;
    setScan(list);
    let cur = list;
    for (const x of list) {
      let v;
      try {
        const r = await scanPhoto(x.file, { onProgress: (p) => { cur = cur.map((y) => (y.key === x.key ? { ...y, note: `正在下载 AI 模型 ${p}%(只有第一次需要)` } : y)); setScan(cur); } });
        const category = categoryForGroup(L.categories, r.group);
        v = {
          state: r.cutBlob ? 'ready' : 'nocut', cutBlob: r.cutBlob, photoBlob: r.photoBlob,
          cutUrl: r.cutBlob ? URL.createObjectURL(r.cutBlob) : null,
          category, group: r.group, color: r.color, name: `${r.color || ''}${category || '衣服'}`,
        };
      } catch (e) {
        v = { state: 'nocut', photoBlob: x.file, name: '衣服', note: String(e.message || e) };
      }
      cur = cur.map((y) => (y.key === x.key ? { ...y, ...v } : y));
      setScan((s0) => (s0 ? s0.map((y) => (y.key === x.key ? { ...y, ...v } : y)) : s0));
    }
  };
  const saveScan = async () => {
    setScanBusy(true);
    try {
      for (const x of scan.filter((y) => y.state !== 'working')) {
        const id = crypto.randomUUID();
        const photo = await upload(`${session.user.id}/${id}-photo.jpg`, x.photoBlob, 'image/jpeg');
        const cut = x.cutBlob ? await upload(`${session.user.id}/${id}.png`, x.cutBlob, 'image/png') : null;
        const { error } = await supabase.from('items').insert({
          id, name: x.name.trim() || '衣服', status: x.status,
          // 在当前衣橱里的分类;不是主衣橱的话,主衣橱的品类也按 AI 认出的类型自动填上
          ...(W.main ? { category: x.category, season: x.season }
            : { category: categoryForGroup(ML.categories, x.group), tags: { [W.id]: { category: x.category, season: x.season } } }),
          image: photo, images: [photo], cutout: cut, cutout_status: cut ? 'done' : 'failed', use_cutout: !!cut,
          ...(x.color && items.length && 'attrs' in items[0] ? { attrs: { color: x.color, auto: ['color'] } } : {}),
        });
        if (error) throw error;
      }
      setScan(null);
      load();
    } catch (e) {
      setMsg('保存失败:' + (e.message || e) + (/bucket|policy|column/i.test(String(e.message)) ? '(请先在 Supabase 运行 006-cutouts.sql)' : ''));
    }
    setScanBusy(false);
  };

  // 保存所有衣橱的列表(名字、顺序、其它衣橱的分类)
  const saveWardrobes = async (arr, mainLabels = ML) => {
    const row = { user_id: session.user.id, labels: mainLabels, wardrobes: arr, updated_at: new Date().toISOString() };
    if (Object.keys(prefs).length) row.prefs = prefs;
    let { error } = await supabase.from('user_settings').upsert(row);
    if (error && /prefs/.test(error.message)) { delete row.prefs; ({ error } = await supabase.from('user_settings').upsert(row)); }
    if (error) { setMsg('保存失败:' + error.message + (/wardrobes/.test(error.message) ? '(请先在 Supabase 运行 007-wardrobes.sql)' : '')); return false; }
    setWlist(arr);
    return true;
  };
  const listForSave = () => wardrobes.map((w) => (w.main ? { id: 'main', name: w.name } : { id: w.id, name: w.name, labels: w.labels }));

  // 保存当前衣橱的分类:先同步更新已有衣服的标签(改名/删除),再保存设置
  const saveLabels = async (newL, ops, quiet) => {
    if (W.main) {
      for (const field of ['season', 'category']) {
        const { renames, removed } = ops[field];
        for (const o of removed) await supabase.from('items').update({ [field]: null }).eq(field, o);
        // 分两步改名,这样“春 ↔ 夏”互换名字也不会搞混
        for (const [a] of renames) await supabase.from('items').update({ [field]: '__wl_tmp__' + a }).eq(field, a);
        for (const [a, b] of renames) await supabase.from('items').update({ [field]: b }).eq(field, '__wl_tmp__' + a);
      }
      // 自己加的大类存在 tags.main.x 里:改名 / 删除也要同步
      for (const i of items) {
        const t = (i.tags || {}).main;
        if (!t || !t.x) continue;
        const nx = fixX(t.x, ops.extras);
        if (JSON.stringify(nx) !== JSON.stringify(t.x)) await patch(i.id, { tags: { ...i.tags, main: { ...t, x: nx } } });
      }
      const ok = await saveWardrobes(listForSave(), newL);
      if (!ok) return;
      setLabels(newL);
    } else {
      // 其它衣橱:改每件衣服 tags 里这个衣橱的分类
      for (const i of items) {
        const t = (i.tags || {})[W.id];
        if (!t) continue;
        const nt = { ...t };
        for (const field of ['season', 'category']) {
          const { renames, removed } = ops[field];
          if (removed.includes(nt[field])) nt[field] = null;
          const r = renames.find(([a]) => a === t[field]);
          if (r) nt[field] = r[1];
        }
        if (t.x) nt.x = fixX(t.x, ops.extras);
        if (nt.season !== t.season || nt.category !== t.category || JSON.stringify(nt.x) !== JSON.stringify(t.x)) await patch(i.id, { tags: { ...i.tags, [W.id]: nt } });
      }
      const ok = await saveWardrobes(listForSave().map((w) => (w.id === W.id ? { ...w, labels: newL } : w)));
      if (!ok) return;
    }
    if (quiet) { load(); return; }
    setF({ t: f.t, s: 'all', c: 'all', x: {} });
    setInfo(W.main ? '分类已保存,右键菜单已同步更新。' : `「${W.name}」的分类已保存。`);
    load();
  };
  // 新建 / 改名 / 删除 / 排序 衣橱
  const addWardrobe = async (name, copy, tplId, customLabels) => {
    const id = 'w' + Math.random().toString(36).slice(2, 9);
    const t = customLabels ? { id: 'shop', name: '商店里的' } : WARDROBE_TEMPLATES.find((x) => x.id === tplId);
    const labels = copy ? L : cleanLabels(customLabels || (t ? t.labels : WARDROBE_TEMPLATES.find((x) => x.id === 'blank').labels));
    const arr = [...listForSave(), { id, name: name.trim().slice(0, 20) || '新衣橱', labels }];
    if (await saveWardrobes(arr)) {
      setWid(id);
      setMsg('');
      setInfo(t && t.id !== 'blank' ? `「${name}」建好啦,已经按「${t.name}」模板分好类。想改分类,点「✎ 修改衣橱分类」。` : `「${name}」建好啦,点「✎ 修改衣橱分类」开始设置分类吧。`);
    }
  };
  const renameWardrobe = (id, name) => saveWardrobes(listForSave().map((w) => (w.id === id ? { ...w, name: name.trim().slice(0, 20) || w.name } : w)));
  const moveWardrobe = (id, d) => {
    const arr = listForSave(); const k = arr.findIndex((w) => w.id === id);
    if (k + d < 0 || k + d >= arr.length) return;
    [arr[k], arr[k + d]] = [arr[k + d], arr[k]];
    saveWardrobes(arr);
  };
  // 在衣橱页最下面直接“添加一层”
  // 套装里的其它单品:一键加到购物计划
  const addFromSet = async (x, from) => {
    const row = {
      name: x.name.slice(0, 200), brand: from.brand || null, url: x.url, image: x.image || null, images: x.image ? [x.image] : [],
      price: x.price || null, orig_price: x.price || null, currency: from.currency || null, status: 'want',
      ...(W.main ? {} : { tags: { [W.id]: {} } }),
    };
    const { error } = await supabase.from('items').insert(row);
    if (error) return setMsg('添加失败:' + error.message);
    setInfo(`「${x.name}」已加到购物计划`);
    load();
  };
  // 在衣橱页直接改分类:dim = 'season' | 'category' | 自己加的大类 id
  const quick = async (dim, action, a, b) => {
    const nL = JSON.parse(JSON.stringify(L));
    nL.extras = nL.extras || [];
    const ops = { season: { renames: [], removed: [] }, category: { renames: [], removed: [] }, extras: nL.extras.map((e) => ({ id: e.id, renames: [], removed: [] })) };
    const isS = dim === 'season', isC = dim === 'category';
    const ex = !isS && !isC ? nL.extras.find((e) => e.id === dim) : null;
    const opts = isS ? nL.seasons : isC ? nL.categories : ex ? ex.options : null;
    const op = isS ? ops.season : isC ? ops.category : ops.extras.find((o) => o.id === dim);
    const names = isS ? seasonOptions(nL) : (opts || []).map((o) => o.name);
    const usedBy = (v) => view.filter((i) => (isS ? i.season === v : isC ? i.category === v : (i.x || {})[dim] === v)).length;
    if (action === 'title') {
      if (isS) nL.seasonTitle = a; else if (isC) nL.categoryTitle = a; else ex.title = a;
    } else if (action === 'add') {
      if (names.includes(a)) return setMsg(`已经有「${a}」了`);
      opts.push(isC ? { name: a, icon: '', display: guessDisplay(a), keywords: knownKeywords(a) } : { name: a, icon: '' });
    } else if (action === 'rename') {
      if (names.includes(b)) return setMsg(`已经有「${b}」了`);
      if (isS && nL.allSeason && nL.allSeason.name === a) nL.allSeason.name = b;
      else { const o = opts.find((x) => x.name === a); if (!o) return; o.name = b; }
      op.renames.push([a, b]);
    } else if (action === 'remove') {
      const n = usedBy(a);
      if (!confirm(n ? `有 ${n} 件衣服用了「${a}」,删除后它们这一项会变回空的。确定删除吗?` : `删除「${a}」?`)) return;
      if (isS && nL.allSeason && nL.allSeason.name === a) nL.allSeason = null;
      else if (isS) nL.seasons = opts.filter((x) => x.name !== a);
      else if (isC) nL.categories = opts.filter((x) => x.name !== a);
      else ex.options = opts.filter((x) => x.name !== a);
      op.removed.push(a);
    } else if (action === 'primary') {
      nL.primary = dim;
    } else if (action === 'addDim') {
      if (nL.extras.length >= 8) return setMsg('最多 8 个大类');
      const id = 'x' + uid();
      nL.extras.push({ id, title: a, options: [] });
      ops.extras.push({ id, renames: [], removed: [] });
    } else if (action === 'removeDim') {
      if (!confirm(`删除「${ex.title}」这个大类?衣服上这一类的标签也会一起去掉。`)) return;
      nL.extras = nL.extras.filter((e) => e.id !== dim);
      ops.extras = ops.extras.filter((o) => o.id !== dim);
      if (nL.primary === dim) nL.primary = 'category';
    }
    await saveLabels(cleanLabels(nL), ops, true);
    // 正在筛选的那个标签被改名 / 删除了:筛选跟着变
    if (action === 'rename' || action === 'remove' || action === 'removeDim') {
      const nv = (v) => (v === a ? (action === 'rename' ? b : 'all') : v);
      setF((x) => ({ ...x, s: isS ? nv(x.s) : x.s, c: isC ? nv(x.c) : x.c, x: { ...(x.x || {}), ...(ex ? { [dim]: action === 'removeDim' ? null : ((x.x || {})[dim] === a ? (action === 'rename' ? b : null) : (x.x || {})[dim]) } : {}) } }));
    }
  };
  const addRack = (name) => {
    if (L.categories.some((c) => c.name === name)) return setMsg(`已经有「${name}」这一层了`);
    const newL = cleanLabels({ ...L, categories: [...L.categories, { name, icon: '', display: guessDisplay(name), keywords: knownKeywords(name) }] });
    return saveLabels(newL, { season: { renames: [], removed: [] }, category: { renames: [], removed: [] } });
  };
  const removeWardrobe = async (id) => {
    if (id === 'main') return;
    if (!(await saveWardrobes(listForSave().filter((w) => w.id !== id)))) return;
    for (const i of items.filter((x) => x.tags && x.tags[id])) { const t = { ...i.tags }; delete t[id]; await patch(i.id, { tags: t }); }
    setWid('main');
    setOrganize(false);
  };

  const saveOutfit = async (o) => {
    const { error } = await supabase.from('outfits').insert(o);
    if (error) return setMsg('保存搭配失败:' + error.message);
    loadOutfits();
  };
  const delOutfit = async (id) => {
    setOutfits((a) => a.filter((o) => o.id !== id));
    await supabase.from('outfits').delete().eq('id', id);
  };

  // 立即检查价格:让服务器重新打开每件想买的衣服的链接
  const check = async () => {
    setBusy(true); setInfo('');
    const { data: { session: s } } = await supabase.auth.getSession();
    const r = await fetch('/api/check-prices', { method: 'POST', headers: { authorization: 'Bearer ' + s.access_token } });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) return setMsg('检查失败:' + (j.error || r.status));
    setInfo(`检查了 ${j.total} 件:${j.checked} 件读到价格,${j.changed} 件价格有变化` + (j.failed ? `,${j.failed} 件网站不让读取(会保留原价格)` : ''));
    load();
    pingAlerts();
  };
  const login = () => supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: window.location.origin } });

  if (session === undefined) return <div className="wrap empty">加载中…</div>;

  if (!session) return <LoginScreen onGoogle={login} />;

  const pendingAll = view.filter((i) => isPending(i, L) && (i.status === 'own' || showWant)).length;
  const hits = items.filter(hit).length;
  const tabs = [['wardrobe', '衣橱', pendingAll], ['wish', '购物计划', hits], ['outfit', '搭配', 0], ['shop', '商店', 0], ['settings', '设置', 0]];
  const opened = openId && viewAll.find((i) => i.id === openId);

  return (
    <div className="wrap">
      <header className="topbar">
        <span className="mark">WEARLIST</span>
        <nav className="tabs" role="tablist">
          {tabs.map(([k, t, n]) => (
            <button key={k} role="tab" aria-selected={tab === k} onClick={() => { setTab(k); setInfo(''); }}>
              {t}{n > 0 && <span className="badge">{n}</span>}
            </button>
          ))}
          <button className="info-btn" data-tour="info" onClick={() => setTour(TOURS[tab] ? tab : 'wardrobe')} aria-label="使用说明" title="使用说明">i</button>
        </nav>
        <div className="acct">
          <button className="sub acct-btn" onClick={() => setTab('settings')}>{session.user.email}{ext ? '' : ' · 未检测到插件'}</button>
        </div>
      </header>
      {msg && <p className="err">{msg}</p>}
      {info && tab === 'wardrobe' && !organize && <p className="note ok top-info">{info} <button className="link" onClick={() => setInfo('')}>知道了</button></p>}

      {ai && <p className="aibar" role="status">{ai}</p>}
      <input ref={fileRef} type="file" accept="image/*" multiple hidden
        onChange={(e) => { onFiles(e.target.files); e.target.value = ''; }} />
      {scan && <ScanSheet list={scan} setList={setScan} L={L} busy={scanBusy} onSave={saveScan} onClose={() => setScan(null)} />}

      {tab === 'outfit' && (
        <div className="wide-of"><Outfits key={WO.id} items={viewOf(WO).filter((i) => !i.hidden)} L={WO.labels} wardrobes={wardrobes} wid={WO.id} onWardrobe={(id) => setUseW('outfit', id)} st={outfit}
          beauty={prefs.looks || {}} setBeauty={(id, v) => { const n = { ...(prefs.looks || {}) }; if (v) n[id] = v; else delete n[id]; setPrefs({ looks: n }); }} setSt={setOutfit} saved={outfits} savedErr={ofErr} rule={ruleOf(prefs.profile)} profile={prefs.profile} getToken={token}
          onProfile={() => { setTab('settings'); setTimeout(() => { const e = document.getElementById('gs-profile'); if (e) e.scrollIntoView({ behavior: 'smooth' }); }, 50); }}
          onSave={saveOutfit} onDelete={delOutfit} onOpen={setOpenId} /></div>
      )}

      {tab === 'shop' && (
        <Shop wardrobes={wardrobes} email={session.user.email}
          onUse={async (name, t) => {
            await addWardrobe(name, false, null, t.labels);
            if (!t.official && t.id) supabase.rpc('use_template', { tid: t.id }).then(() => {}, () => {});
            setTab('wardrobe');
          }} />
      )}

      {tab === 'wardrobe' && (
        <Wardrobe items={view} L={L} W={W} wardrobes={wardrobes} setWid={setWid} f={f} setF={setF} q={q} setQ={setQ}
          showWant={showWant} setShowWant={setShowWant}
          onOpen={setOpenId} onScan={() => fileRef.current && fileRef.current.click()}
          onEdit={() => { setInfo(''); setOrganize(true); }} onCreate={(n, t) => addWardrobe(n, false, t)} onAddRack={addRack} quick={quick} onRemove={removeWardrobe}
          mode={prefs.wallMode === 'compact' ? 'compact' : 'hang'} setMode={(m) => setPrefs({ wallMode: m })} />
      )}

      {tab === 'wish' && (
        <Wishlist key={WW.id} items={viewOf(WW)} L={WW.labels} q={wq} setQ={setWq} check={check} busy={busy} info={info} onOpen={setOpenId}
          patch={(id, v) => patchIn(WW, id, v)} del={del} wardrobes={wardrobes} onWardrobe={(id) => setUseW('wish', id)}
          onBought={(i) => { patchW(i.id, { status: 'own' }); setOpenId(i.id); setInfo(`「${i.name}」已经移进衣橱,确认一下它的分类吧。`); }}
          budget={prefs.budget || (prefs.profile || {}).shopBudget} setBudget={(v) => setPrefs({ budget: v })}
          plan={prefs.plan || null} setPlan={(v) => setPrefs({ plan: v })} rule={ruleOf(prefs.profile)}
          profile={prefs.profile} wid={WW.id} gapNeed={prefs.gapNeed} setGapNeed={(v) => setPrefs({ gapNeed: v })}
          onBoughtMany={(list) => { list.forEach((i) => patchW(i.id, { status: 'own' })); setInfo(`${list.length} 件已经移进衣橱,记得去衣橱确认一下分类。`); }} />
      )}

      {tab === 'settings' && (
        <GeneralSettings email={session.user.email} ext={ext} prefs={prefs} setPrefs={setPrefs} aiOn={aiOn} switchAi={switchAi}
          sec={gsSec} setSec={setGsSec} onRedoWelcome={() => setRedoWelcome(true)} onExtGuide={() => setExtOpen(true)} onTour={(t) => { setTour(t); if (t === 'all') setTab('wardrobe'); else setTab(t); }}
          pending={items.filter((i) => i.image && i.cutout_status == null).length}
          failed={items.filter((i) => i.cutout_status === 'failed').length}
          retryFailed={async () => {
            aiSkip.current.clear();
            for (const i of items.filter((x) => x.cutout_status === 'failed' && x.image)) await patch(i.id, { cutout_status: null });
            switchAi(true);
          }}
          onSignOut={signOut} onSwitch={switchAccount} />
      )}

      {organize && labels && (
        <div className="sheet-bg center detail-bg" onClick={() => setOrganize(false)}>
          <div className="sheet wide org-modal" role="dialog" aria-modal="true" aria-label={`修改${W.name}的分类`} onClick={(e) => e.stopPropagation()}>
            <button className="sheet-x" onClick={() => setOrganize(false)} aria-label="关闭" title="关闭(Esc)">✕</button>
            <div className="org-head">
              <h2>修改衣橱分类</h2>
            </div>
            {info && <p className="note ok">{info}</p>}
            <div className="org-name">
              <label className="meta" htmlFor="wname-in">衣橱名字</label>
              <input id="wname-in" key={W.id} className="h2in big" defaultValue={W.name} maxLength={20}
                onBlur={(e) => { const v = e.target.value.trim(); if (v && v !== W.name) renameWardrobe(W.id, v); }}
                onKeyDown={(e) => e.key === 'Enter' && e.target.blur()} />
              {W.main
                ? <p className="note">这是主衣橱:插件的右键菜单用它的分类。</p>
                : <button className="link danger" onClick={() => confirm(`删除「${W.name}」?衣服不会被删,只是这个衣橱和它的分类没了。`) && removeWardrobe(W.id)}>删除这个衣橱</button>}
              {viewAll.some((i) => i.hidden) && (
                <p className="note">
                  有 {viewAll.filter((i) => i.hidden).length} 件衣服没放进这个衣橱。
                  <button className="link" onClick={() => viewAll.filter((i) => i.hidden).forEach((i) => patchW(i.id, { hidden: false }))}>全部放回</button>
                </p>
              )}
            </div>
            <Settings key={W.id + JSON.stringify(L)} L={L} main={W.main} items={view} onSave={saveLabels} />
          </div>
        </div>
      )}

      {tour && (tour === 'all' || TOURS[tour]) && <Tour key={tour} steps={tour === 'all' ? TOUR_ALL : TOURS[tour]} prep={tourPrep}
        onClose={() => {
          if (tourOpened.current) { setOpenId(null); tourOpened.current = false; }
          setPrefs({ tours: tour === 'all' ? { ...(prefs.tours || {}), all: true, wardrobe: true, wish: true, outfit: true, shop: true, settings: true } : { ...(prefs.tours || {}), [tour]: true } });
          setTour(null);
        }} />}
      {camera && opened && <CameraShot onClose={() => setCamera(false)} onShot={(b) => { setCamera(false); addOwnPhoto(opened, b); }} />}
      {(extOpen || extAuto) && (
        <ExtGuide ext={ext} nick={(prefs.profile || {}).nick} onClose={(v) => {
          setExtOpen(false);
          // 「不再提醒」才永远不问;其它(先不用、先跳过、装好了)只是这次不再问,下次打开网站还没装就再问
          if (v === 'never') setPrefs({ extAsk: 'never' });
          else if (prefs.extAsk === 'never') setPrefs({ extAsk: null });
          setExtSkip(true); try { sessionStorage.setItem('wl_ext_skip', '1'); } catch {}
        }} />
      )}
      {recover && <NewPassword onDone={() => { setRecover(false); setMsg('新密码设好啦 🔑'); }} />}
      {prefsReady && (!prefs.profile || redoWelcome) && (
        <Welcome theme={prefs.theme} onTheme={(v) => setPrefs({ theme: v })} onDone={(profile, shop) => { setRedoWelcome(false); setPrefs({ profile: { ...(redoWelcome ? prefs.profile : {}), ...profile }, menuMode: shop || 'quick' }); }} />
      )}
      {opened && (
        <div className="sheet-bg center detail-bg" onClick={() => setOpenId(null)}>
          <div className="sheet detail" role="dialog" aria-modal="true" aria-label={opened.name} onClick={(e) => e.stopPropagation()}>
            <button className="sheet-x" onClick={() => setOpenId(null)} aria-label="关闭" title="关闭(Esc)">✕</button>
            <div className="dt-l">
            <div className="big-wrap">
              {pickImg || dotPv ? <img className="big" src={pickImg || dotPv} alt="" referrerPolicy="no-referrer" />
                : imgOf(opened) ? <img className={'big' + (isCut(opened) ? ' cut' : '')} src={imgOf(opened)} alt="" referrerPolicy="no-referrer" />
                : <div className="big none">{iconOf(L, opened.category) || '👕'}</div>}
              <ColorDots i={items.find((x) => x.id === opened.id) || opened} patch={patch} getToken={token} onPreview={setDotPv} />
            </div>
            <div className="cut-tools">
              {opened.attrs && opened.attrs.views && opened.attrs.views.flat && opened.attrs.views.model && (
                <div className="seg mini" role="group" aria-label="显示哪张图">
                  <button aria-pressed={!isCut(opened) && opened.image === opened.attrs.views.flat} onClick={() => patch(opened.id, { image: opened.attrs.views.flat, use_cutout: false })}>只有衣服</button>
                  <button aria-pressed={!isCut(opened) && opened.image === opened.attrs.views.model} onClick={() => patch(opened.id, { image: opened.attrs.views.model, use_cutout: false })}>模特穿着</button>
                </div>
              )}
              {opened.cutout && (
                <div className="seg mini" role="group" aria-label="显示哪张图">
                  <button aria-pressed={isCut(opened)} onClick={() => patch(opened.id, { use_cutout: true })}>只有衣服</button>
                  <button aria-pressed={!isCut(opened)} onClick={() => patch(opened.id, { use_cutout: false })}>原图</button>
                </div>
              )}
              {opened.image && (
                <button className="btn sm" disabled={cutBusy} onClick={() => recut(opened)}>{cutBusy ? 'AI 抠图中…' : opened.cutout ? '重新抠图' : 'AI 抠出衣服'}</button>
              )}
              {opened.cutout_status === 'failed' && !cutBusy && <span className="meta">上次没抠成功,可以换一张图试试</span>}
            </div>
            {(
              <div className="cut-pick">
                <p className="meta">图片:点一张先看看,再决定要不要用它来 AI 抠图(选没有模特的那张效果最好)。也可以点「＋」上传自己拍的照片,或者用摄像头现场拍。</p>
                <div className="of-row">
                  {[...new Set([...(opened.images || []), opened.image].filter(Boolean))].map((u) => (
                    <button key={u} className={'of-thumb' + (pickImg === u ? ' picked' : '')} disabled={cutBusy} onClick={() => setPickImg(pickImg === u ? null : u)} aria-label="先看看这张" aria-pressed={pickImg === u}>
                      <img src={u} alt="" referrerPolicy="no-referrer" onLoad={(e) => { const m = e.currentTarget; if (m.naturalWidth / m.naturalHeight > 1.5) m.parentElement.style.display = 'none'; }} />
                    </button>
                  ))}
                  <label className="of-thumb add-photo" title="上传自己拍的照片">
                    <span>＋</span><em>上传照片</em>
                    <input type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files[0]; e.target.value = ''; if (f) addOwnPhoto(opened, f); }} />
                  </label>
                  <button className="of-thumb add-photo" title="用摄像头现场拍" onClick={() => setCamera(true)}>
                    <span>📷</span><em>现场拍</em>
                  </button>
                </div>
                {photoBusy && <p className="meta">正在上传照片…</p>}
                {pickImg && (
                  <div className="pick-bar">
                    <button className="btn sm p" disabled={cutBusy} onClick={() => { recut(opened, [pickImg]); setPickImg(null); }}>✂️ 用这张 AI 抠图</button>
                    <button className="btn sm" onClick={() => { patch(opened.id, { image: pickImg, use_cutout: false }); setPickImg(null); }}>就用这张原图(不抠)</button>
                    <button className="link" onClick={() => setPickImg(null)}>取消</button>
                  </div>
                )}
              </div>
            )}
            </div>
            <div className="dt-r">
            {opened.demo && <p className="demo-note">✨ 这是一件<b>示例衣服</b>,给你练手用的:随便点、随便改都没关系。收藏第一件真的衣服后,它会自动消失。</p>}
            {info && tab === 'wish' && <p className="note ok" style={{ marginTop: 0 }}>{info}</p>}
            <div className="dh">
              <ClickText className="dh-brand" value={opened.brand} placeholder="品牌(点一下填写)" max={60} label="品牌" onSave={(v) => patch(opened.id, { brand: v || null })} />
              <ClickText className="dh-name" value={opened.name} placeholder="名字" label="名字" onSave={(v) => v && patch(opened.id, { name: v.slice(0, 200) })} />
              <div className="dh-price">
                <PriceClick i={opened} patch={patch} className="lg" />
                {(() => {
                  const diff = opened.price && opened.orig_price ? Math.round(((opened.price - opened.orig_price) / opened.orig_price) * 100) : 0;
                  return (
                    <span className="meta">
                      {diff !== 0 && <span className={diff < 0 ? 'down' : 'up'}>{diff < 0 ? '↓' : '↑'}{Math.abs(diff)}% </span>}
                      {diff !== 0 && `收藏时 ${money(opened.orig_price, opened.currency)} `}
                    </span>
                  );
                })()}
              </div>
              <div className="dh-row">
                <QtyEdit i={opened} patch={patch} />
              </div>
              {opened.status === 'want' && (
                <div className="dh-target">
                  <span className="meta">目标价 {SYM[opened.currency] || ''}</span>
                  <input key={opened.id + ':' + (opened.target_price || '')} type="number" min="0" step="any" defaultValue={opened.target_price || ''} aria-label="目标价" placeholder="60"
                    onBlur={(e) => { const v = e.target.value ? Number(e.target.value) : null; if (v !== (opened.target_price ? Number(opened.target_price) : null)) patch(opened.id, { target_price: v }); }}
                    onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} />
                  {hit(opened) ? <span className="pill">已到目标价</span> : <span className="meta">降到就提醒你</span>}
                </div>
              )}
              {opened.status === 'want' && (
                <div className="dh-target">
                  <span className="meta">优先级</span>
                  <div className="wl-prio" role="group" aria-label="优先级">
                    {PRIO.map(([v, t]) => <button key={v} aria-pressed={prioOf(opened) === v} onClick={() => patch(opened.id, { priority: v })}>{t}</button>)}
                  </div>
                  <input key={opened.id + 'n'} className="dh-note" defaultValue={opened.note || ''} maxLength={120} placeholder="备注" aria-label="备注"
                    onBlur={(e) => e.target.value !== (opened.note || '') && patch(opened.id, { note: e.target.value.trim() || null })}
                    onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} />
                </div>
              )}
              {opened.status === 'want' && (() => {
                const cur = (opened.attrs && opened.attrs.when) || null;
                const setW = (v) => patch(opened.id, { attrs: { ...(opened.attrs || {}), when: v } });
                const evs = upcomingEvents(new Date(), 400).filter((e, k, arr) => arr.findIndex((x) => x.id === e.id) === k).slice(0, 6);
                return (
                  <div className="dh-when">
                    <span className="meta">什么时候买</span>
                    <div className="dw-opts">
                      <button aria-pressed={!!cur && cur.kind === 'now'} onClick={() => setW(cur && cur.kind === 'now' ? null : { kind: 'now' })}>现在就买</button>
                      <select value={cur && cur.kind === 'event' ? cur.event : ''} onChange={(e) => e.target.value && setW({ kind: 'event', event: e.target.value })} className={cur && cur.kind === 'event' ? 'on' : ''} aria-label="等哪个大促">
                        <option value="">等大促…</option>
                        {evs.map((e) => <option key={e.id} value={e.id}>{e.name}({mdOf(e.date)})</option>)}
                      </select>
                      <input type="date" className={cur && cur.kind === 'date' ? 'on' : ''} value={cur && cur.kind === 'date' ? cur.date : ''} min={ymd(new Date())}
                        onChange={(e) => e.target.value && setW({ kind: 'date', date: e.target.value })} aria-label="选一天" />
                    </div>
                    {opened.attrs && opened.attrs.saleHint && EVENT_NAME[opened.attrs.saleHint.event] && <p className="dw-hint">官网在预告{EVENT_NAME[opened.attrs.saleHint.event]} 🔔</p>}
                  </div>
                );
              })()}
              <div className="dh-act">
                {opened.url && <a className="btn p" href={opened.url} target="_blank" rel="noreferrer">去官网看看 ↗</a>}
                <button className="btn danger-o" onClick={() => confirm(`删除「${opened.name}」?`) && (setOpenId(null), del(opened.id))}>删除这件</button>
              </div>
            </div>
            <SetList i={opened} items={items} onAdd={addFromSet} />
            <InfoCard i={items.find((x) => x.id === opened.id) || opened} patch={patch} />
            <Placement item={items.find((x) => x.id === opened.id) || opened} wardrobes={wardrobes} W={W} patchIn={patchIn} />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
