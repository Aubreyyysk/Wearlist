-- 多个衣橱(整段运行一次)
-- 每个人可以有好几个衣橱,每个衣橱有自己的名字和一套分类。
-- 第一个衣橱(主衣橱)还是用 items 的 season / category 两列,和右键菜单对应;
-- 其它衣橱里的分类存在 items.tags 里,格式:{ "衣橱id": { "season": "...", "category": "...", "hidden": true/false } }
alter table user_settings add column if not exists wardrobes jsonb not null default '[]'::jsonb;
alter table items add column if not exists tags jsonb not null default '{}'::jsonb;
notify pgrst, 'reload schema';
