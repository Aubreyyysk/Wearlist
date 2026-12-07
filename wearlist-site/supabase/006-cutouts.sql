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

notify pgrst, 'reload schema';
