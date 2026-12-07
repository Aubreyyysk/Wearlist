-- 重复收藏:记下“这是再添加的”是哪一件的重复(整段运行一次)
alter table items add column if not exists dup_of uuid references items(id) on delete set null;
notify pgrst, 'reload schema';
