import React, { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Briefcase, Mail, ArrowRight, ArrowLeft, CheckCircle2 } from 'lucide-react';
import { useJob } from '../context/JobContext';

// Step 1 of a password reset: ask for the account email and send the reset
// link. Step 2 is ResetPasswordPage, where that link lands.
//
// Supabase only lets the same email request a reset once a minute, so the
// "resend" button waits out that window instead of producing an error.
const RESEND_COOLDOWN_SECONDS = 60;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const ForgotPasswordPage: React.FC = () => {
  const location = useLocation();
  const { resetPassword } = useJob();
  const [email, setEmail] = useState((location.state as { email?: string } | null)?.email || '');
  const [sentTo, setSentTo] = useState('');
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setTimeout(() => setCooldown((s) => s - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  const send = async (target: string) => {
    setError('');
    const trimmed = target.trim();
    if (!EMAIL_PATTERN.test(trimmed)) {
      setError('Please enter a valid email address.');
      return;
    }
    setSending(true);
    const result = await resetPassword(trimmed);
    setSending(false);
    if (result.error) {
      // e.g. "For security purposes, you can only request this after 42 seconds."
      setError(result.error);
      const wait = Number(result.error.match(/after (\d+) seconds?/)?.[1]);
      if (wait > 0) setCooldown(wait);
      return;
    }
    setSentTo(trimmed);
    setCooldown(RESEND_COOLDOWN_SECONDS);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    send(email);
  };

  return (
    <div className="min-h-[85vh] flex items-center justify-center py-12 px-4 sm:px-6 lg:px-8 bg-slate-50/50 dark:bg-slate-950 transition-colors">
      <div className="max-w-md w-full">
        <div className="text-center mb-8">
          <Link to="/" className="inline-flex items-center gap-2.5 mb-4 group">
            <div className="w-10 h-10 rounded-2xl bg-indigo-600 text-white flex items-center justify-center shadow-md group-hover:scale-105 transition-transform">
              <Briefcase className="w-5 h-5" />
            </div>
            <span className="font-bold text-xl text-slate-900 dark:text-white">
              Hire<span className="text-indigo-600 dark:text-indigo-400">Stack</span>
            </span>
          </Link>
          <h2 className="text-2xl font-extrabold text-slate-900 dark:text-white tracking-tight">
            {sentTo ? 'Check your email' : 'Forgot your password?'}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {sentTo
              ? 'We sent you a link to set a new password.'
              : "Enter the email you signed up with and we'll send you a link to reset it."}
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 p-7 sm:p-8 shadow-sm">
          {error && (
            <div className="mb-4 p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900 text-rose-600 dark:text-rose-400 text-xs">
              {error}
            </div>
          )}

          {sentTo ? (
            <div className="space-y-4">
              <div className="flex gap-2 p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-emerald-700 dark:text-emerald-400 text-xs">
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                {/* Deliberately doesn't confirm whether the account exists. */}
                <span>
                  If an account exists for <strong>{sentTo}</strong>, a reset link is on its way. It expires in 1 hour
                  and works once. Check your spam folder if you don't see it.
                </span>
              </div>
              <button
                type="button"
                onClick={() => send(sentTo)}
                disabled={sending || cooldown > 0}
                className="w-full py-2.5 px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700/80 transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {sending ? 'Sending...' : cooldown > 0 ? `Resend link in ${cooldown}s` : 'Resend link'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setSentTo('');
                  setError('');
                }}
                className="w-full text-xs text-indigo-600 dark:text-indigo-400 hover:underline"
              >
                Use a different email
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Email</label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                    autoFocus
                    autoComplete="email"
                    placeholder="example@gmail.com"
                    className="w-full text-xs pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 text-slate-900 dark:text-slate-100 focus:outline-hidden focus:ring-2 focus:ring-indigo-500/30"
                  />
                </div>
              </div>
              <button
                type="submit"
                disabled={sending || cooldown > 0}
                className="w-full mt-2 py-2.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 active:bg-indigo-800 text-white font-semibold text-xs shadow-xs transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              >
                <span>{sending ? 'Sending...' : cooldown > 0 ? `Try again in ${cooldown}s` : 'Send reset link'}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </form>
          )}

          <div className="mt-6 pt-5 border-t border-slate-100 dark:border-slate-800 text-center">
            <Link
              to="/login"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back to Sign In
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
};
