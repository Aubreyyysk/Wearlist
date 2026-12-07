-- 件数:同一件衣服想要 / 拥有好几件(整段运行一次,可以重复运行)
alter table items add column if not exists qty int not null default 1;
alter table items drop constraint if exists items_qty_range;
alter table items add constraint items_qty_range check (qty between 1 and 99);
notify pgrst, 'reload schema';
