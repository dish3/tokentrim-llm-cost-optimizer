create table if not exists reports (id uuid primary key default gen_random_uuid(), lines jsonb not null, created_at timestamptz default now());
create table if not exists leads (id bigint generated always as identity primary key, report_id uuid references reports,
  email text not null, company text, role text, spend_band text, wants_call text, created_at timestamptz default now());
create table if not exists usage (key text, day date default current_date, count int not null, primary key (key, day));
create table if not exists budget_usage (
  key text,
  day date default current_date,
  microusd int not null default 0 check (microusd >= 0),
  primary key (key, day)
);
alter table reports enable row level security;
alter table leads enable row level security;
alter table usage enable row level security;
alter table budget_usage enable row level security;

create or replace function public.bump(k text, max int) returns boolean language sql as $$
  with u as (
    insert into public.usage (key, count) values (k, 1)
    on conflict (key, day) do update set count = public.usage.count + 1 returning count
  ) select coalesce((select count <= max from u), false);
$$;
revoke all on function public.bump(text, int) from public, anon, authenticated;
grant execute on function public.bump(text, int) to service_role;

create or replace function public.reserve_budget(k text, amount int, cap int) returns boolean language sql as $$
  with u as (
    insert into public.budget_usage (key, day, microusd)
    select k, current_date, amount
    where amount > 0 and amount <= cap
    on conflict (key, day) do update
      set microusd = public.budget_usage.microusd + excluded.microusd
      where public.budget_usage.microusd + excluded.microusd <= cap
    returning true
  ) select exists(select 1 from u);
$$;
revoke all on function public.reserve_budget(text, int, int) from public, anon, authenticated;
grant execute on function public.reserve_budget(text, int, int) to service_role;

create or replace function public.reconcile_budget(k text, delta int) returns int language sql as $$
  update public.budget_usage
  set microusd = greatest(0, microusd + delta)
  where key = k and day = current_date
  returning microusd;
$$;
revoke all on function public.reconcile_budget(text, int) from public, anon, authenticated;
grant execute on function public.reconcile_budget(text, int) to service_role;
