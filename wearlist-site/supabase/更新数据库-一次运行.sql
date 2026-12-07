-- 一次性更新:把 006 到 011 合在一起。整段复制到 Supabase SQL Editor,点 Run 运行一次就好。
-- 可以重复运行,不会出错,也不会删掉你的衣服。

-- ===== 006-cutouts.sql =====
-- AI 抠图和拍照添加需要的设置(整段运行一次)
-- 1) 衣服多存几样东西:商品的所有图片、抠好的图、抠图状态、是否用抠好的图显示
alter table items add column if not exists images text[];
alter table items add column if not exists cutout text;
alter table items add column if not exists cutout_status text;          -- 空=还没处理,done=抠好了,failed=没抠成功
alter table items add column if not exists use_cutout boolean not null default true;

-- 2) 存图片的地方(公开读取;每个人只能上传、修改、删除自己文件夹里的图片)
insert into storage.buckets (id, name, public) values ('wardrobe', 'wardrobe', true)
  on conflict (id) do nothing;
drop policy if exists "wardrobe 读自己的图" on storage.objects;
drop policy if exists "wardrobe 上传自己的图" on storage.objects;
drop policy if exists "wardrobe 改自己的图" on storage.objects;
drop policy if exists "wardrobe 删自己的图" on storage.objects;
create policy "wardrobe 读自己的图" on storage.objects for select to authenticated
  using (bucket_id = 'wardrobe' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "wardrobe 上传自己的图" on storage.objects for insert to authenticated
  with check (bucket_id = 'wardrobe' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "wardrobe 改自己的图" on storage.objects for update to authenticated
  using (bucket_id = 'wardrobe' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "wardrobe 删自己的图" on storage.objects for delete to authenticated
  using (bucket_id = 'wardrobe' and (storage.foldername(name))[1] = auth.uid()::text);


-- ===== 007-wardrobes.sql =====
-- 多个衣橱(整段运行一次)
-- 每个人可以有好几个衣橱,每个衣橱有自己的名字和一套分类。
-- 第一个衣橱(主衣橱)还是用 items 的 season / category 两列,和右键菜单对应;
-- 其它衣橱里的分类存在 items.tags 里,格式:{ "衣橱id": { "season": "...", "category": "...", "hidden": true/false } }
alter table user_settings add column if not exists wardrobes jsonb not null default '[]'::jsonb;
alter table items add column if not exists tags jsonb not null default '{}'::jsonb;

-- ===== 008-wishlist.sql =====
-- 心愿单:优先级和备注(整段运行一次)
alter table items add column if not exists priority text;   -- must=必买 / want=想要 / maybe=再看看
alter table items add column if not exists note text;       -- 备注,比如“等黑五”

-- ===== 009-duplicates.sql =====
-- 重复收藏:记下“这是再添加的”是哪一件的重复(整段运行一次)
alter table items add column if not exists dup_of uuid references items(id) on delete set null;

-- ===== 010-prefs.sql =====
-- 通用设置(主题、墙面颜色、语言),跟着账号走(整段运行一次)
alter table user_settings add column if not exists prefs jsonb not null default '{}'::jsonb;

-- ===== 011-attrs.sql =====
-- 衣服资料卡:颜色、材质、厚薄、版型、风格(整段运行一次)
-- 格式:{ "color": "驼色", "material": "羊毛", "warmth": "厚", "fit": "宽松", "style": "通勤", "auto": ["material","warmth"] }
-- auto 里记的是自动识别的项(用户改过的就不在里面)
alter table items add column if not exists attrs jsonb not null default '{}'::jsonb;

notify pgrst, 'reload schema';
