import { createClient } from '@supabase/supabase-js';

// 图片代理:网页里的 AI 抠图要读取别的网站的商品图,浏览器出于安全不允许直接读,所以由服务器转一下。
// 只给登录用户用;不访问本机/内网地址;只转图片;最大 10MB。
export const dynamic = 'force-dynamic';

const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0.0.0 Safari/537.36';
const bad = (h) => /^(localhost|0\.0\.0\.0|\[?::1\]?)$/i.test(h) || /^(127|10)\./.test(h) || /^192\.168\./.test(h) ||
  /^169\.254\./.test(h) || /^172\.(1[6-9]|2\d|3[01])\./.test(h) || h.endsWith('.local');

export async function GET(req) {
  const token = (req.headers.get('authorization') || '').replace(/^Bearer /, '');
  if (!token) return new Response('请先登录', { status: 401 });
  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
  const { data, error } = await db.auth.getUser(token);
  if (error || !data.user) return new Response('登录已过期', { status: 401 });

  let u;
  try { u = new URL(new URL(req.url).searchParams.get('url')); } catch { return new Response('网址不对', { status: 400 }); }
  if (!/^https?:$/.test(u.protocol) || bad(u.hostname)) return new Response('不能访问这个地址', { status: 400 });

  try {
    const r = await fetch(u, {
      headers: { 'user-agent': UA, accept: 'image/avif,image/webp,image/*,*/*;q=0.8', referer: u.origin + '/' },
      redirect: 'follow', cache: 'no-store', signal: AbortSignal.timeout(10000),
    });
    const type = r.headers.get('content-type') || '';
    if (!r.ok || !type.startsWith('image/')) return new Response('读不到图片', { status: 502 });
    const buf = await r.arrayBuffer();
    if (buf.byteLength > 10 * 1024 * 1024) return new Response('图片太大', { status: 413 });
    return new Response(buf, { headers: { 'content-type': type, 'cache-control': 'private, max-age=3600' } });
  } catch {
    return new Response('读不到图片', { status: 502 });
  }
}
