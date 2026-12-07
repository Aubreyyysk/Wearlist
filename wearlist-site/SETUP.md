# Wearlist 网站:本地运行与上线

## 一、先在自己电脑上跑起来
1. 安装 Node.js(nodejs.org,选 LTS 版本)。
2. 注册 supabase.com,新建一个项目。
3. 在 Supabase 左侧打开 **SQL Editor**,把 `supabase/schema.sql` 全部粘贴进去运行。
4. 设置 Google 登录:
   - 打开 Google Cloud Console,新建项目 → “API 和服务” → “凭据” → 创建 **OAuth 客户端 ID**(类型选“Web 应用”)。
   - “已获授权的重定向 URI”填:`https://你的项目ID.supabase.co/auth/v1/callback`(在 Supabase 的 Authentication → Providers → Google 页面里能看到这个地址)。
   - 把得到的 Client ID 和 Client Secret 填到 Supabase 的 Authentication → Providers → Google,并打开开关。
   - Supabase 的 Authentication → URL Configuration:Site URL 填 `http://localhost:3000`,Redirect URLs 也加上 `http://localhost:3000`。
5. 把 `.env.local.example` 复制为 `.env.local`,填入 Supabase 的三个值(Project Settings → API 里:Project URL、anon key、service_role key)。
6. 在本文件夹打开终端,运行:
   ```
   npm install
   npm run dev
   ```
7. 浏览器打开 http://localhost:3000,点“用 Google 账号登录”。

## 二、连接插件
1. 安装 v0.4.0 的 Wearlist 插件(覆盖旧文件夹后点刷新)。
2. 在 http://localhost:3000 登录。页面顶部显示“插件已连接”就成功了(只在你登录后自动完成一次)。
3. 去任意服装官网,在衣服图片上右键 → Wearlist → 收藏为想买;点插件图标会回到你的网站。

## 三、上线(得到一个所有设备都能打开的网址)
1. 注册 vercel.com,把本文件夹上传到 GitHub 后在 Vercel 里导入,或在本文件夹运行 `npx vercel`。
2. 在 Vercel 项目设置里添加和 `.env.local` 一样的三个环境变量,再加第四个 `CRON_SECRET`(随便一串长的字母数字,用于每天自动检查价格,只有 Vercel 自己知道)。
   - `vercel.json` 里设置了每天自动检查一次价格(美国中部时间早上 8 点左右)。
3. 部署后会得到网址(比如 `https://wearlist-xxx.vercel.app`)。
4. 回到 Supabase 的 URL Configuration,把这个网址加到 Site URL 和 Redirect URLs。
5. 修改插件里的两处网址:`config.js` 里的 `WL_SITE`,以及 `manifest.json` 里两处 `http://localhost:3000/*`,改成新网址;然后在 chrome://extensions 点刷新。

## 价格读取与追踪(v0.5.0 起)
- 收藏时:插件先在页面里读价格;服务器再打开商品链接读一次(读网页里的标准商品数据 / 价格标签 / Shopify 接口),读到就以服务器为准。
- 追踪:“降价提醒”里的“立即检查价格”按钮,或上线后每天自动检查。价格变化会记在 `price_history` 表,衣服卡片上显示涨跌、历史最低和走势。
- 有些大牌官网会拦截服务器访问,这类衣服只能用收藏时插件读到的价格。
- 以前运行过旧版 `schema.sql` 的数据库,要在 SQL Editor 里再运行一次 `supabase/002-price-tracking.sql`。

## 自定义分类(v0.8.0 起)
- 网站的“分类设置”里可以自己改季节和品类(改名、新增、删除、调顺序,或一键切换成“春夏 / 秋冬”)。改名和合并会自动更新已有的衣服。
- 插件的右键菜单按这些标签生成,网站一保存就同步;插件每 15 分钟也会从网站拉一次最新标签。
- 以前的数据库需要运行 `supabase/004-custom-labels.sql`(`003-seasons.sql` 已不需要)。

## 还没做的
- 降价时发邮件/手机通知(现在只在网站里显示“已达目标”)。
