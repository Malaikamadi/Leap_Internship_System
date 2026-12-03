import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../contexts/AuthContext';
import { Button } from '../../components/ui/Button';
import { PasswordInput } from '../../components/ui/PasswordInput';
import { AlertCircle, ArrowLeft, ArrowRight, CheckCircle2, KeyRound } from 'lucide-react';

export const ResetPasswordPage: React.FC = () => {
  const navigate = useNavigate();
  const { session, clearPasswordRecovery } = useAuth();

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!session) {
      setError(
        'Your password recovery session has expired or is missing. Please request a new password reset link from Sign In.'
      );
      return;
    }
    if (newPassword.length < 8) {
      setError('New password must be at least 8 characters long.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setSubmitting(true);
    const { error: updateErr } = await supabase.auth.updateUser({ password: newPassword });
    setSubmitting(false);

    if (updateErr) {
      setError(updateErr.message);
      return;
    }

    clearPasswordRecovery();
    await supabase.auth.signOut();
    setDone(true);
  };

  return (
    <div className="min-h-screen bg-[#f7f9fb] flex flex-col">
      <div className="h-1 w-full bg-[#002B49]" />

      <div className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <Link
            to="/login"
            className="inline-flex items-center gap-2 text-xs font-semibold text-slate-600 hover:text-[#002B49] transition-colors"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back to Sign In</span>
          </Link>
          <span className="text-[11px] font-medium text-slate-500 hidden sm:inline">
            Limkokwing University of Creative Technology — Sierra Leone
          </span>
        </div>
      </div>

      <div className="flex-1 flex items-center justify-center p-4 sm:p-6 lg:p-8 leap-geo-grid">
        <div className="w-full max-w-md bg-white rounded-lg border border-slate-200 shadow-card p-6 sm:p-8 leap-page-enter">
          <div className="flex items-center gap-3.5 pb-5 border-b border-slate-100">
            <img
              src="/limkokwing-logo.png"
              alt="Limkokwing University Sierra Leone"
              className="h-11 w-auto object-contain"
            />
            <div>
              <p className="text-[10px] font-bold uppercase tracking-wider text-teal-700">
                Account Recovery
              </p>
              <h1 className="text-lg font-bold text-[#002B49] leading-tight">
                Reset Your Password
              </h1>
            </div>
          </div>

          {done ? (
            <div className="mt-6 space-y-4 text-center">
              <div className="mx-auto h-11 w-11 rounded-md bg-emerald-100 text-emerald-700 flex items-center justify-center">
                <CheckCircle2 className="h-5 w-5" />
              </div>
              <p className="text-xs text-slate-700 leading-relaxed">
                Your password has been updated securely. Sign in using your registered email address
                and new password.
              </p>
              <Button
                type="button"
                variant="primary"
                size="md"
                className="w-full"
                onClick={() =>
                  navigate('/login', {
                    state: {
                      registrationMessage: 'Password updated. Sign in with your new password.',
                    },
                  })
                }
              >
                <span>Proceed to Sign In</span>
                <ArrowRight className="h-4 w-4" />
              </Button>
            </div>
          ) : (
            <>
              {error && (
                <div
                  role="alert"
                  className="mt-4 rounded-md bg-rose-50 p-3 text-xs text-rose-800 flex items-start gap-2 border border-rose-200"
                >
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-rose-600" />
                  <span>{error}</span>
                </div>
              )}

              {!session && (
                <div className="mt-4 rounded-md bg-amber-50 p-3 text-xs text-amber-900 border border-amber-200">
                  Open this page directly from your password reset email link, or request a fresh
                  reset link on the Sign In page.
                </div>
              )}

              <form onSubmit={handleReset} className="mt-5 space-y-4">
                <PasswordInput
                  id="reset-new-password"
                  label="New Password * (min 8 chars)"
                  required
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Enter a strong new password"
                />
                <PasswordInput
                  id="reset-confirm-password"
                  label="Confirm New Password *"
                  required
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Repeat new password"
                />

                <Button
                  type="submit"
                  variant="primary"
                  size="md"
                  className="w-full"
                  isLoading={submitting}
                >
                  <KeyRound className="h-4 w-4" />
                  <span>Save New Password</span>
                </Button>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
