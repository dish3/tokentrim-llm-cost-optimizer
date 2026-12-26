create table reports (id uuid primary key default gen_random_uuid(), lines jsonb not null, created_at timestamptz default now());
create table leads (id bigint generated always as identity primary key, report_id uuid references reports,
  email text not null, company text, role text, spend_band text, wants_call text, created_at timestamptz default now());
create table usage (key text, day date default current_date, count int not null, primary key (key, day));
alter table reports enable row level security;
alter table leads enable row level security;
alter table usage enable row level security;

create function bump(k text, max int) returns boolean language sql as $$
  with u as (
    insert into usage (key, count) values (k, 1)
    on conflict (key, day) do update set count = usage.count + 1 returning count
  ) select count <= max from u;
$$;
revoke execute on function bump from public, anon, authenticated;
