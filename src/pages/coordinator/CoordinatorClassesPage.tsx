import React, { useCallback, useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import {
  AcademicClassRow,
  AcademicSupervisorRow,
  ClassListImportErrorRow,
  ClassListImportRow,
  ClassRosterResponse,
  ClassSupervisorAssignmentRow,
  StudentIdentityRow,
} from '../../types/database';
import { UserProfile } from '../../types/auth';
import { Card, CardHeader, CardTitle } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { PageHeader } from '../../components/ui/PageHeader';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { downloadImportErrorsCsv } from '../../lib/classListImport';
import { formatDateTime } from '../../lib/utils';
import {
  Archive,
  CheckCircle2,
  Download,
  GraduationCap,
  PlusCircle,
  ShieldAlert,
  UserCheck,
  UserX,
  Users,
} from 'lucide-react';

export const CoordinatorClassesPage: React.FC = () => {
  const [loading, setLoading] = useState(true);
  const [classes, setClasses] = useState<AcademicClassRow[]>([]);
  const [classSupervisors, setClassSupervisors] = useState<ClassSupervisorAssignmentRow[]>([]);
  const [supervisors, setSupervisors] = useState<AcademicSupervisorRow[]>([]);
  const [profilesById, setProfilesById] = useState<Record<string, UserProfile>>({});
  const [imports, setImports] = useState<ClassListImportRow[]>([]);
  const [importErrors, setImportErrors] = useState<ClassListImportErrorRow[]>([]);
  const [unmappedStudents, setUnmappedStudents] = useState<StudentIdentityRow[]>([]);

  const [selectedClassId, setSelectedClassId] = useState<string | null>(null);
  const [rosterData, setRosterData] = useState<ClassRosterResponse | null>(null);
  const [creatingNew, setCreatingNew] = useState(false);

  // Class Form State
  const [classCode, setClassCode] = useState('');
  const [className, setClassName] = useState('');
  const [faculty, setFaculty] = useState('Faculty of Information & Communication Technology');
  const [department, setDepartment] = useState('Software Engineering & IT');
  const [programme, setProgramme] = useState(
    'BSc (Hons) in Software Engineering with Multimedia'
  );
  const [academicLevel, setAcademicLevel] = useState<number>(4);
  const [semester, setSemester] = useState<number>(8);
  const [academicYear, setAcademicYear] = useState('2026/2027');
  const [classGroup, setClassGroup] = useState('DEFAULT');
  const [internshipEligible, setInternshipEligible] = useState(true);

  const [assignSupervisorId, setAssignSupervisorId] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const hydrateForm = useCallback((cls: AcademicClassRow | null) => {
    if (!cls) {
      setClassCode('');
      setClassName('');
      setFaculty('Faculty of Information & Communication Technology');
      setDepartment('Software Engineering & IT');
      setProgramme('BSc (Hons) in Software Engineering with Multimedia');
      setAcademicLevel(4);
      setSemester(8);
      setAcademicYear('2026/2027');
      setClassGroup('DEFAULT');
      setInternshipEligible(true);
      return;
    }
    setClassCode(cls.class_code);
    setClassName(cls.class_name);
    setFaculty(cls.faculty);
    setDepartment(cls.department || '');
    setProgramme(cls.programme);
    setAcademicLevel(cls.academic_level);
    setSemester(cls.semester);
    setAcademicYear(cls.academic_year);
    setClassGroup(cls.class_group);
    setInternshipEligible(cls.internship_eligible);
  }, []);

  const loadRoster = useCallback(async (classId: string | null) => {
    if (!classId) {
      setRosterData(null);
      return;
    }
    const { data, error: rErr } = await supabase.rpc('get_class_roster_and_metrics', {
      p_class_id: classId,
    });
    if (!rErr && data) {
      setRosterData(data as ClassRosterResponse);
    }
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    const [clsRes, csaRes, supRes, profRes, impRes, errRes, idRes, enrRes] = await Promise.all([
      supabase.from('academic_classes').select('*').order('created_at', { ascending: false }),
      supabase.from('class_supervisor_assignments').select('*').eq('is_active', true),
      supabase.from('academic_supervisors').select('*').order('staff_number'),
      supabase.from('profiles').select('*'),
      supabase.from('class_list_imports').select('*').order('created_at', { ascending: false }),
      supabase.from('class_list_import_errors').select('*').order('row_number'),
      supabase.from('student_identities').select('*').order('student_number'),
      supabase.from('class_enrolments').select('student_identity_id'),
    ]);

    const clsList = (clsRes.data || []) as AcademicClassRow[];
    const supList = (supRes.data || []) as AcademicSupervisorRow[];
    setClasses(clsList);
    setClassSupervisors((csaRes.data || []) as ClassSupervisorAssignmentRow[]);
    setSupervisors(supList);
    setImports((impRes.data || []) as ClassListImportRow[]);
    setImportErrors((errRes.data || []) as ClassListImportErrorRow[]);

    const pMap: Record<string, UserProfile> = {};
    for (const p of (profRes.data || []) as UserProfile[]) pMap[p.id] = p;
    setProfilesById(pMap);

    const enrolledSet = new Set(
      ((enrRes.data || []) as Array<{ student_identity_id: string }>).map(
        (e) => e.student_identity_id
      )
    );
    const allIds = (idRes.data || []) as StudentIdentityRow[];
    setUnmappedStudents(allIds.filter((s) => !enrolledSet.has(s.id)));

    if (supList.length > 0 && !assignSupervisorId) {
      setAssignSupervisorId(supList[0].id);
    }

    const activeId =
      !creatingNew && selectedClassId && clsList.some((c) => c.id === selectedClassId)
        ? selectedClassId
        : !creatingNew
        ? clsList[0]?.id || null
        : null;

    setSelectedClassId(activeId);
    if (activeId) {
      const target = clsList.find((c) => c.id === activeId) || null;
      hydrateForm(target);
      await loadRoster(activeId);
    } else if (!creatingNew) {
      setRosterData(null);
    }
    setLoading(false);
  }, [assignSupervisorId, creatingNew, hydrateForm, loadRoster, selectedClassId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const selectedClass = classes.find((c) => c.id === selectedClassId) || null;
  const activeSupervisorsForSelected = selectedClass
    ? classSupervisors.filter((a) => a.class_id === selectedClass.id && a.is_active)
    : [];
  const selectedImports = selectedClass
    ? imports.filter((i) => i.class_id === selectedClass.id)
    : [];

  const handleSaveClass = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    setSaving(true);

    const { data, error: rpcErr } = await supabase.rpc('coordinator_upsert_academic_class', {
      p_class_id: creatingNew ? null : selectedClassId,
      p_class_code: creatingNew ? classCode.trim() || null : selectedClass?.class_code || null,
      p_class_name: className.trim(),
      p_faculty: faculty.trim(),
      p_department: department.trim() || null,
      p_programme: programme.trim(),
      p_academic_level: Number(academicLevel),
      p_semester: Number(semester),
      p_academic_year: academicYear.trim(),
      p_class_group: classGroup.trim() || 'DEFAULT',
      p_internship_eligible: internshipEligible,
      p_status: 'ACTIVE',
    });

    setSaving(false);
    if (rpcErr) {
      setError(rpcErr.message);
      return;
    }

    setCreatingNew(false);
    setSelectedClassId(data as string);
    setSuccess(creatingNew ? 'Academic class created.' : 'Academic class updated.');
    await loadData();
  };

  const handleArchiveClass = async () => {
    if (!selectedClass) return;
    setSaving(true);
    setError(null);
    const { error: rpcErr } = await supabase.rpc('coordinator_upsert_academic_class', {
      p_class_id: selectedClass.id,
      p_class_code: selectedClass.class_code,
      p_class_name: selectedClass.class_name,
      p_faculty: selectedClass.faculty,
      p_department: selectedClass.department,
      p_programme: selectedClass.programme,
      p_academic_level: selectedClass.academic_level,
      p_semester: selectedClass.semester,
      p_academic_year: selectedClass.academic_year,
      p_class_group: selectedClass.class_group,
      p_internship_eligible: selectedClass.internship_eligible,
      p_status: 'ARCHIVED',
    });
    setSaving(false);
    if (rpcErr) {
      setError(rpcErr.message);
      return;
    }
    setSuccess(`Archived class "${selectedClass.class_name}". Historical records preserved.`);
    await loadData();
  };

  const handleAssignSupervisor = async (replaceExisting: boolean) => {
    if (!selectedClass || !assignSupervisorId) return;
    setSaving(true);
    setError(null);
    const { error: rpcErr } = await supabase.rpc('coordinator_assign_class_supervisor', {
      p_class_id: selectedClass.id,
      p_supervisor_id: assignSupervisorId,
      p_replace_existing: replaceExisting,
    });
    setSaving(false);
    if (rpcErr) {
      setError(rpcErr.message);
      return;
    }
    setSuccess('Class supervisor assigned (internship placement supervision remains independent).');
    await loadData();
  };

  const handleRevokeSupervisor = async (supId: string) => {
    if (!selectedClass) return;
    setSaving(true);
    setError(null);
    const { error: rpcErr } = await supabase.rpc('coordinator_revoke_class_supervisor', {
      p_class_id: selectedClass.id,
      p_supervisor_id: supId,
    });
    setSaving(false);
    if (rpcErr) {
      setError(rpcErr.message);
      return;
    }
    setSuccess('Class supervisor assignment revoked.');
    await loadData();
  };

  const handleToggleEligibility = async (enrolmentId: string, currentVal: boolean) => {
    setError(null);
    const { error: rpcErr } = await supabase.rpc('coordinator_set_enrolment_eligibility', {
      p_enrolment_id: enrolmentId,
      p_internship_eligible: !currentVal,
      p_enrolment_status: null,
    });
    if (rpcErr) {
      setError(rpcErr.message);
      return;
    }
    await loadRoster(selectedClassId);
  };

  const handleToggleSuspension = async (identityId: string, currentStatus: string) => {
    setError(null);
    const nextStatus = currentStatus === 'SUSPENDED' ? 'VERIFIED' : 'SUSPENDED';
    const { error: rpcErr } = await supabase.rpc('coordinator_set_student_activation_status', {
      p_student_identity_id: identityId,
      p_status: nextStatus,
    });
    if (rpcErr) {
      setError(rpcErr.message);
      return;
    }
    await loadRoster(selectedClassId);
  };

  const handleResolveCorrection = async (identityId: string, currentName: string) => {
    setError(null);
    const { error: rpcErr } = await supabase.rpc('coordinator_resolve_student_identity', {
      p_student_identity_id: identityId,
      p_full_name: currentName,
      p_personal_email: null,
    });
    if (rpcErr) {
      setError(rpcErr.message);
      return;
    }
    setSuccess('Identity correction flag cleared.');
    await loadRoster(selectedClassId);
  };

  const handleMapUnassignedStudent = async (si: StudentIdentityRow) => {
    if (!selectedClass) {
      setError('Select an active academic class first.');
      return;
    }
    setError(null);
    const { error: rpcErr } = await supabase.rpc('supervisor_add_class_student', {
      p_class_id: selectedClass.id,
      p_student_number: si.student_number,
      p_full_name: si.full_name,
      p_personal_email: si.personal_email,
    });
    if (rpcErr) {
      setError(rpcErr.message);
      return;
    }
    setSuccess(`Assigned ${si.student_number} to ${selectedClass.class_name}.`);
    await loadData();
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="LEAP Coordinator · Class Governance"
        title="Academic Classes & Student Verification Oversight"
        description="Define official academic classes, assign class supervisors to manage class lists and student activation, and monitor class eligibility across semesters."
        actions={
          <Button
            size="sm"
            onClick={() => {
              setCreatingNew(true);
              setSelectedClassId(null);
              hydrateForm(null);
              setError(null);
              setSuccess(null);
            }}
          >
            <PlusCircle className="w-4 h-4 mr-1.5" />
            New Academic Class
          </Button>
        }
      />

      {error && (
        <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">
          {error}
        </div>
      )}
      {success && (
        <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{success}</span>
        </div>
      )}

      {loading ? (
        <div className="py-12 text-center text-xs text-slate-500">
          Loading academic classes...
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left: Classes List */}
          <div className="lg:col-span-4 space-y-4">
            <Card>
              <CardHeader>
                <CardTitle>Academic Classes ({classes.length})</CardTitle>
              </CardHeader>
              {classes.length === 0 ? (
                <p className="text-xs text-slate-500">
                  No academic classes created yet. Click &ldquo;New Academic Class&rdquo; to create
                  one.
                </p>
              ) : (
                <div className="space-y-2">
                  {classes.map((cls) => {
                    const active = !creatingNew && cls.id === selectedClassId;
                    const sups = classSupervisors.filter((a) => a.class_id === cls.id);
                    return (
                      <button
                        key={cls.id}
                        type="button"
                        onClick={() => {
                          setCreatingNew(false);
                          setSelectedClassId(cls.id);
                          hydrateForm(cls);
                          void loadRoster(cls.id);
                          setError(null);
                          setSuccess(null);
                        }}
                        className={`w-full text-left p-3 rounded-lg border transition-colors ${
                          active
                            ? 'bg-[#002B49]/5 border-[#002B49]'
                            : 'bg-white border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <p className="text-sm font-semibold text-slate-900">{cls.class_name}</p>
                          <StatusBadge status={cls.status} />
                        </div>
                        <p className="text-xs text-slate-500 mt-1">
                          {cls.class_code} · Year {cls.academic_level} · Sem {cls.semester} · AY{' '}
                          {cls.academic_year}
                        </p>
                        <p className="text-[11px] text-teal-700 mt-1 font-medium">
                          {sups.length} assigned class supervisor(s)
                        </p>
                      </button>
                    );
                  })}
                </div>
              )}
            </Card>

            {unmappedStudents.length > 0 && (
              <Card>
                <CardHeader>
                  <CardTitle className="text-sm">
                    Unmapped Legacy Students ({unmappedStudents.length})
                  </CardTitle>
                </CardHeader>
                <p className="text-xs text-slate-600 mb-3">
                  Migrated students without an active class enrolment. Select a class on the right to
                  assign them without altering existing accounts.
                </p>
                <div className="space-y-2 max-h-60 overflow-y-auto">
                  {unmappedStudents.map((si) => (
                    <div
                      key={si.id}
                      className="p-2.5 rounded border border-slate-200 bg-slate-50 text-xs flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-800 truncate">{si.full_name}</p>
                        <p className="text-[11px] font-mono text-slate-500">{si.student_number}</p>
                      </div>
                      {selectedClass && selectedClass.status === 'ACTIVE' && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => void handleMapUnassignedStudent(si)}
                        >
                          Assign
                        </Button>
                      )}
                    </div>
                  ))}
                </div>
              </Card>
            )}
          </div>

          {/* Right: Class Form, Supervisors, Roster & Imports */}
          <div className="lg:col-span-8 space-y-6">
            <Card>
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <CardTitle>
                    {creatingNew
                      ? 'Create Academic Class'
                      : `Class Definition · ${selectedClass?.class_name || ''}`}
                  </CardTitle>
                  {!creatingNew && selectedClass && selectedClass.status === 'ACTIVE' && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={saving}
                      onClick={() => void handleArchiveClass()}
                    >
                      <Archive className="w-3.5 h-3.5 mr-1.5" />
                      Archive Class
                    </Button>
                  )}
                </div>
              </CardHeader>

              <form onSubmit={handleSaveClass} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Class Code (auto if blank)
                    </label>
                    <input
                      type="text"
                      disabled={!creatingNew}
                      value={classCode}
                      onChange={(e) => setClassCode(e.target.value)}
                      placeholder="BSE-Y4-S8-2026"
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm disabled:bg-slate-100"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Class Name *
                    </label>
                    <input
                      type="text"
                      required
                      value={className}
                      onChange={(e) => setClassName(e.target.value)}
                      placeholder="BSc Software Engineering — Year 4 (Semester 8)"
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Faculty *
                    </label>
                    <input
                      type="text"
                      required
                      value={faculty}
                      onChange={(e) => setFaculty(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Department (optional)
                    </label>
                    <input
                      type="text"
                      value={department}
                      onChange={(e) => setDepartment(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Programme *
                    </label>
                    <input
                      type="text"
                      required
                      value={programme}
                      onChange={(e) => setProgramme(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Academic Level
                    </label>
                    <select
                      value={academicLevel}
                      onChange={(e) => setAcademicLevel(Number(e.target.value))}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white"
                    >
                      {[1, 2, 3, 4, 5, 6].map((lv) => (
                        <option key={lv} value={lv}>
                          Year {lv}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Semester
                    </label>
                    <select
                      value={semester}
                      onChange={(e) => setSemester(Number(e.target.value))}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white"
                    >
                      {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((sm) => (
                        <option key={sm} value={sm}>
                          Semester {sm}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Academic Year (YYYY/YYYY)
                    </label>
                    <input
                      type="text"
                      required
                      value={academicYear}
                      onChange={(e) => setAcademicYear(e.target.value)}
                      placeholder="2026/2027"
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Class Group
                    </label>
                    <input
                      type="text"
                      value={classGroup}
                      onChange={(e) => setClassGroup(e.target.value)}
                      placeholder="DEFAULT"
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                    />
                  </div>
                  <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 pb-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={internshipEligible}
                      onChange={(e) => setInternshipEligible(e.target.checked)}
                    />
                    Cohort Eligible for Internship
                  </label>
                </div>

                <div className="flex justify-end pt-2 border-t border-slate-100">
                  <Button type="submit" disabled={saving}>
                    {saving
                      ? 'Saving...'
                      : creatingNew
                      ? 'Create Academic Class'
                      : 'Save Class Changes'}
                  </Button>
                </div>
              </form>
            </Card>

            {/* Class Supervisor Allocation */}
            {!creatingNew && selectedClass && (
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Users className="w-4 h-4 text-teal-700" />
                    Assigned Class Supervisors
                  </CardTitle>
                </CardHeader>
                <p className="text-xs text-slate-600 mb-3">
                  Class supervisors manage class lists, eligibility, and student account activation.
                  Internship supervision per student placement remains independently assigned on the
                  Placements &amp; Supervisors page.
                </p>

                <div className="flex flex-wrap items-center gap-2 mb-4">
                  <select
                    value={assignSupervisorId}
                    onChange={(e) => setAssignSupervisorId(e.target.value)}
                    className="flex-1 min-w-[220px] px-3 py-2 border border-slate-300 rounded-lg text-xs bg-white"
                  >
                    {supervisors.map((s) => (
                      <option key={s.id} value={s.id}>
                        {profilesById[s.user_id]?.full_name || 'Supervisor'} ({s.staff_number}) ·{' '}
                        {s.department}
                      </option>
                    ))}
                  </select>
                  <Button
                    type="button"
                    size="sm"
                    disabled={saving || !assignSupervisorId}
                    onClick={() => void handleAssignSupervisor(true)}
                  >
                    Assign / Replace Lead
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={saving || !assignSupervisorId}
                    onClick={() => void handleAssignSupervisor(false)}
                  >
                    Add Co-Supervisor
                  </Button>
                </div>

                {activeSupervisorsForSelected.length === 0 ? (
                  <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded p-2.5">
                    No class supervisor assigned yet. Assign one above before class list import.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {activeSupervisorsForSelected.map((a) => {
                      const sup = supervisors.find((s) => s.id === a.supervisor_id);
                      const prof = sup ? profilesById[sup.user_id] : undefined;
                      return (
                        <div
                          key={a.id}
                          className="p-2.5 rounded-lg border border-slate-200 flex items-center justify-between text-xs"
                        >
                          <div>
                            <p className="font-semibold text-slate-900">
                              {prof?.full_name || 'Supervisor'} ({sup?.staff_number})
                            </p>
                            <p className="text-slate-500">
                              Assigned {formatDateTime(a.assigned_at)}
                            </p>
                          </div>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => void handleRevokeSupervisor(a.supervisor_id)}
                          >
                            Remove
                          </Button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </Card>
            )}

            {/* Class Membership & Activation Monitoring */}
            {!creatingNew && selectedClass && rosterData && (
              <Card>
                <CardHeader>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <CardTitle className="flex items-center gap-2">
                      <GraduationCap className="w-4 h-4 text-[#002B49]" />
                      Class Roster &amp; Account Activation ({rosterData.metrics.total_enrolled})
                    </CardTitle>
                    <span className="text-xs font-semibold text-teal-700">
                      {rosterData.metrics.activation_percentage}% Verified
                    </span>
                  </div>
                </CardHeader>

                {rosterData.roster.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    No students enrolled in this class yet. The assigned supervisor can upload an
                    Excel/CSV class list from My Classes.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-slate-50 border-y border-slate-200 uppercase text-slate-600">
                        <tr>
                          <th className="py-2 px-3">Student ID / Name</th>
                          <th className="py-2 px-3">Email</th>
                          <th className="py-2 px-3">Activation</th>
                          <th className="py-2 px-3">Email Status</th>
                          <th className="py-2 px-3">Eligibility</th>
                          <th className="py-2 px-3">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {rosterData.roster.map((st) => (
                          <tr key={st.enrolment_id}>
                            <td className="py-2.5 px-3">
                              <p className="font-semibold text-slate-900">{st.full_name}</p>
                              <p className="font-mono text-[11px] text-slate-500">
                                {st.student_number}
                              </p>
                              {st.identity_correction_requested && (
                                <p className="mt-1 text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded px-1.5 py-0.5 flex items-center gap-1">
                                  <ShieldAlert className="w-3 h-3 shrink-0" />
                                  <span>{st.identity_correction_notes}</span>
                                </p>
                              )}
                            </td>
                            <td className="py-2.5 px-3 text-slate-600">
                              {st.personal_email || (
                                <span className="italic text-slate-400">No email provided</span>
                              )}
                            </td>
                            <td className="py-2.5 px-3">
                              <StatusBadge status={st.activation_status} />
                            </td>
                            <td className="py-2.5 px-3">
                              {st.latest_email_status ? (
                                <StatusBadge status={st.latest_email_status} />
                              ) : (
                                <span className="text-slate-400">
                                  {st.activation_status === 'VERIFIED' ? 'Not required' : 'Not emailed'}
                                </span>
                              )}
                            </td>
                            <td className="py-2.5 px-3">
                              <button
                                type="button"
                                onClick={() =>
                                  void handleToggleEligibility(
                                    st.enrolment_id,
                                    st.internship_eligible
                                  )
                                }
                                className="underline text-[#002B49] font-medium"
                              >
                                {st.internship_eligible ? 'Eligible (Toggle)' : 'Ineligible (Toggle)'}
                              </button>
                            </td>
                            <td className="py-2.5 px-3">
                              <div className="flex flex-wrap gap-1">
                                {st.identity_correction_requested && (
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    onClick={() =>
                                      void handleResolveCorrection(
                                        st.student_identity_id,
                                        st.full_name
                                      )
                                    }
                                  >
                                    Clear Flag
                                  </Button>
                                )}
                                {(st.activation_status === 'VERIFIED' ||
                                  st.activation_status === 'SUSPENDED') && (
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    onClick={() =>
                                      void handleToggleSuspension(
                                        st.student_identity_id,
                                        st.activation_status
                                      )
                                    }
                                  >
                                    {st.activation_status === 'SUSPENDED' ? (
                                      <>
                                        <UserCheck className="w-3 h-3 mr-1" />
                                        Restore
                                      </>
                                    ) : (
                                      <>
                                        <UserX className="w-3 h-3 mr-1" />
                                        Suspend
                                      </>
                                    )}
                                  </Button>
                                )}
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </Card>
            )}

            {/* Import History */}
            {!creatingNew && selectedClass && (
              <Card>
                <CardHeader>
                  <CardTitle>Class List Import History ({selectedImports.length})</CardTitle>
                </CardHeader>
                {selectedImports.length === 0 ? (
                  <p className="text-xs text-slate-500">No imports recorded for this class yet.</p>
                ) : (
                  <div className="space-y-2 text-xs">
                    {selectedImports.map((imp) => {
                      const errs = importErrors.filter((er) => er.import_id === imp.id);
                      return (
                        <div
                          key={imp.id}
                          className="p-3 rounded-lg border border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2"
                        >
                          <div>
                            <p className="font-semibold text-slate-900">
                              {imp.file_name} ({imp.file_type}) ·{' '}
                              <StatusBadge status={imp.status} />
                            </p>
                            <p className="text-slate-600 mt-1">
                              Total: {imp.total_rows} · Imported: {imp.imported_count} · Skipped:{' '}
                              {imp.skipped_count} · Errors: {imp.error_count} ·{' '}
                              {formatDateTime(imp.created_at)}
                            </p>
                          </div>
                          {errs.length > 0 && (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() =>
                                downloadImportErrorsCsv(
                                  errs,
                                  `${selectedClass.class_code}-import-errors.csv`
                                )
                              }
                            >
                              <Download className="w-3.5 h-3.5 mr-1" />
                              Error CSV ({errs.length})
                            </Button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </Card>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
