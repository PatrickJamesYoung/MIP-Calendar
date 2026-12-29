-- Follow-up to 0400_site_pages.sql. Clears the five findings Supabase's
-- security advisor raised against 0400:
--
--   1. ERROR  site_pages_public is a view that runs with its owner's rights.
--   2. WARN   site_page_path() and site_pages_before_write() have no fixed
--             search_path.
--   3. WARN   site_pages_after_write() could be called by visitors through
--             the API (it does nothing useful when called that way, but it
--             should not be callable at all).
--
-- How (1) is fixed: unpublished changes to a published page move out of
-- site_pages into their own admin-only table, site_page_drafts. With no
-- private columns left on a published row, visitors can be allowed to read
-- published rows of site_pages directly, and the view no longer needs
-- special rights.
--
-- This touches ONLY objects created by 0400 (all empty when this was
-- written). Nothing that existed before 0400 is altered. Safe to run twice.

-- ============================================================
-- 1. Unpublished changes get their own table
-- ============================================================

create table if not exists site_page_drafts (
  page_id uuid primary key references site_pages(id) on delete cascade,
  title text not null,
  body_html text not null default '',
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now(),
  constraint site_page_drafts_title_len check (char_length(title) between 1 and 200)
);

comment on table site_page_drafts is
  'Combined MIP website: unpublished changes to a page that is already live. At most one row per page; deleted when the changes are published or discarded. Admin-only.';

alter table site_page_drafts enable row level security;

drop policy if exists site_page_drafts_admin_all on site_page_drafts;
create policy site_page_drafts_admin_all on site_page_drafts
  for all using (is_admin()) with check (is_admin());

-- Carry over any pending changes (none expected), then drop the old columns.
do $$
begin
  if exists (
    select 1 from information_schema.columns
     where table_schema = 'public' and table_name = 'site_pages'
       and column_name = 'draft_body_html'
  ) then
    insert into site_page_drafts (page_id, title, body_html, updated_by, updated_at)
    select id, coalesce(draft_title, title), coalesce(draft_body_html, body_html),
           updated_by, updated_at
      from site_pages
     where draft_title is not null or draft_body_html is not null
    on conflict (page_id) do nothing;
  end if;
end;
$$;

-- The view lists the columns, so it has to go before they can.
drop view if exists site_pages_public;

alter table site_pages
  drop column if exists draft_title,
  drop column if exists draft_body_html;

alter table site_page_versions
  drop column if exists draft_title,
  drop column if exists draft_body_html;

-- ============================================================
-- 2. History trigger without the draft columns; fixed search_path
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
    (page_id, version, slug, title, body_html, status, summary, seo_title,
     seo_description, hero_image_url, hero_image_alt, edited_by, edited_by_email)
  values
    (new.id, next_version, new.slug, new.title, new.body_html, new.status,
     new.summary, new.seo_title, new.seo_description, new.hero_image_url,
     new.hero_image_alt, new.updated_by, actor_email);

  if tg_op = 'UPDATE'
     and old.published_at is not null
     and (old.slug <> new.slug or old.kind <> new.kind) then
    old_path := site_page_path(old.kind, old.slug);
    new_path := site_page_path(new.kind, new.slug);

    update site_redirects
       set to_path = new_path, updated_at = now()
     where to_path = old_path and from_path <> new_path;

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

alter function site_page_path(text, text) set search_path = public;
alter function site_pages_before_write() set search_path = public;

-- Trigger functions run when the table is written to, whoever is writing;
-- nobody needs to be able to call them by name.
revoke execute on function site_pages_after_write() from public, anon, authenticated;
revoke execute on function site_pages_before_write() from public, anon, authenticated;

-- ============================================================
-- 3. Visitors may read published rows; the view runs with the reader's rights
-- ============================================================

drop policy if exists site_pages_public_read on site_pages;
create policy site_pages_public_read on site_pages
  for select using (status = 'published');

create or replace view site_pages_public
  with (security_invoker = true) as
  select id, kind, slug, title, body_html, summary, seo_title,
         seo_description, hero_image_url, hero_image_alt, published_at,
         updated_at, noindex
    from site_pages
   where status = 'published';

revoke all on site_pages_public from public, anon, authenticated;
grant select on site_pages_public to anon, authenticated;

comment on view site_pages_public is
  'Published pages and updates, public columns only. Runs with the reader''s rights; row-level security on site_pages decides what is visible.';
