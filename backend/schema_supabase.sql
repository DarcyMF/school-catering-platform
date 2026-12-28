-- Catering — Supabase schema
-- Run this in the Supabase SQL editor (Dashboard → SQL Editor → New query)
-- then run: arch -arm64 python3 backend/upload_to_supabase.py

create table if not exists schools (
  id text primary key,
  name text not null,
  address text
);

create table if not exists caterers (
  id text primary key,
  name text not null,
  email text,
  phone text,
  contact_person text,
  address text,
  notes text,
  quality_rating int
);

create table if not exists onsite_managers (
  id text primary key,
  name text,
  phone text,
  email text,
  school_id text references schools(id),
  default_day_of_week text,
  notes text
);

create table if not exists sessions (
  id text primary key,
  school_id text references schools(id),
  day_of_week text,
  start_time text,
  end_time text,
  dinner_break_time text,
  building text,
  room text,
  caterer_id text references caterers(id),
  onsite_manager_id text,
  term text,
  week_pattern text,
  status text
);

create table if not exists students (
  id text primary key,
  name text,
  school_id text references schools(id),
  year_level int,
  notes text
);

create table if not exists enrolments (
  id text primary key,
  student_id text references students(id),
  session_id text references sessions(id),
  term text
);

create table if not exists student_dietary_restrictions (
  id text primary key,
  student_id text references students(id),
  restriction text
);

create table if not exists menu_items (
  id text primary key,
  caterer_id text references caterers(id),
  name text,
  description text,
  estimated_cost numeric,
  available boolean
);

create table if not exists menu_item_dietary_tags (
  id text primary key,
  menu_item_id text references menu_items(id),
  tag text
);

create table if not exists menu_item_contains (
  id text primary key,
  menu_item_id text references menu_items(id),
  ingredient text
);

create table if not exists exclusions (
  id text primary key,
  student_id text,
  menu_item_id text,
  ingredient text,
  reason text,
  severity text
);

create table if not exists absences (
  id text primary key,
  student_id text references students(id),
  session_id text references sessions(id),
  date date,
  reason text,
  confirmed boolean default false
);

create table if not exists orders (
  id text primary key,
  session_id text references sessions(id),
  caterer_id text references caterers(id),
  week_start_date date,
  status text,
  created_at timestamptz,
  delivery_notes text,
  caterer_name text,
  school text,
  total_meals int,
  last_updated timestamptz,
  arrived_on_time boolean,
  items_correct boolean,
  missing_count int,
  quality_issue boolean,
  manager_notes text,
  delivered_at timestamptz
);

create table if not exists order_items (
  id text primary key,
  order_id text references orders(id),
  menu_item_id text references menu_items(id),
  quantity int
);

create table if not exists order_item_assignments (
  id text primary key,
  order_item_id text references order_items(id),
  student_id text references students(id)
);

create table if not exists ai_log (
  id text primary key,
  tag text,
  model text,
  prompt_preview text,
  response_preview text,
  input_tokens int,
  output_tokens int,
  status text,
  error text,
  called_at timestamptz default now()
);
