-- Google sign-in: accounts created through Google have no local password and
-- are linked to the stable Google subject id.
alter table users add column if not exists google_sub text;
alter table users add column if not exists avatar_url text;
alter table users alter column password_hash drop not null;

create unique index if not exists users_google_sub_idx on users (google_sub) where google_sub is not null;
