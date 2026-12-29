-- =====================================================================
-- Midor HR Dashboard — Supabase database setup
-- Run this whole file once in Supabase → SQL Editor → New query → Run.
-- Safe to re-run: it only creates what is missing.
-- Then run the "FIRST ADMIN" line at the bottom with your own email.
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------- Admin allow-list ----------
create table if not exists public.admins (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  created_at timestamptz not null default now()
);

-- True when the signed-in user's confirmed email is on the admin list.
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.admins a join auth.users u on lower(u.email) = lower(a.email)
    where u.id = auth.uid() and u.email_confirmed_at is not null
  );
$$;

-- Accounts can only be made for emails already on the list, whatever the sign-up setting says.
create or replace function public.only_listed_emails() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.admins where lower(email) = lower(coalesce(new.email, ''))) then
    raise exception 'This email is not on the access list.';
  end if;
  return new;
end $$;
revoke execute on function public.only_listed_emails() from public, anon, authenticated;
drop trigger if exists only_listed_emails on auth.users;
create trigger only_listed_emails before insert or update of email on auth.users
  for each row execute function public.only_listed_emails();

-- ---------- Tables ----------
create table if not exists public.staff (
  id uuid primary key default gen_random_uuid(),
  full_name text not null,
  preferred_name text,
  ic_no text,
  email text,
  phone text,
  dob date,
  gender text,
  position text not null,
  department text,
  employment_type text,
  join_date date not null,
  probation_months int not null default 3,
  confirmed_date date,
  starting_salary numeric(12,2),
  end_date date,
  end_type text,
  end_reason text,
  annual_leave_override numeric(5,1),
  checklist jsonb not null default '{}'::jsonb,
  offboarding jsonb,
  profile jsonb not null default '{}'::jsonb,
  form_token uuid unique,
  form_sent_at date,
  form_submitted_at timestamptz,
  notes text,
  created_at timestamptz not null default now()
);

create table if not exists public.salary_changes (
  id uuid primary key default gen_random_uuid(),
  staff_id uuid not null references public.staff(id) on delete cascade,
  change_type text not null check (change_type in ('increment','promotion','adjustment','decrement')),
  old_salary numeric(12,2),
  new_salary numeric(12,2),
  old_position text,
  new_position text,
  signed_date date,
  effective_date date not null,
  payroll_updated boolean not null default false,
  notes text,
  created_at timestamptz not null default now()
);

create table if not exists public.leave_records (
  id uuid primary key default gen_random_uuid(),
  staff_id uuid not null references public.staff(id) on delete cascade,
  leave_type text not null check (leave_type in ('annual','mc','emergency','unpaid','hospitalisation','maternity','paternity')),
  start_date date not null,
  end_date date not null,
  days numeric(5,1) not null,
  reason text,
  doc_path text,
  created_at timestamptz not null default now(),
  check (end_date >= start_date)
);

create table if not exists public.staff_docs (
  id uuid primary key default gen_random_uuid(),
  staff_id uuid not null references public.staff(id) on delete cascade,
  doc_type text not null,
  year int,
  file_name text not null,
  file_path text not null,
  uploaded_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create table if not exists public.letters (
  id uuid primary key default gen_random_uuid(),
  staff_id uuid not null references public.staff(id) on delete cascade,
  letter_type text not null,
  title text not null,
  content text not null,
  issued_date date not null,
  created_at timestamptz not null default now()
);

create table if not exists public.letter_templates (
  id uuid primary key default gen_random_uuid(),
  letter_type text not null,
  name text not null,
  body text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.settings (
  id int primary key default 1 check (id = 1),
  data jsonb not null default '{}'::jsonb
);

-- ---------- Later additions (safe on an existing database) ----------
alter table public.staff alter column join_date drop not null; -- blank until confirmed for long-serving staff
alter table public.staff
  add column if not exists current_title text,
  add column if not exists reports_to text,
  add column if not exists contract_end date,
  add column if not exists allowances text,
  add column if not exists jd_id uuid,
  add column if not exists status_unclear boolean not null default false,
  add column if not exists folder jsonb,
  add column if not exists leave_setup jsonb;
alter table public.salary_changes alter column payroll_updated drop not null; -- null = not known

create table if not exists public.job_descriptions (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  department text,
  reports_to text,
  summary text,
  responsibilities jsonb not null default '[]'::jsonb,
  requirements jsonb,
  source_type text not null default 'draft' check (source_type in ('file','draft')),
  source text,
  reviewed boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.review_items (
  id uuid primary key default gen_random_uuid(),
  staff_id uuid references public.staff(id) on delete cascade,
  question text not null,
  detail text,
  done boolean not null default false,
  answer text,
  created_at timestamptz not null default now()
);

create table if not exists public.compliance_checks (
  id uuid primary key default gen_random_uuid(),
  key text not null,
  done_on date not null,
  note text,
  created_at timestamptz not null default now()
);

create table if not exists public.todos (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  detail text,
  due date,
  staff_id uuid references public.staff(id) on delete cascade,
  url text,
  done boolean not null default false,
  done_on date,
  created_at timestamptz not null default now()
);
alter table public.review_items
  add column if not exists task text,
  add column if not exists fields jsonb,
  add column if not exists done_on date;

create index if not exists salary_changes_staff_idx on public.salary_changes(staff_id);
create index if not exists leave_records_staff_idx on public.leave_records(staff_id);
create index if not exists staff_docs_staff_idx on public.staff_docs(staff_id);
create index if not exists letters_staff_idx on public.letters(staff_id);

-- ---------- Row level security: admins only ----------
do $$
declare t text;
begin
  foreach t in array array['admins','staff','salary_changes','leave_records','staff_docs','letters','letter_templates','settings','job_descriptions','review_items','compliance_checks','todos'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "admins full access" on public.%I', t);
    execute format('create policy "admins full access" on public.%I for all to authenticated using (public.is_admin()) with check (public.is_admin())', t);
  end loop;
end $$;

-- Signed-in users reach the tables only through the policy above; anonymous visitors have no access at all.
revoke all on all tables in schema public from anon;
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;

-- ---------- Public employment form (no login) ----------
-- New hires only ever see their own name/position/join date, and only via their secret token.
create or replace function public.get_employment_form(p_token uuid)
returns table (full_name text, "position" text, join_date date, company_name text, submitted boolean)
language sql stable security definer set search_path = public as $$
  select s.full_name, s.position, s.join_date,
         coalesce((select data ->> 'company_name' from public.settings where id = 1), 'our company'),
         s.form_submitted_at is not null
  from public.staff s where s.form_token = p_token;
$$;

create or replace function public.submit_employment_form(p_token uuid, p_data jsonb, p_files jsonb)
returns void
language plpgsql security definer set search_path = public as $$
declare s public.staff;
declare f jsonb;
begin
  select * into s from public.staff where form_token = p_token for update;
  if not found or s.form_submitted_at is not null then
    raise exception 'This form link is no longer valid.';
  end if;

  update public.staff set
    profile = coalesce(profile, '{}'::jsonb) || coalesce(p_data, '{}'::jsonb),
    full_name = coalesce(nullif(p_data ->> 'full_name', ''), full_name),
    preferred_name = coalesce(nullif(p_data ->> 'preferred_name', ''), preferred_name),
    ic_no = coalesce(nullif(p_data ->> 'ic_no', ''), ic_no),
    dob = coalesce(nullif(p_data ->> 'dob', '')::date, dob),
    gender = coalesce(nullif(p_data ->> 'gender', ''), gender),
    phone = coalesce(nullif(p_data ->> 'phone', ''), phone),
    email = coalesce(nullif(p_data ->> 'email', ''), email),
    form_submitted_at = now()
  where id = s.id;

  for f in select * from jsonb_array_elements(coalesce(p_files, '[]'::jsonb)) loop
    -- only accept files uploaded under this token's own folder
    if (f ->> 'file_path') like 'intake/' || p_token::text || '/%' then
      insert into public.staff_docs (staff_id, doc_type, file_name, file_path)
      values (s.id, f ->> 'doc_type', f ->> 'file_name', f ->> 'file_path');
    end if;
  end loop;
end $$;

grant execute on function public.get_employment_form(uuid) to anon, authenticated;
grant execute on function public.submit_employment_form(uuid, jsonb, jsonb) to anon, authenticated;
grant execute on function public.is_admin() to authenticated;

-- ---------- File storage (private bucket) ----------
-- Anonymous visitors can't read the staff table, so the upload policy checks the token through this helper.
create or replace function public.form_token_open(p_token text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.staff where form_token::text = p_token and form_submitted_at is null);
$$;
grant execute on function public.form_token_open(text) to anon, authenticated;

insert into storage.buckets (id, name, public, file_size_limit)
values ('staff-files', 'staff-files', false, 20971520)
on conflict (id) do nothing;

drop policy if exists "staff-files admins" on storage.objects;
create policy "staff-files admins" on storage.objects for all to authenticated
  using (bucket_id = 'staff-files' and public.is_admin())
  with check (bucket_id = 'staff-files' and public.is_admin());

-- New hires may UPLOAD (not read) into intake/<their token>/ while their form is still open.
drop policy if exists "staff-files intake upload" on storage.objects;
create policy "staff-files intake upload" on storage.objects for insert to anon, authenticated
  with check (
    bucket_id = 'staff-files'
    and (storage.foldername(name))[1] = 'intake'
    and public.form_token_open((storage.foldername(name))[2])
  );

-- =====================================================================
-- FIRST ADMIN — replace with your email, then run this line:
--   insert into public.admins (email) values ('you@example.com') on conflict do nothing;
-- Then add yourself under Authentication → Users → Add user, with that same email and a password you choose.
-- =====================================================================
