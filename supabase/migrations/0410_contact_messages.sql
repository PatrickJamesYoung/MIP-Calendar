-- Approved by Patrick and applied to production on 2026-12-30.
--
-- Messages sent through the Contact page on the combined MIP website.
-- Adds one new table and changes nothing that already exists. Safe to run
-- twice.
--
-- Privacy: only what the sender typed is kept. No network address and no
-- browser details are stored.

create table if not exists contact_messages (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  email text not null,
  message text not null,
  status text not null default 'new',
  handled_by uuid references admins(id) on delete set null,
  handled_at timestamptz,
  created_at timestamptz not null default now(),
  constraint contact_messages_name_len check (char_length(name) between 1 and 120),
  constraint contact_messages_email_len check (char_length(email) between 3 and 255),
  constraint contact_messages_message_len check (char_length(message) between 1 and 5000),
  constraint contact_messages_status check (status in ('new', 'handled', 'spam'))
);

comment on table contact_messages is
  'Combined MIP website: messages from the Contact page. Written only by the server; readable only by admins.';

create index if not exists contact_messages_status_created_idx
  on contact_messages (status, created_at desc);

-- Visitors have no access at all: the contact form is saved by the server.
-- Admins may read messages and change their status, but not their text.
alter table contact_messages enable row level security;

revoke all on contact_messages from public, anon, authenticated;
grant select on contact_messages to authenticated;
grant update (status, handled_by, handled_at) on contact_messages to authenticated;
grant all on contact_messages to service_role;

drop policy if exists contact_messages_admin_read on contact_messages;
create policy contact_messages_admin_read on contact_messages
  for select to authenticated using (is_admin());

drop policy if exists contact_messages_admin_update on contact_messages;
create policy contact_messages_admin_update on contact_messages
  for update to authenticated using (is_admin()) with check (is_admin());
