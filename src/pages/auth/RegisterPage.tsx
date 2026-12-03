import React, { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { supabase } from '../../lib/supabase';
import { Button } from '../../components/ui/Button';
import { PasswordInput } from '../../components/ui/PasswordInput';
import { MiniTechOrbital } from '../../components/landing/GlobalTechBackdrop';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  GraduationCap,
  KeyRound,
  Mail,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';

export const RegisterPage: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const inviteToken = (searchParams.get('invite') || '').trim();
  const paramStudentId = (searchParams.get('student_id') || '').trim().toUpperCase();
  const paramEmail = (searchParams.get('email') || '').trim().toLowerCase();

  const [studentId, setStudentId] = useState(paramStudentId);
  const [email, setEmail] = useState(paramEmail);
  const [activationCode, setActivationCode] = useState(inviteToken);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [acceptedTerms, setAcceptedTerms] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [resending, setResending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resendInfo, setResendInfo] = useState<string | null>(null);
  const [registeredComplete, setRegisteredComplete] = useState(false);
  const [pendingEmailConfirmation, setPendingEmailConfirmation] = useState(false);

  const effectiveSecret = activationCode.trim() || inviteToken;

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setResendInfo(null);

    const trimmedStudentId = studentId.trim().toUpperCase();
    const trimmedEmail = email.trim().toLowerCase();

    if (trimmedStudentId.length < 3) {
      setError('Please enter a valid University Student ID.');
      return;
    }
    if (!trimmedEmail || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(trimmedEmail)) {
      setError('Please enter a valid personal email address (e.g. Gmail, Outlook, Yahoo, iCloud).');
      return;
    }
    if (!effectiveSecret) {
      setError(
        'Please enter the Activation Code provided by your Class Supervisor (or open your invitation link).'
      );
      return;
    }
    if (password.length < 8) {
      setError('Password must be at least 8 characters long.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    if (!acceptedTerms) {
      setError('Please accept the Digital LEAP Terms and Conditions to continue.');
      return;
    }

    setSubmitting(true);

    // 1. Pre-check Student ID + activation credential + email eligibility (non-enumerating, rate-limited)
    const { data: candidateData, error: checkErr } = await supabase.rpc(
      'verify_student_activation_candidate',
      {
        p_student_number: trimmedStudentId,
        p_email: trimmedEmail,
        p_activation_secret: effectiveSecret,
      }
    );

    if (checkErr) {
      setSubmitting(false);
      setError(checkErr.message);
      return;
    }

    const candidate = candidateData as { ok: boolean; error?: string } | null;
    if (!candidate || !candidate.ok) {
      setSubmitting(false);
      setError(
        candidate?.error ||
          'We could not verify your Student ID, activation credential, and email combination. Please confirm your details with your Class Supervisor.'
      );
      return;
    }

    // 2. Create account via Supabase Auth using personal email.
    // The database trigger atomically validates & consumes the single-use activation credential,
    // populates academic attributes from the verified class enrolment, and activates STUDENT access.
    const { data, error: signUpErr } = await supabase.auth.signUp({
      email: trimmedEmail,
      password,
      options: {
        emailRedirectTo: `${window.location.origin}/login`,
        data: {
          student_number: trimmedStudentId,
          activation_secret: effectiveSecret,
        },
      },
    });

    if (signUpErr || !data.user) {
      setSubmitting(false);
      setError(signUpErr?.message || 'Account activation failed. Please verify your details.');
      return;
    }

    const requiresEmailConfirm = !data.session && !data.user.email_confirmed_at;
    setPendingEmailConfirmation(requiresEmailConfirm);

    if (data.session) {
      await supabase.auth.signOut();
    }

    setSubmitting(false);
    setRegisteredComplete(true);
  };

  const handleResendConfirmation = async () => {
    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedEmail) return;
    setResending(true);
    setError(null);
    setResendInfo(null);

    const { error: resendErr } = await supabase.auth.resend({
      type: 'signup',
      email: trimmedEmail,
      options: { emailRedirectTo: `${window.location.origin}/login` },
    });

    setResending(false);
    if (resendErr) {
      setError(resendErr.message);
      return;
    }
    setResendInfo(
      `A fresh verification email has been sent to ${trimmedEmail}. Click the link to confirm ownership of your personal email.`
    );
  };

  return (
    <div className="min-h-screen bg-[#f7f9fb] flex flex-col">
      <div className="h-1 w-full bg-[#002B49]" />

      {/* Top Navigation Bar */}
      <div className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <Link
            to="/"
            className="inline-flex items-center gap-2 text-xs font-semibold text-slate-600 hover:text-[#002B49] transition-colors"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back to Home</span>
          </Link>
          <span className="text-[11px] font-medium text-slate-500 hidden sm:inline">
            Limkokwing University of Creative Technology — Sierra Leone
          </span>
        </div>
      </div>

      {/* Main Split Activation Card */}
      <div className="flex-1 flex items-center justify-center p-4 sm:p-6 lg:p-8 leap-geo-grid">
        <div className="w-full max-w-4xl grid grid-cols-1 lg:grid-cols-12 rounded-lg border border-slate-200/90 bg-white shadow-xl shadow-[#002B49]/[0.06] overflow-hidden leap-page-enter">
          {/* Left Institutional Verification Panel */}
          <div className="lg:col-span-5 bg-[#002B49] bg-gradient-to-br from-[#00182b] via-[#002B49] to-[#02223a] text-white p-7 sm:p-8 flex flex-col justify-between relative overflow-hidden">
            <div
              className="pointer-events-none absolute inset-0 leap-geo-grid-dark"
              aria-hidden="true"
            />
            <div
              className="pointer-events-none absolute inset-x-0 top-0 h-24 leap-scan-line"
              aria-hidden="true"
            />
            <MiniTechOrbital className="absolute -right-14 -bottom-14 h-56 w-56 opacity-70" />

            <div className="relative z-10 space-y-6">
              <div className="flex items-center gap-3 leap-stagger-1">
                <img
                  src="/limkokwing-logo.png"
                  alt="Limkokwing University Sierra Leone"
                  className="h-12 w-auto bg-white rounded p-1 object-contain"
                />
                <div className="border-l border-white/20 pl-3">
                  <p className="text-[10px] font-mono font-bold uppercase tracking-widest text-teal-300 flex items-center gap-1.5">
                    <span className="h-1.5 w-1.5 rounded-full bg-teal-400 animate-pulse" />
                    <span>Verified Class Lists</span>
                  </p>
                  <p className="text-xs font-semibold text-white">
                    Secure Student Account Activation
                  </p>
                </div>
              </div>

              <div className="space-y-2.5 leap-stagger-2">
                <h2 className="text-lg font-bold leading-snug text-white">
                  Supervisor-Managed Student Verification
                </h2>
                <p className="text-xs text-slate-300 leading-relaxed">
                  Activate your student portal account using your personal email address (Gmail,
                  Outlook, Yahoo, iCloud, or other valid provider) and the activation invitation or
                  code issued by your Class Supervisor.
                </p>
              </div>

              <ol className="space-y-3 pt-2 text-xs text-slate-200 border-t border-white/15 leap-stagger-3">
                <li className="flex items-start gap-2.5">
                  <span className="font-mono text-[10px] font-bold bg-teal-600/30 border border-teal-400/40 text-teal-200 px-1.5 py-0.5 rounded shrink-0">
                    01
                  </span>
                  <span>
                    Confirm your Student ID matches an approved enrollment on your Verified Class
                    List.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="font-mono text-[10px] font-bold bg-teal-600/30 border border-teal-400/40 text-teal-200 px-1.5 py-0.5 rounded shrink-0">
                    02
                  </span>
                  <span>
                    Verify ownership of your personal email address and create your portal password.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="font-mono text-[10px] font-bold bg-teal-600/30 border border-teal-400/40 text-teal-200 px-1.5 py-0.5 rounded shrink-0">
                    03
                  </span>
                  <span>
                    Your Faculty, Programme, Academic Level, and Class are populated automatically.
                  </span>
                </li>
              </ol>
            </div>

            <div className="relative z-10 mt-8 pt-4 border-t border-white/15 text-[11px] text-slate-300 flex items-start gap-2">
              <ShieldCheck className="h-4 w-4 text-teal-300 shrink-0 mt-0.5" />
              <span>
                Single-use activation credentials protect student identity and prevent unauthorized
                or duplicate account registration.
              </span>
            </div>
          </div>

          {/* Right Form Panel */}
          <div className="lg:col-span-7 p-7 sm:p-9 flex flex-col justify-center">
            <div className="pb-4 border-b border-slate-100">
              <p className="text-[10px] font-mono font-bold uppercase tracking-widest text-teal-700">
                Secure Student Account Activation
              </p>
              <h1 className="text-xl font-bold text-[#002B49] tracking-tight mt-0.5">
                Create Student Account
              </h1>
              <p className="text-xs text-slate-500 mt-1">
                Verified Class List enrollment and a valid activation invitation or code are
                required.
              </p>
            </div>

            {registeredComplete ? (
              <div className="mt-6 space-y-5">
                <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-4 flex items-start gap-3">
                  <CheckCircle2 className="h-5 w-5 text-emerald-700 shrink-0 mt-0.5" />
                  <div className="text-xs text-emerald-950 space-y-1">
                    <p className="font-bold">
                      {pendingEmailConfirmation
                        ? 'Verification Email Sent to Your Personal Inbox'
                        : 'Student Account Activated'}
                    </p>
                    <p className="leading-relaxed">
                      {pendingEmailConfirmation ? (
                        <>
                          Your Student ID (<strong>{studentId.trim().toUpperCase()}</strong>) was
                          matched to your Verified Class List. Click the verification link sent to{' '}
                          <strong>{email.trim().toLowerCase()}</strong> before signing in.
                        </>
                      ) : (
                        <>
                          Your Student ID (<strong>{studentId.trim().toUpperCase()}</strong>) has
                          been verified against your class list, and your account is active for{' '}
                          <strong>{email.trim().toLowerCase()}</strong>.
                        </>
                      )}
                    </p>
                  </div>
                </div>

                {resendInfo && (
                  <div className="rounded-md border border-teal-200 bg-teal-50 p-3 text-xs text-teal-900">
                    {resendInfo}
                  </div>
                )}

                {error && (
                  <div className="rounded-md border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
                    {error}
                  </div>
                )}

                <div className="flex flex-col sm:flex-row gap-2.5">
                  <Button
                    type="button"
                    variant="primary"
                    size="md"
                    className="flex-1"
                    onClick={() =>
                      navigate('/login', {
                        state: {
                          registeredEmail: email.trim().toLowerCase(),
                          registrationMessage: pendingEmailConfirmation
                            ? 'Confirm ownership of your personal email via the verification link sent to your inbox, then sign in.'
                            : 'Account activated. Sign in with your personal email and password.',
                        },
                      })
                    }
                  >
                    <span>Proceed to Sign In</span>
                    <ArrowRight className="h-4 w-4" />
                  </Button>

                  {pendingEmailConfirmation && (
                    <Button
                      type="button"
                      variant="outline"
                      size="md"
                      isLoading={resending}
                      onClick={handleResendConfirmation}
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      <span>Resend Verification Email</span>
                    </Button>
                  )}
                </div>
              </div>
            ) : (
              <>
                {inviteToken && (
                  <div className="mt-4 rounded-md bg-teal-50 p-3 text-xs text-teal-900 flex items-start gap-2 border border-teal-200">
                    <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5 text-teal-700" />
                    <span>
                      Activation invitation link detected. Enter your <strong>Student ID</strong> and{' '}
                      <strong>Personal Email</strong> below to verify your identity and set your
                      password.
                    </span>
                  </div>
                )}

                {error && (
                  <div
                    role="alert"
                    className="mt-4 rounded-md bg-rose-50 p-3 text-xs text-rose-800 flex items-start gap-2 border border-rose-200"
                  >
                    <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-rose-600" />
                    <span>{error}</span>
                  </div>
                )}

                <form className="mt-5 space-y-4" onSubmit={handleRegister}>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label
                        htmlFor="reg-student-id"
                        className="block text-xs font-semibold text-slate-700 mb-1.5"
                      >
                        Student ID *
                      </label>
                      <div className="relative">
                        <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                          <GraduationCap className="h-4 w-4 text-slate-400" />
                        </div>
                        <input
                          id="reg-student-id"
                          type="text"
                          required
                          value={studentId}
                          onChange={(e) => setStudentId(e.target.value)}
                          placeholder="LUCT-SL-2026-0101"
                          className="block w-full pl-9 pr-3 py-2.5 text-xs sm:text-sm font-mono border border-slate-300 rounded-lg bg-white text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#002B49] focus:ring-2 focus:ring-[#002B49]/15 transition-colors uppercase"
                        />
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor="reg-email"
                        className="block text-xs font-semibold text-slate-700 mb-1.5"
                      >
                        Personal Email Address *
                      </label>
                      <div className="relative">
                        <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                          <Mail className="h-4 w-4 text-slate-400" />
                        </div>
                        <input
                          id="reg-email"
                          type="email"
                          required
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder="yourname@gmail.com"
                          className="block w-full pl-9 pr-3 py-2.5 text-xs sm:text-sm border border-slate-300 rounded-lg bg-white text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#002B49] focus:ring-2 focus:ring-[#002B49]/15 transition-colors"
                        />
                      </div>
                    </div>
                  </div>

                  {!inviteToken && (
                    <div>
                      <label
                        htmlFor="reg-activation-code"
                        className="block text-xs font-semibold text-slate-700 mb-1.5"
                      >
                        Registration Code *
                      </label>
                      <div className="relative">
                        <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                          <KeyRound className="h-4 w-4 text-slate-400" />
                        </div>
                        <input
                          id="reg-activation-code"
                          type="text"
                          required
                          value={activationCode}
                          onChange={(e) => setActivationCode(e.target.value)}
                          placeholder="LEAP-XXXX-YYYY (from your invitation email or supervisor)"
                          className="block w-full pl-9 pr-3 py-2.5 text-xs sm:text-sm font-mono border border-slate-300 rounded-lg bg-white text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#002B49] focus:ring-2 focus:ring-[#002B49]/15 transition-colors uppercase"
                        />
                      </div>
                      <p className="mt-1 text-[11px] text-slate-500">
                        Your personal email above must match the approved email address on your
                        class list.
                      </p>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <PasswordInput
                      id="reg-password"
                      label="Password * (min 8 chars)"
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Create a password"
                    />
                    <PasswordInput
                      id="reg-confirm-password"
                      label="Confirm Password *"
                      required
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Repeat password"
                    />
                  </div>

                  <label
                    htmlFor="reg-terms"
                    className="flex items-start gap-2.5 text-xs text-slate-700 cursor-pointer pt-1"
                  >
                    <input
                      id="reg-terms"
                      type="checkbox"
                      checked={acceptedTerms}
                      onChange={(e) => setAcceptedTerms(e.target.checked)}
                      className="mt-0.5 rounded border-slate-300 text-[#002B49] focus:ring-[#002B49]"
                    />
                    <span>
                      I confirm this personal email belongs to me and accept the Digital LEAP
                      Internship System{' '}
                      <strong className="text-[#002B49]">Terms and Conditions</strong>. *
                    </span>
                  </label>

                  <Button
                    type="submit"
                    variant="primary"
                    size="md"
                    className="w-full py-2.5"
                    isLoading={submitting}
                  >
                    <span>Activate Account &amp; Verify Email</span>
                    <ArrowRight className="h-4 w-4" />
                  </Button>
                </form>

                <div className="mt-6 pt-4 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600">
                  <span>Already activated your account?</span>
                  <Link
                    to="/login"
                    className="font-bold text-teal-700 hover:text-[#002B49] hover:underline"
                  >
                    Sign In
                  </Link>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
