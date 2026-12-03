-- Digital LEAP Internship Management System
-- Forward Migration: Drop NOT NULL on legacy registry_id / registry_verified_at columns
-- Date: 2026-12-03

alter table public.student_profiles
  alter column registry_id drop not null,
  alter column registry_verified_at drop not null;

create or replace function private.lock_authoritative_student_columns()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if new.student_number is not null then
      new.student_number := upper(trim(new.student_number));
    end if;
    return new;
  end if;

  if auth.uid() is not null and not private.is_staff() then
    if tg_op = 'UPDATE' then
      if new.student_number is distinct from old.student_number
         or new.faculty is distinct from old.faculty
         or new.programme is distinct from old.programme
         or new.year_of_study is distinct from old.year_of_study
         or new.semester is distinct from old.semester
         or new.gpa is distinct from old.gpa
         or new.credits_completed is distinct from old.credits_completed
         or new.registry_id is distinct from old.registry_id
         or new.registry_verified_at is distinct from old.registry_verified_at
         or new.student_identity_id is distinct from old.student_identity_id then
        raise exception 'Verified academic information cannot be modified by students.'
          using errcode = '42501';
      end if;
    end if;
  end if;
  return new;
end;
$$;
