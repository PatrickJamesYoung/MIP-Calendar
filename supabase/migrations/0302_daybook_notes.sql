-- Special notes for the DC Daybook and DC Weekly Planner.
--
-- An admin writes a note and assigns it to one publication date
-- (admin > Daybook > Special notes). When that date's update is composed,
-- the note is placed at the very top of the email. One note per date; a
-- note is only ever read by a run whose publication_date matches, so it
-- cannot repeat on another day.
--
-- Access: service-role only, like the other daybook_* tables. RLS is on
-- with no policies, so the browser (anon / authenticated) keys can
-- neither read nor write it. The admin page writes through server
-- actions that check the admin session first.

create table daybook_notes (
  id uuid primary key default gen_random_uuid(),
  publication_date date not null unique,
  headline text,
  body text not null check (length(btrim(body)) > 0),
  button_label text,
  button_url text,
  created_by uuid references admins(id) on delete set null,
  updated_by uuid references admins(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- A button needs both its text and its link, or neither.
  constraint daybook_notes_button_complete
    check ((button_label is null) = (button_url is null))
);

alter table daybook_notes enable row level security;

comment on table daybook_notes is
  'Admin-written note shown at the top of one date''s Daybook / Weekly Planner. One per publication_date. See docs/daybook-rebuild.md.';
