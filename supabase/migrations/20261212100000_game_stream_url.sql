-- Optional link where fans can watch a game online.
alter table public.games
  add column stream_url text check (stream_url is null or (stream_url ~* '^https://[^\s]+$' and length(stream_url) <= 500));
