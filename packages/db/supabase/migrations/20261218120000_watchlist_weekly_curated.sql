-- Weekly curated lists for the watchlist's Curated tab.
-- One weekly API cron (Sunday 21:00 Perth) writes a snapshot per list, media
-- type and (for "New on your services") streaming service. Members only read.

create table if not exists public.watchlist_weekly_entries (
  week_of date not null,
  list_key text not null check (
    list_key in (
      'most_watched',
      'most_added',
      'upcoming',
      'rising',
      'new_on_services',
      'top_rated',
      'hidden_gems',
      'family_picks'
    )
  ),
  media_type text not null check (media_type in ('movie', 'tv')),
  -- 0 for lists that are the same for everyone; a TMDB provider id otherwise.
  provider_id integer not null default 0 check (provider_id >= 0),
  rank smallint not null check (rank between 1 and 50),
  tmdb_id integer not null check (tmdb_id > 0),
  title text not null check (char_length(trim(title)) > 0),
  year integer,
  poster_path text,
  -- AU certificate when TMDB has one (G, PG, M, MA 15+, R 18+).
  content_rating text,
  prev_rank smallint,
  source text not null check (source in ('kinexus', 'tmdb')),
  signal numeric,
  created_at timestamptz not null default now(),
  primary key (week_of, list_key, media_type, provider_id, rank)
);

create index if not exists watchlist_weekly_entries_latest_idx
  on public.watchlist_weekly_entries (list_key, media_type, provider_id, week_of desc);

create table if not exists public.watchlist_weekly_runs (
  week_of date primary key,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  status text not null default 'running' check (status in ('running', 'ok', 'partial', 'failed')),
  detail jsonb
);

alter table public.watchlist_weekly_entries enable row level security;
alter table public.watchlist_weekly_runs enable row level security;

grant select on table public.watchlist_weekly_entries to authenticated;

drop policy if exists watchlist_weekly_entries_select on public.watchlist_weekly_entries;
create policy watchlist_weekly_entries_select on public.watchlist_weekly_entries
  for select to authenticated
  using (true);

-- Writes and the run log are service role only (no policies).
