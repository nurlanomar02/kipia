-- КИПиА: общий журнал по приборам. Выполнить один раз: Supabase → SQL Editor → вставить → Run.

-- Записи журнала (неисправности, осмотры, ремонты)
create table if not exists public.kip_log (
  id         bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  device_id  text not null check (char_length(device_id) between 1 and 32),
  kind       text not null check (char_length(kind) between 1 and 40),
  text       text not null default '' check (char_length(text) <= 1000),
  who        text not null default '' check (char_length(who) <= 80),
  client_id  text not null unique check (char_length(client_id) <= 64)  -- защита от двойной отправки
);
create index if not exists kip_log_device_idx on public.kip_log (device_id, created_at desc);

-- Открытия карточек (статистика пилота: сканируют ли QR)
create table if not exists public.kip_view (
  id         bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  device_id  text not null check (char_length(device_id) between 1 and 32)
);
create index if not exists kip_view_time_idx on public.kip_view (created_at desc);

-- Доступ из справочника: читать и добавлять можно, менять и удалять — нельзя
alter table public.kip_log  enable row level security;
alter table public.kip_view enable row level security;

drop policy if exists "kip_log read"    on public.kip_log;
drop policy if exists "kip_log insert"  on public.kip_log;
drop policy if exists "kip_view read"   on public.kip_view;
drop policy if exists "kip_view insert" on public.kip_view;
create policy "kip_log read"    on public.kip_log  for select to anon, authenticated using (true);
create policy "kip_log insert"  on public.kip_log  for insert to anon, authenticated with check (true);
create policy "kip_view read"   on public.kip_view for select to anon, authenticated using (true);
create policy "kip_view insert" on public.kip_view for insert to anon, authenticated with check (true);

grant select, insert on public.kip_log, public.kip_view to anon, authenticated;
