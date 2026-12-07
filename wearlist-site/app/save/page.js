'use client';
// 「收藏按钮」书签打开的小窗口:书签在商品页读到名字、价格、图片,传到这里(放在网址 # 后面),
// 用户点「想买 / 已拥有」就存进 Wearlist。不用装插件,Safari / Edge / Chrome 都能用。
import { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';

const SYM = { USD: '$', CNY: '¥', RMB: '¥', JPY: '¥', EUR: '€', GBP: '£', CAD: 'C$', AUD: 'A$', HKD: 'HK$', KRW: '₩' };
const rand = () => Array.from(crypto.getRandomValues(new Uint8Array(24))).map((b) => b.toString(16).padStart(2, '0')).join('');

export default function SavePage() {
  const [d, setD] = useState(null);
  const [session, setSession] = useState(undefined);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    try {
      const raw = decodeURIComponent(window.location.hash.slice(1));
      const v = raw ? JSON.parse(raw) : null;
      if (v && v.url) { setD(v); setName(v.name || ''); }
    } catch { /* 网址里的数据坏了 */ }
    supabase.auth.getSession().then(({ data }) => setSession(data.session || null));
  }, []);

  const save = async (status) => {
    setBusy(true); setErr('');
    try {
      // 用和插件一样的密钥,走同一个收藏接口(自动认品类、读价格、记颜色)
      let { data: k } = await supabase.from('ext_keys').select('key').maybeSingle();
      if (!k) { const key = rand(); const r = await supabase.from('ext_keys').insert({ key }); if (r.error) throw new Error(r.error.message); k = { key }; }
      const res = await fetch('/api/items', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-wearlist-key': k.key },
        body: JSON.stringify({ ...d, name: name.trim() || d.name, status }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error || '保存失败');
      setDone({ status, category: j.category });
      // 告诉已经打开的 Wearlist 网页:有新衣服了(不用刷新就会出现)
      try { const bc = new BroadcastChannel('wearlist'); bc.postMessage({ type: 'item-added' }); bc.close(); } catch {}
      setTimeout(() => { try { window.close(); } catch {} }, 2500);
    } catch (e) {
      setErr(e.message || String(e));
    } finally { setBusy(false); }
  };

  const openSite = () => { try { if (window.opener) { window.opener.open(window.location.origin, '_blank'); window.close(); return; } } catch {} window.location.href = '/'; };

  return (
    <div className="sv">
      <div className="sv-top"><span className="sv-mark">WEARLIST</span><span className="meta">收藏按钮</span></div>
      {!d ? (
        <p className="sv-p">没读到这件衣服的信息 🥲 请在服装官网的<b>商品页</b>上,点书签栏里的「♡ 收藏到 Wearlist」。</p>
      ) : session === undefined ? (
        <p className="sv-p">稍等一下…</p>
      ) : !session ? (
        <>
          <p className="sv-p">还没登录 Wearlist 呢~ 先在浏览器里打开 Wearlist 登录一次,再回来点收藏按钮就好 💛</p>
          <button className="btn p sv-btn" onClick={openSite}>去登录 Wearlist</button>
        </>
      ) : done ? (
        <div className="sv-done">
          <div className="sv-emoji">🎉</div>
          <p className="sv-p"><b>收藏好啦!</b> 已经放进{done.status === 'own' ? '衣橱' : '购物计划'}{done.category ? `,分到了「${done.category}」` : ''}。</p>
          <p className="meta">这个小窗口马上会自己关掉~</p>
          <button className="btn sv-btn" onClick={openSite}>在 Wearlist 里看看</button>
        </div>
      ) : (
        <>
          <div className="sv-card">
            <div className="sv-img">{d.image ? <img src={d.image} alt="" referrerPolicy="no-referrer" /> : <span>👕</span>}</div>
            <div className="sv-info">
              {d.brand && <div className="sv-brand">{d.brand}</div>}
              <textarea value={name} onChange={(e) => setName(e.target.value)} rows={3} maxLength={200} aria-label="名字" />
              <div className="sv-price">{d.price ? `${SYM[(d.currency || '').toUpperCase()] || (d.currency ? d.currency + ' ' : '')}${d.price}` : '价格稍后自动读取'}</div>
            </div>
          </div>
          <p className="meta sv-tip">先在官网选好颜色和尺码再点收藏,会记得更准哦~</p>
          <div className="sv-act">
            <button className="btn p sv-btn" disabled={busy} onClick={() => save('want')}>♡ 想买(放进购物计划)</button>
            <button className="btn sv-btn" disabled={busy} onClick={() => save('own')}>✓ 已经有了(放进衣橱)</button>
          </div>
          {busy && <p className="meta">正在收藏…</p>}
          {err && <p className="sv-err">{err}</p>}
        </>
      )}
    </div>
  );
}
