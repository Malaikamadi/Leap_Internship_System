import React, { useEffect, useState } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { ROLE_LABELS } from '../../types/auth';
import { StudentAcademicContext, StudentProfileRow } from '../../types/database';
import { supabase } from '../../lib/supabase';
import { Card, CardHeader, CardTitle } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { StatusBadge } from '../../components/ui/StatusBadge';
import {
  User,
  Lock,
  CheckCircle2,
  AlertCircle,
  GraduationCap,
  Mail,
  Upload,
  FileText,
  Download,
} from 'lucide-react';

export const ProfilePage: React.FC = () => {
  const { user, roles, refreshProfile } = useAuth();
  const [studentProfile, setStudentProfile] = useState<StudentProfileRow | null>(null);
  const [academicContext, setAcademicContext] = useState<StudentAcademicContext | null>(null);

  const [fullName, setFullName] = useState(user?.full_name || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [residentialAddress, setResidentialAddress] = useState('');
  const [careerInterests, setCareerInterests] = useState('');
  const [skills, setSkills] = useState('');
  const [emergencyContact, setEmergencyContact] = useState('');

  const [savingProfile, setSavingProfile] = useState(false);
  const [profileMessage, setProfileMessage] = useState<string | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);

  const [cvUploading, setCvUploading] = useState(false);
  const [cvMessage, setCvMessage] = useState<string | null>(null);
  const [cvError, setCvError] = useState<string | null>(null);

  const [newEmail, setNewEmail] = useState('');
  const [savingEmail, setSavingEmail] = useState(false);
  const [emailMessage, setEmailMessage] = useState<string | null>(null);
  const [emailError, setEmailError] = useState<string | null>(null);

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordMessage, setPasswordMessage] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);

  const isStudent = roles.includes('student');

  const loadStudentData = async (userId: string) => {
    const [{ data: spData }, { data: ctxData }] = await Promise.all([
      supabase.from('student_profiles').select('*').eq('user_id', userId).maybeSingle(),
      supabase.rpc('get_my_student_academic_context'),
    ]);

    if (spData) {
      const sp = spData as StudentProfileRow;
      setStudentProfile(sp);
      setSkills(sp.skills || '');
      setEmergencyContact(sp.emergency_contact || '');
      setResidentialAddress(sp.residential_address || '');
      setCareerInterests(sp.career_interests || '');
    }
    if (ctxData) {
      const ctx = ctxData as StudentAcademicContext;
      setAcademicContext(ctx);
      if (ctx.residential_address) setResidentialAddress(ctx.residential_address);
      if (ctx.career_interests) setCareerInterests(ctx.career_interests);
    }
  };

  useEffect(() => {
    setFullName(user?.full_name || '');
    setPhone(user?.phone || '');
    if (user?.id && isStudent) {
      loadStudentData(user.id);
    }
  }, [user, isStudent]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileMessage(null);
    setProfileError(null);

    if (fullName.trim().length < 2) {
      setProfileError('Full name must be at least 2 characters.');
      return;
    }

    setSavingProfile(true);
    const { error } = await supabase.rpc('update_my_profile', {
      p_full_name: fullName.trim(),
      p_phone: phone.trim(),
      p_skills: isStudent ? skills.trim() : null,
      p_emergency_contact: isStudent ? emergencyContact.trim() : null,
      p_residential_address: isStudent ? residentialAddress.trim() : null,
      p_career_interests: isStudent ? careerInterests.trim() : null,
    });
    setSavingProfile(false);

    if (error) {
      setProfileError(error.message);
      return;
    }

    await refreshProfile();
    if (user?.id && isStudent) {
      await loadStudentData(user.id);
    }
    setProfileMessage('Your profile has been updated in PostgreSQL.');
  };

  const handleUploadCv = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !user?.id) return;
    setCvMessage(null);
    setCvError(null);

    const allowedExt = ['.pdf', '.doc', '.docx'];
    const lowerName = file.name.toLowerCase();
    if (!allowedExt.some((ext) => lowerName.endsWith(ext))) {
      setCvError('Please upload a PDF, DOC, or DOCX CV file.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setCvError('CV file size must be 5 MB or less.');
      return;
    }

    setCvUploading(true);
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
    const storagePath = `${user.id}/cv-${Date.now()}-${safeName}`;

    const { error: uploadErr } = await supabase.storage
      .from('student-documents')
      .upload(storagePath, file, { upsert: true });

    if (uploadErr) {
      setCvUploading(false);
      setCvError(uploadErr.message);
      return;
    }

    const { error: rpcErr } = await supabase.rpc('update_my_student_cv', {
      p_storage_path: storagePath,
      p_file_name: file.name,
    });
    setCvUploading(false);

    if (rpcErr) {
      setCvError(rpcErr.message);
      return;
    }

    await loadStudentData(user.id);
    setCvMessage(`Uploaded CV "${file.name}" securely.`);
    e.target.value = '';
  };

  const handleDownloadCv = async () => {
    const path = academicContext?.cv_storage_path || studentProfile?.cv_storage_path;
    if (!path) return;
    setCvError(null);
    const { data, error } = await supabase.storage
      .from('student-documents')
      .createSignedUrl(path, 60);
    if (error || !data?.signedUrl) {
      setCvError(error?.message || 'Unable to generate temporary CV download link.');
      return;
    }
    window.open(data.signedUrl, '_blank', 'noopener,noreferrer');
  };

  const handleChangeEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    setEmailMessage(null);
    setEmailError(null);

    const normalized = newEmail.trim().toLowerCase();
    if (!normalized || !normalized.includes('@')) {
      setEmailError('Enter a valid personal or university email address.');
      return;
    }
    if (normalized === (user?.email || '').toLowerCase()) {
      setEmailError('New email address must differ from your current email.');
      return;
    }

    setSavingEmail(true);
    const { error } = await supabase.auth.updateUser({ email: normalized });
    setSavingEmail(false);

    if (error) {
      setEmailError(error.message);
      return;
    }

    setNewEmail('');
    setEmailMessage(
      'Email update requested. Confirm the verification link sent to your email address to synchronize your account.'
    );
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordMessage(null);
    setPasswordError(null);

    if (newPassword.length < 8) {
      setPasswordError('New password must be at least 8 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError('Password confirmation does not match.');
      return;
    }

    setSavingPassword(true);
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    setSavingPassword(false);

    if (error) {
      setPasswordError(error.message);
      return;
    }

    setNewPassword('');
    setConfirmPassword('');
    setPasswordMessage('Your password has been updated.');
  };

  return (
    <div className="space-y-6">
      <div className="pb-3 border-b border-slate-200">
        <h2 className="text-xl font-bold text-[#002B49]">Account & Personal Profile</h2>
        <p className="text-xs text-slate-500 mt-0.5">
          Manage your university contact information, student readiness details, and security credentials
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <User className="h-4 w-4 text-teal-600" />
              <span>Personal Profile Details</span>
            </CardTitle>
          </CardHeader>

          {profileError && (
            <div className="mb-4 rounded-lg bg-rose-50 p-3 text-xs text-rose-700 border border-rose-200 flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{profileError}</span>
            </div>
          )}

          {profileMessage && (
            <div className="mb-4 rounded-lg bg-emerald-50 p-3 text-xs text-emerald-800 border border-emerald-200 flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{profileMessage}</span>
            </div>
          )}

          <form onSubmit={handleSaveProfile} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="prof-name" className="block text-xs font-semibold text-slate-700">
                  Full Name {isStudent ? '(Class List Locked)' : '*'}
                </label>
                <input
                  id="prof-name"
                  type="text"
                  required
                  disabled={isStudent}
                  value={isStudent ? academicContext?.full_name || fullName : fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className={
                    isStudent
                      ? 'mt-1 block w-full rounded-lg border border-slate-200 bg-slate-100 px-3 py-2 text-xs text-slate-500'
                      : 'mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#002B49]'
                  }
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Email Address (Verified Identity)
                </label>
                <input
                  type="email"
                  disabled
                  value={user?.email || ''}
                  className="mt-1 block w-full rounded-lg border border-slate-200 bg-slate-100 px-3 py-2 text-xs text-slate-500"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="prof-phone" className="block text-xs font-semibold text-slate-700">
                  Phone Number {isStudent && '*'}
                </label>
                <input
                  id="prof-phone"
                  type="text"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+232 76 543210"
                  className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#002B49]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Authorized System Roles
                </label>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {roles.map((r) => (
                    <span
                      key={r}
                      className="inline-flex items-center rounded bg-[#002B49]/10 px-2.5 py-1 text-xs font-bold text-[#002B49]"
                    >
                      {ROLE_LABELS[r]}
                    </span>
                  ))}
                </div>
              </div>
            </div>

            {isStudent && (academicContext || studentProfile) && (
              <div className="pt-4 mt-4 border-t border-slate-100 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-teal-700">
                    <GraduationCap className="h-4 w-4" />
                    <span>Academic Record (Class List Verified — Read-Only)</span>
                  </div>
                  {academicContext?.activation_status && (
                    <StatusBadge status={academicContext.activation_status} />
                  )}
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 rounded-xl bg-slate-50 p-3.5 border border-slate-200 text-xs">
                  <div>
                    <span className="text-slate-500">Student ID</span>
                    <p className="font-mono font-bold text-[#002B49] mt-0.5">
                      {academicContext?.student_number || studentProfile?.student_number}
                    </p>
                  </div>
                  <div>
                    <span className="text-slate-500">Class Assignment</span>
                    <p className="font-bold text-slate-900 mt-0.5">
                      {academicContext?.class_code
                        ? `${academicContext.class_code}`
                        : 'Pending Class Sync'}
                    </p>
                    {academicContext?.class_name && (
                      <p className="text-[11px] text-slate-500 truncate" title={academicContext.class_name}>
                        {academicContext.class_name}
                      </p>
                    )}
                  </div>
                  <div>
                    <span className="text-slate-500">Level, Semester &amp; Year</span>
                    <p className="font-bold text-slate-900 mt-0.5">
                      Year {academicContext?.year_of_study ?? studentProfile?.year_of_study} • Sem{' '}
                      {academicContext?.semester ?? studentProfile?.semester ?? 8}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {academicContext?.academic_level || 'Undergraduate'} •{' '}
                      {academicContext?.academic_year || studentProfile?.academic_year || '2025/2026'}
                    </p>
                  </div>
                  <div>
                    <span className="text-slate-500">Standing (GPA / Credits)</span>
                    <p className="font-bold text-slate-900 mt-0.5">
                      {academicContext?.gpa ?? studentProfile?.gpa ?? 'N/A'} GPA
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {academicContext?.credits_completed ?? studentProfile?.credits_completed ?? 0} credits
                    </p>
                  </div>
                  <div className="col-span-2">
                    <span className="text-slate-500">Faculty &amp; Department</span>
                    <p className="font-semibold text-slate-900 mt-0.5">
                      {academicContext?.faculty || studentProfile?.faculty}
                    </p>
                    {academicContext?.department && (
                      <p className="text-[11px] text-slate-500">{academicContext.department}</p>
                    )}
                  </div>
                  <div className="col-span-2">
                    <span className="text-slate-500">Programme</span>
                    <p className="font-semibold text-slate-900 mt-0.5">
                      {academicContext?.programme || studentProfile?.programme}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label
                      htmlFor="prof-address"
                      className="block text-xs font-semibold text-slate-700"
                    >
                      Residential Address (Freetown / District)
                    </label>
                    <input
                      id="prof-address"
                      type="text"
                      value={residentialAddress}
                      onChange={(e) => setResidentialAddress(e.target.value)}
                      placeholder="e.g. 24 Wilkinson Road, Freetown"
                      className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#002B49]"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="prof-emergency"
                      className="block text-xs font-semibold text-slate-700"
                    >
                      Emergency Contact * (Required before submitting application)
                    </label>
                    <input
                      id="prof-emergency"
                      type="text"
                      value={emergencyContact}
                      onChange={(e) => setEmergencyContact(e.target.value)}
                      placeholder="Name and phone number"
                      className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#002B49]"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="prof-interests"
                    className="block text-xs font-semibold text-slate-700"
                  >
                    Career Interests &amp; Preferred Placement Domains
                  </label>
                  <input
                    id="prof-interests"
                    type="text"
                    value={careerInterests}
                    onChange={(e) => setCareerInterests(e.target.value)}
                    placeholder="e.g. FinTech Software Engineering, Telecommunications Networks, Cloud Security"
                    className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#002B49]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="prof-skills"
                    className="block text-xs font-semibold text-slate-700"
                  >
                    Technical &amp; Professional Skills * (Required before submitting application)
                  </label>
                  <textarea
                    id="prof-skills"
                    rows={2}
                    value={skills}
                    onChange={(e) => setSkills(e.target.value)}
                    placeholder="e.g. React, TypeScript, SQL, Networking, UI/UX Design"
                    className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#002B49]"
                  />
                </div>

                {/* Private Student CV Upload */}
                <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-semibold text-slate-800">
                      <FileText className="h-4 w-4 text-teal-700" />
                      <span>Curriculum Vitae (CV / Resume)</span>
                    </div>
                    {(academicContext?.cv_storage_path || studentProfile?.cv_storage_path) && (
                      <Button type="button" variant="outline" size="xs" onClick={handleDownloadCv}>
                        <Download className="h-3.5 w-3.5" />
                        <span>
                          {academicContext?.cv_file_name ||
                            studentProfile?.cv_file_name ||
                            'Download CV'}
                        </span>
                      </Button>
                    )}
                  </div>

                  {cvError && <p className="text-[11px] text-rose-700 font-medium">{cvError}</p>}
                  {cvMessage && (
                    <p className="text-[11px] text-emerald-700 font-medium">{cvMessage}</p>
                  )}

                  <div className="flex flex-wrap items-center gap-3">
                    <label
                      htmlFor="cv-upload-input"
                      className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-[#002B49] hover:bg-slate-50 cursor-pointer"
                    >
                      <Upload className="h-3.5 w-3.5 text-teal-700" />
                      <span>{cvUploading ? 'Uploading...' : 'Upload PDF / DOCX CV'}</span>
                    </label>
                    <input
                      id="cv-upload-input"
                      type="file"
                      accept=".pdf,.doc,.docx"
                      disabled={cvUploading}
                      onChange={handleUploadCv}
                      className="sr-only"
                    />
                    <span className="text-[11px] text-slate-500">
                      Max 5 MB • Stored privately in your student dossier
                    </span>
                  </div>
                </div>
              </div>
            )}

            <div className="pt-2">
              <Button type="submit" variant="primary" size="md" isLoading={savingProfile}>
                Save Profile Changes
              </Button>
            </div>
          </form>
        </Card>

        {/* Security Credentials Column: Email Update + Password Change */}
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2">
                <Mail className="h-4 w-4 text-teal-600" />
                <span>Update Account Email</span>
              </CardTitle>
            </CardHeader>

            <p className="text-[11px] text-slate-500 mb-3 leading-relaxed">
              Current login email:{' '}
              <span className="font-mono font-semibold text-slate-700">{user?.email}</span>
            </p>

            {emailError && (
              <div className="mb-3 rounded-lg bg-rose-50 p-3 text-xs text-rose-700 border border-rose-200">
                {emailError}
              </div>
            )}

            {emailMessage && (
              <div className="mb-3 rounded-lg bg-emerald-50 p-3 text-xs text-emerald-800 border border-emerald-200">
                {emailMessage}
              </div>
            )}

            <form onSubmit={handleChangeEmail} className="space-y-3">
              <div>
                <label htmlFor="new-email" className="block text-xs font-semibold text-slate-700">
                  New Personal / Account Email
                </label>
                <input
                  id="new-email"
                  type="email"
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  placeholder="newname@gmail.com"
                  className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#002B49]"
                />
              </div>

              <Button type="submit" variant="outline" size="md" className="w-full" isLoading={savingEmail}>
                Update Email Address
              </Button>
            </form>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2">
                <Lock className="h-4 w-4 text-teal-600" />
                <span>Change Password</span>
              </CardTitle>
            </CardHeader>

          {passwordError && (
            <div className="mb-4 rounded-lg bg-rose-50 p-3 text-xs text-rose-700 border border-rose-200">
              {passwordError}
            </div>
          )}

          {passwordMessage && (
            <div className="mb-4 rounded-lg bg-emerald-50 p-3 text-xs text-emerald-800 border border-emerald-200">
              {passwordMessage}
            </div>
          )}

          <form onSubmit={handleChangePassword} className="space-y-4">
            <div>
              <label htmlFor="new-pw" className="block text-xs font-semibold text-slate-700">
                New Password (min 8 chars)
              </label>
              <input
                id="new-pw"
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#002B49]"
              />
            </div>

            <div>
              <label htmlFor="confirm-pw" className="block text-xs font-semibold text-slate-700">
                Confirm New Password
              </label>
              <input
                id="confirm-pw"
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#002B49]"
              />
            </div>

            <Button type="submit" variant="outline" size="md" className="w-full" isLoading={savingPassword}>
              Update Password
            </Button>
          </form>
        </Card>
        </div>
      </div>
    </div>
  );
};

