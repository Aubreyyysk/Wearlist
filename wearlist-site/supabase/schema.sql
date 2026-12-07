-- 新数据库:在 Supabase 的 SQL Editor 里整段运行一次(已包含价格追踪)
-- 如果以前运行过旧版 schema.sql,只需要按顺序运行 002-price-tracking.sql、004-custom-labels.sql、005-outfits.sql、006-cutouts.sql、007-wardrobes.sql、008-wishlist.sql、009-duplicates.sql、010-prefs.sql、011-attrs.sql、012-qty.sql、013-templates.sql
create table items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null,
  brand text,
  image text,
  url text,
  price numeric,
  orig_price numeric,
  target_price numeric,
  currency text,
  checked_at timestamptz,
  season text,    -- 季节和品类的选项由用户在网站“分类设置”里自定义
  category text,
  images text[],          -- 商品页的所有图片
  cutout text,            -- AI 抠好的图(只有衣服)
  cutout_status text,
  use_cutout boolean not null default true,
  tags jsonb not null default '{}'::jsonb,   -- 在其它衣橱里的分类
  priority text,          -- 心愿单优先级:must / want / maybe
  note text,              -- 心愿单备注
  dup_of uuid references items(id) on delete set null,  -- 明知已经有了还要再添加时,记下是哪一件的重复
  attrs jsonb not null default '{}'::jsonb,  -- 资料卡:颜色、材质、厚薄、版型、风格
  qty int not null default 1 check (qty between 1 and 99),  -- 件数
  status text not null default 'want' check (status in ('want','own')),
  created_at timestamptz not null default now()
);
alter table items enable row level security;
create policy "只能操作自己的衣服" on items for all
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- 插件用的专属密钥(每个用户一把)
create table ext_keys (
  user_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  key text unique not null
);
alter table ext_keys enable row level security;
create policy "读自己的密钥" on ext_keys for select using (auth.uid() = user_id);
create policy "创建自己的密钥" on ext_keys for insert with check (auth.uid() = user_id);

-- 价格历史(服务器每次读到新价格就记一条)
create table price_history (
  id bigint generated always as identity primary key,
  item_id uuid not null references items(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  price numeric not null,
  checked_at timestamptz not null default now()
);
create index price_history_item on price_history(item_id, checked_at);
alter table price_history enable row level security;
create policy "读自己的价格记录" on price_history for select using (auth.uid() = user_id);

-- 每个用户自己的分类设置
create table user_settings (
  user_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  labels jsonb not null,                       -- 主衣橱的分类(右键菜单用它)
  wardrobes jsonb not null default '[]'::jsonb, -- 所有衣橱:名字、顺序、其它衣橱的分类
  prefs jsonb not null default '{}'::jsonb,     -- 通用设置:主题、墙面颜色、语言
  updated_at timestamptz not null default now()
);
alter table user_settings enable row level security;
create policy "读写自己的设置" on user_settings for all
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- 搭配
create table outfits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text,
  item_ids uuid[] not null default '{}',
  created_at timestamptz not null default now()
);
alter table outfits enable row level security;
create policy "只能操作自己的搭配" on outfits for all
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- 商店的衣橱模板:见 013-templates.sql(新数据库也要运行)

-- 图片存储:见 006-cutouts.sql 第 2 部分(新数据库也要运行那一段)

notify pgrst, 'reload schema';
