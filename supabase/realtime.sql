-- Tatami Arena — Supabase Realtime
--
-- Run this once in the Supabase SQL Editor after the API schema has been
-- created (`npm run db:setup`). The API keeps using the `postgres` role and
-- bypasses RLS; these policies only expose the tables the browser needs to
-- listen to for live updates.

-- 1. Publish the tables used by the admin site and public scoreboard.
do $$
declare
  table_name text;
begin
  foreach table_name in array array['matches', 'results', 'draws', 'events']
  loop
    if exists (
      select 1
      from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = table_name
    ) then
      continue;
    end if;

    execute format('alter publication supabase_realtime add table public.%I', table_name);
  end loop;
end $$;

-- 2. Read-only access for the anon key. Realtime respects RLS, so without
--    these policies the channel subscribes but never receives row events.
alter table public.matches enable row level security;
alter table public.results enable row level security;
alter table public.draws enable row level security;
alter table public.events enable row level security;

drop policy if exists "tatami public read matches" on public.matches;
create policy "tatami public read matches"
  on public.matches for select to anon, authenticated using (true);

drop policy if exists "tatami public read results" on public.results;
create policy "tatami public read results"
  on public.results for select to anon, authenticated using (true);

drop policy if exists "tatami public read draws" on public.draws;
create policy "tatami public read draws"
  on public.draws for select to anon, authenticated using (true);

drop policy if exists "tatami public read events" on public.events;
create policy "tatami public read events"
  on public.events for select to anon, authenticated using (true);

grant select on public.matches, public.results, public.draws, public.events
  to anon, authenticated;
