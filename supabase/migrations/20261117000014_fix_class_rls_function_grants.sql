-- Digital LEAP Internship Management System
-- Forward Migration: Grant EXECUTE on private schema RLS predicate helpers to authenticated
-- Fixes: "permission denied for function is_class_supervisor" (and can_access_student_identity)
-- Date: 2026-12-03

grant usage on schema private to authenticated, service_role;

revoke execute on function
  private.is_class_supervisor(uuid),
  private.can_access_student_identity(uuid),
  private.current_student_id()
from public, anon;

grant execute on function
  private.is_class_supervisor(uuid),
  private.can_access_student_identity(uuid),
  private.current_student_id(),
  private.is_active_user(),
  private.has_role(public.app_role),
  private.is_staff(),
  private.current_supervisor_id(),
  private.current_host_org_id(),
  private.is_placement_supervisor(uuid),
  private.is_placement_host(uuid),
  private.is_placement_student(uuid),
  private.supervises_student(uuid),
  private.hosts_student(uuid),
  private.can_view_profile(uuid)
to authenticated, service_role;
