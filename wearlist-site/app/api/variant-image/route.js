import { createClient } from '@supabase/supabase-js';
import { fetchPageImage } from '../../../lib/price';

// 网站用:某个颜色在官网上的图片还没记下来时,去这个颜色的链接读一下主图(只给登录用户用)
export const dynamic = 'force-dynamic';

export async function GET(req) {
  const token = (req.headers.get('authorization') || '').replace(/^Bearer /, '');
  if (!token) return Response.json({ error: '请先登录' }, { status: 401 });
  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
  const { data, error } = await db.auth.getUser(token);
  if (error || !data.user) return Response.json({ error: '登录已过期' }, { status: 401 });
  const url = new URL(req.url).searchParams.get('url');
  const r = url ? await fetchPageImage(url) : null;
  return r ? Response.json(r) : Response.json({ error: '没读到这个颜色的图片' }, { status: 404 });
}
