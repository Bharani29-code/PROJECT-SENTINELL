import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { AuthLayout } from '../layouts/AuthLayout';
import { apiRequest, ApiError } from '../api/client';

export function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ message: string; demoResetToken?: string } | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const data = await apiRequest<{ message: string; demoResetToken?: string }>(
        '/auth/forgot-password',
        {
          method: 'POST',
          skipAuthRefresh: true,
          body: JSON.stringify({ email })
        }
      );
      setResult(data);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to generate reset token.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthLayout
      title="Reset Password Request"
      subtitle="Enter your registered operator email to generate a secure password reset token."
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="rounded-md border border-red-500/40 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-600 dark:text-red-400">
            {error}
          </div>
        )}

        {result && (
          <div className="rounded-md border border-green-500/40 bg-green-500/10 p-4 space-y-2 text-xs">
            <p className="font-medium text-green-700 dark:text-green-400">{result.message}</p>
            {result.demoResetToken && (
              <div className="space-y-2 pt-1">
                <div className="font-mono text-[11px] break-all rounded bg-white/80 dark:bg-[#080808] p-2 border border-neutral-200 dark:border-neutral-800">
                  {result.demoResetToken}
                </div>
                <Link
                  to={`/reset-password?token=${encodeURIComponent(result.demoResetToken)}`}
                  className="sentinel-btn-primary w-full text-xs"
                >
                  Continue to Reset Password
                </Link>
              </div>
            )}
          </div>
        )}

        <div>
          <label className="block text-xs font-medium mb-1.5">Registered Email</label>
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="operator@sentinel.cloud"
            required
            className="sentinel-input"
          />
        </div>

        <button type="submit" disabled={loading} className="sentinel-btn-primary w-full py-2.5">
          {loading ? 'Generating Token...' : 'Send Reset Instructions'}
        </button>

        <p className="text-center text-xs text-neutral-600 dark:text-[#A3A3A3]">
          Remembered your credentials?{' '}
          <Link to="/login" className="font-semibold text-neutral-950 dark:text-white underline">
            Back to Sign In
          </Link>
        </p>
      </form>
    </AuthLayout>
  );
}
