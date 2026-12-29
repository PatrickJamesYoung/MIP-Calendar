-- Combined MIP website: editable pages, updates (posts), and redirects.
--
-- ADDITIVE ONLY. Creates three new tables, three functions, and their
-- triggers and policies. It does not alter or drop anything that exists.
-- Safe to run twice (every statement is "if not exists" / "or replace").
--
-- Why these tables:
--   * site_pages holds every editable page that moves over from
--     Squarespace (About, Know Your Rights, …) and every Updates post.
--     One row per address.
--   * A page can be published while an editor works on changes. The
--     live copy is title/body_html; unpublished changes sit in
--     draft_title/draft_body_html until someone presses Publish. The
--     public never sees the draft columns (see the view at the bottom).
--   * site_page_versions is append-only history, written by a trigger on
--     every save, so any earlier version can be restored.
--   * site_redirects maps old addresses to new ones (or marks them gone).
--     Changing a published page's slug adds a redirect automatically, so
--     an editor cannot break an inbound link by renaming a page.
--
-- Prefixed site_* to sit beside events, gear_*, wiki_*, daybook_* in the
-- shared Supabase project. Reuses is_admin() from 0001_initial_schema.sql.

-- ============================================================
-- site_pages
-- ============================================================

create table if not exists site_pages (
  id uuid primary key default gen_random_uuid(),

  -- 'page' is served at /<slug>; 'update' is served at /updates/<slug>.
  kind text not null default 'page',
  slug text not null,

  -- Live copy (what the public sees once status = 'published').
  title text not null,
  body_html text not null default '',

  -- Unpublished changes. Null means "no pending changes".
  draft_title text,
  draft_body_html text,

  status text not null default 'draft',

  -- Short description shown in lists, and used as the search-result
  -- description when seo_description is empty.
  summary text,

  -- Search and sharing. Empty values fall back to title and summary.
  seo_title text,
  seo_description text,

  -- Lead image. Alt text is required whenever an image is set.
  hero_image_url text,
  hero_image_alt text,

  -- Updates only: the date shown on the post and used for ordering.
  -- For pages this is the first-published time.
  published_at timestamptz,

  -- Keep out of search engines and the sitemap (for example, thank-you pages).
  noindex boolean not null default false,

  created_by uuid references auth.users(id) on delete set null,
  updated_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  search_tsv tsvector generated always as (
    setweight(to_tsvector('english', coalesce(title, '')), 'A') ||
    setweight(to_tsvector('english', coalesce(summary, '')), 'B') ||
    setweight(
      to_tsvector('english', regexp_replace(coalesce(body_html, ''), '<[^>]+>', ' ', 'g')),
      'C'
    )
  ) stored,

  constraint site_pages_kind_check check (kind in ('page', 'update')),
  constraint site_pages_status_check check (status in ('draft', 'published', 'archived')),
  constraint site_pages_slug_format check (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  constraint site_pages_slug_len check (char_length(slug) between 1 and 120),
  constraint site_pages_title_len check (char_length(title) between 1 and 200),
  constraint site_pages_seo_title_len check (seo_title is null or char_length(seo_title) <= 70),
  constraint site_pages_seo_description_len
    check (seo_description is null or char_length(seo_description) <= 200),
  constraint site_pages_hero_alt_required
    check (hero_image_url is null or char_length(coalesce(hero_image_alt, '')) > 0),
  constraint site_pages_published_has_date
    check (status <> 'published' or published_at is not null),
  constraint site_pages_kind_slug_unique unique (kind, slug)
);

create index if not exists site_pages_public_idx
  on site_pages (kind, status, published_at desc);

create index if not exists site_pages_search_tsv_idx
  on site_pages using gin (search_tsv);

comment on table site_pages is
  'Combined MIP website: editable pages and Updates posts. One row per address. History in site_page_versions.';

-- ============================================================
-- site_page_versions: append-only history
-- ============================================================

create table if not exists site_page_versions (
  id uuid primary key default gen_random_uuid(),
  page_id uuid not null references site_pages(id) on delete cascade,
  version int not null,
  slug text not null,
  title text not null,
  body_html text not null,
  draft_title text,
  draft_body_html text,
  status text not null,
  summary text,
  seo_title text,
  seo_description text,
  hero_image_url text,
  hero_image_alt text,
  edited_by uuid references auth.users(id) on delete set null,
  edited_by_email text,
  created_at timestamptz not null default now(),
  unique (page_id, version)
);

create index if not exists site_page_versions_page_idx
  on site_page_versions (page_id, version desc);

comment on table site_page_versions is
  'Combined MIP website: every save of a site_pages row, oldest to newest. Written only by trigger.';

-- ============================================================
-- site_redirects
-- ============================================================

create table if not exists site_redirects (
  id uuid primary key default gen_random_uuid(),

  -- Path on this site, starting with "/", lower case, no trailing slash,
  -- no query string. Example: /borrow-gear
  from_path text not null unique,

  -- Where it goes: a path on this site or a full https URL. Null only
  -- when status_code = 410 (the page is gone on purpose).
  to_path text,

  -- 301 = moved for good; 410 = removed on purpose.
  status_code int not null default 301,

  -- 'manual' was entered by a person or the migration; 'slug-change' was
  -- added by the trigger below.
  source text not null default 'manual',
  note text,

  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint site_redirects_from_format
    check (from_path ~ '^/[a-z0-9/_.~%-]*$' and from_path !~ '.+/$'),
  constraint site_redirects_status_check check (status_code in (301, 410)),
  constraint site_redirects_target_check check (
    (status_code = 410 and to_path is null) or
    (status_code = 301 and to_path is not null and
      (to_path ~ '^/' or to_path ~ '^https://'))
  ),
  constraint site_redirects_not_self check (to_path is null or to_path <> from_path),
  constraint site_redirects_source_check check (source in ('manual', 'slug-change'))
);

comment on table site_redirects is
  'Combined MIP website: old address -> new address (301) or gone (410). Read on every unmatched request.';

-- ============================================================
-- Helper: public path of a page
-- ============================================================

create or replace function site_page_path(p_kind text, p_slug text)
returns text
language sql
immutable
as $$
  select case when p_kind = 'update' then '/updates/' || p_slug else '/' || p_slug end;
$$;

-- ============================================================
-- Trigger 1 (before write): timestamps and first-publish date
-- ============================================================

create or replace function site_pages_before_write()
returns trigger
language plpgsql
as $$
begin
  if tg_op = 'UPDATE' then
    new.updated_at := now();
  end if;
  if new.status = 'published' and new.published_at is null then
    new.published_at := now();
  end if;
  return new;
end;
$$;

drop trigger if exists site_pages_before_write on site_pages;
create trigger site_pages_before_write
  before insert or update on site_pages
  for each row execute function site_pages_before_write();

-- ============================================================
-- Trigger 2 (after write): history, and a redirect when a page that has
-- been public changes address
-- ============================================================

create or replace function site_pages_after_write()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  next_version int;
  actor_email text;
  old_path text;
  new_path text;
begin
  select coalesce(max(version), 0) + 1
    into next_version
    from site_page_versions
   where page_id = new.id;

  select email into actor_email from admins where user_id = new.updated_by;

  insert into site_page_versions
    (page_id, version, slug, title, body_html, draft_title, draft_body_html,
     status, summary, seo_title, seo_description, hero_image_url,
     hero_image_alt, edited_by, edited_by_email)
  values
    (new.id, next_version, new.slug, new.title, new.body_html, new.draft_title,
     new.draft_body_html, new.status, new.summary, new.seo_title,
     new.seo_description, new.hero_image_url, new.hero_image_alt,
     new.updated_by, actor_email);

  if tg_op = 'UPDATE'
     and old.published_at is not null
     and (old.slug <> new.slug or old.kind <> new.kind) then
    old_path := site_page_path(old.kind, old.slug);
    new_path := site_page_path(new.kind, new.slug);

    -- Anything that pointed at the old address now points at the new one,
    -- so a rename never creates a two-step redirect.
    update site_redirects
       set to_path = new_path, updated_at = now()
     where to_path = old_path and from_path <> new_path;

    -- The new address must not itself be redirected somewhere else.
    delete from site_redirects where from_path = new_path;

    insert into site_redirects (from_path, to_path, status_code, source, note, created_by)
    values (old_path, new_path, 301, 'slug-change',
            'Added automatically when the page address changed', new.updated_by)
    on conflict (from_path) do update
      set to_path = excluded.to_path,
          status_code = 301,
          source = 'slug-change',
          updated_at = now();
  end if;

  return new;
end;
$$;

drop trigger if exists site_pages_after_write on site_pages;
create trigger site_pages_after_write
  after insert or update on site_pages
  for each row execute function site_pages_after_write();

-- ============================================================
-- Row-level security
-- ============================================================

alter table site_pages enable row level security;
alter table site_page_versions enable row level security;
alter table site_redirects enable row level security;

-- Admins can do everything. Nobody else can touch the tables directly.
drop policy if exists site_pages_admin_all on site_pages;
create policy site_pages_admin_all on site_pages
  for all using (is_admin()) with check (is_admin());

drop policy if exists site_page_versions_admin_read on site_page_versions;
create policy site_page_versions_admin_read on site_page_versions
  for select using (is_admin());

drop policy if exists site_redirects_admin_all on site_redirects;
create policy site_redirects_admin_all on site_redirects
  for all using (is_admin()) with check (is_admin());

-- Redirects hold nothing private, and the site reads them for every
-- visitor, so anyone may read them.
drop policy if exists site_redirects_public_read on site_redirects;
create policy site_redirects_public_read on site_redirects
  for select using (true);

-- ============================================================
-- Public view: published pages, without the draft columns
-- ============================================================
-- Visitors read this view, never the table, so unpublished text cannot
-- leak even if a query asks for every column. The view runs with its
-- owner's rights (the default), which is what lets anonymous visitors
-- read through it while the table itself stays admin-only.

create or replace view site_pages_public as
  select id, kind, slug, title, body_html, summary, seo_title,
         seo_description, hero_image_url, hero_image_alt, published_at,
         updated_at, noindex
    from site_pages
   where status = 'published';

-- Supabase grants every right on new objects to visitors by default.
-- Because this view runs with its owner's rights, leaving that in place
-- would let a visitor write to site_pages through it. Read only.
revoke all on site_pages_public from public, anon, authenticated;
grant select on site_pages_public to anon, authenticated;

comment on view site_pages_public is
  'Published pages and updates only, with draft columns removed. The only way visitors read site_pages.';
