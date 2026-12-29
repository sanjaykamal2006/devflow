'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useAuth } from '@/lib/auth-context';
import { api, ApiError } from '@/lib/api';
import { safeAvatarUrl } from '@/lib/safe-url';
import { validatePasswordChange } from '@/lib/password-change';
import {
  User as UserIcon,
  ShieldCheck,
  LogOut,
  Loader2,
  Save,
  KeyRound,
} from 'lucide-react';
import { toast } from 'sonner';

export default function SettingsPage() {
  const { user, loading: authLoading, isDemo, refreshUser, logout } = useAuth();
  const [fullName, setFullName] = useState('');
  const [avatarUrl, setAvatarUrl] = useState('');
  const [saving, setSaving] = useState(false);
  const [success, setSuccess] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [changingPassword, setChangingPassword] = useState(false);
  const [passwordSuccess, setPasswordSuccess] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const populatedForRef = useRef<string | null>(null);

  // Populate once auth has loaded (direct load / refresh starts with no
  // user). Keyed by user id so later refreshes don't clobber typing.
  useEffect(() => {
    if (user && populatedForRef.current !== user.id) {
      populatedForRef.current = user.id;
      setFullName(user.fullName || '');
      setAvatarUrl(user.avatarUrl || '');
    }
  }, [user]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim()) return;

    const trimmedAvatar = avatarUrl.trim();
    if (trimmedAvatar && !safeAvatarUrl(trimmedAvatar)) {
      setError('Avatar URL must be a valid http(s) link.');
      return;
    }

    setSaving(true);
    setSuccess(null);
    setError(null);

    try {
      // Empty string clears the avatar; omitting it would keep the old one.
      const updated = await api.auth.updateProfile({
        fullName: fullName.trim(),
        avatarUrl: trimmedAvatar,
      });
      setAvatarUrl(updated.avatarUrl || '');
      await refreshUser();
      const msg = 'Profile updated successfully';
      setSuccess(msg);
      toast.success(msg);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to update profile';
      setError(msg);
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordSuccess(null);
    setPasswordError(null);

    const validationError = validatePasswordChange(
      currentPassword,
      newPassword,
      confirmPassword
    );
    if (validationError) {
      setPasswordError(validationError);
      return;
    }

    setChangingPassword(true);
    try {
      await api.auth.changePassword({ currentPassword, newPassword });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      const msg = 'Password changed. Use your new password next time you sign in.';
      setPasswordSuccess(msg);
      toast.success(msg);
    } catch (err: unknown) {
      // Show the server's own message (e.g. wrong current password),
      // plus any per-field validation messages it sent.
      let msg = err instanceof Error ? err.message : 'Failed to change password';
      if (err instanceof ApiError && err.fieldErrors) {
        const fieldMessages = Object.values(err.fieldErrors).filter(
          (m) => m && m !== msg
        );
        if (fieldMessages.length > 0) msg = `${msg} ${fieldMessages.join(' ')}`;
      }
      setPasswordError(msg);
      toast.error(msg);
    } finally {
      setChangingPassword(false);
    }
  };


  return (
    <div className="max-w-5xl mx-auto px-6 sm:px-10 lg:px-12 py-14 space-y-6">
      {/* Header */}
      <div className="pb-6 border-b border-white/[0.08]">
        <h1 className="text-[28px] font-semibold tracking-tight text-white">Settings</h1>
        <p className="text-base text-zinc-400 mt-1">Manage your profile, password and session.</p>
      </div>

      {success && (
        <div role="status" className="flex items-start gap-3.5 p-3.5 rounded-xl bg-[#101012] border border-white/[0.08] text-zinc-300 text-base">
          <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-400" aria-hidden="true" />
          <span>{success}</span>
        </div>
      )}

      {error && (
        <div role="alert" className="flex items-start gap-3.5 p-3.5 rounded-xl bg-[#101012] border border-white/[0.08] text-zinc-300 text-base">
          <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-rose-400" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {/* Profile Section */}
      <div className="bg-[#101012] border border-white/[0.08] rounded-2xl p-7 sm:p-8 space-y-5">
        <h2 className="text-base font-semibold text-white flex items-center gap-3">
          <UserIcon className="w-5 h-5 text-zinc-400" aria-hidden="true" />
          <span>Profile Information</span>
        </h2>

        <form onSubmit={handleSaveProfile} className="space-y-5 max-w-lg">
          <div>
            <label htmlFor="settings-email" className="block text-sm font-medium text-zinc-300 mb-1.5">
              Email (Read-only)
            </label>
            <input
              id="settings-email"
              type="email"
              disabled
              value={user?.email || ''}
              className="w-full bg-[#101012] border border-white/[0.08] rounded-xl px-4 py-3 text-base text-zinc-500 font-mono cursor-not-allowed"
            />
          </div>

          <div>
            <label htmlFor="settings-name" className="block text-sm font-medium text-zinc-300 mb-1.5">
              Full Name
            </label>
            <input
              id="settings-name"
              type="text"
              required
              autoComplete="name"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="e.g. Taylor Dev"
              className="w-full bg-[#09090b] border border-white/[0.08] focus:border-white/[0.25] rounded-xl px-4 py-3 text-base text-zinc-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/40 transition-colors"
            />
          </div>

          <div>
            <label htmlFor="settings-avatar" className="block text-sm font-medium text-zinc-300 mb-1.5">
              Avatar Image URL
            </label>
            <input
              id="settings-avatar"
              type="url"
              autoComplete="off"
              spellCheck={false}
              value={avatarUrl}
              onChange={(e) => setAvatarUrl(e.target.value)}
              placeholder="https://github.com/username.png"
              className="w-full bg-[#09090b] border border-white/[0.08] focus:border-white/[0.25] rounded-xl px-4 py-3 text-base text-zinc-100 font-mono focus:outline-none focus-visible:ring-2 focus-visible:ring-white/40 transition-colors"
            />
            <div className="mt-2 flex items-center gap-4">
              {safeAvatarUrl(avatarUrl) ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={safeAvatarUrl(avatarUrl) as string}
                  alt="Avatar preview"
                  className="h-12 w-9 rounded-xl border border-white/[0.08] object-cover"
                />
              ) : (
                <span className="text-sm text-zinc-500">No avatar set. Leave empty and save to clear it.</span>
              )}
              {avatarUrl && (
                <button
                  type="button"
                  onClick={() => setAvatarUrl('')}
                  className="text-sm text-zinc-300 underline underline-offset-4 hover:text-white cursor-pointer"
                >
                  Clear avatar
                </button>
              )}
            </div>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="px-5 py-3 bg-white hover:bg-zinc-200 text-zinc-950 rounded-xl text-sm font-semibold transition-all flex items-center gap-3 disabled:bg-zinc-800 disabled:text-zinc-400 disabled:hover:bg-zinc-800 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
          >
            {saving ? <Loader2 className="w-5 h-5 animate-spin" /> : <Save className="w-5 h-5" />}
            <span>Save Profile</span>
          </button>
        </form>
      </div>

      {/* Change Password Section */}
      <div className="bg-[#101012] border border-white/[0.08] rounded-2xl p-7 sm:p-8 space-y-5">
        <div>
          <h2 className="text-base font-semibold text-white flex items-center gap-3">
            <KeyRound className="w-5 h-5 text-zinc-400" aria-hidden="true" />
            <span>Change Password</span>
          </h2>
          <p className="text-sm text-zinc-400 mt-1">
            {isDemo
              ? 'Unavailable in the demo sandbox — there is no real account password. Exit the demo and sign in to change your password.'
              : 'There is no password-reset email yet, so keep the new password somewhere safe. Changing it does not sign out other sessions: existing tokens stay valid until they expire (up to 24 hours).'}
          </p>
        </div>

        {!isDemo && (
          <form onSubmit={handleChangePassword} className="space-y-5 max-w-lg">
            <div>
              <label htmlFor="settings-current-password" className="block text-sm font-medium text-zinc-300 mb-1.5">
                Current Password
              </label>
              <input
                id="settings-current-password"
                type="password"
                required
                autoComplete="current-password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="w-full bg-[#09090b] border border-white/[0.08] focus:border-white/[0.25] rounded-xl px-4 py-3 text-base text-zinc-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/40 transition-colors"
              />
            </div>

            <div>
              <label htmlFor="settings-new-password" className="block text-sm font-medium text-zinc-300 mb-1.5">
                New Password
              </label>
              <input
                id="settings-new-password"
                type="password"
                required
                minLength={8}
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                aria-describedby="settings-new-password-hint"
                className="w-full bg-[#09090b] border border-white/[0.08] focus:border-white/[0.25] rounded-xl px-4 py-3 text-base text-zinc-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/40 transition-colors"
              />
              <p id="settings-new-password-hint" className="text-sm text-zinc-500 mt-1.5">
                At least 8 characters, and different from your current password.
              </p>
            </div>

            <div>
              <label htmlFor="settings-confirm-password" className="block text-sm font-medium text-zinc-300 mb-1.5">
                Confirm New Password
              </label>
              <input
                id="settings-confirm-password"
                type="password"
                required
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="w-full bg-[#09090b] border border-white/[0.08] focus:border-white/[0.25] rounded-xl px-4 py-3 text-base text-zinc-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/40 transition-colors"
              />
            </div>

            {passwordSuccess && (
              <div role="status" className="flex items-start gap-3.5 p-3.5 rounded-xl bg-[#09090b] border border-white/[0.08] text-zinc-300 text-base">
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-400" aria-hidden="true" />
                <span>{passwordSuccess}</span>
              </div>
            )}

            {passwordError && (
              <div role="alert" className="flex items-start gap-3.5 p-3.5 rounded-xl bg-[#09090b] border border-white/[0.08] text-zinc-300 text-base">
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-rose-400" aria-hidden="true" />
                <span>{passwordError}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={changingPassword}
              className="px-5 py-3 bg-white hover:bg-zinc-200 text-zinc-950 rounded-xl text-sm font-semibold transition-all flex items-center gap-3 disabled:bg-zinc-800 disabled:text-zinc-400 disabled:hover:bg-zinc-800 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
            >
              {changingPassword ? <Loader2 className="w-5 h-5 animate-spin" /> : <KeyRound className="w-5 h-5" />}
              <span>{changingPassword ? 'Changing…' : 'Change Password'}</span>
            </button>
          </form>
        )}
      </div>

      {/* Session Section: the session token is never displayed or copied. */}
      <div className="bg-[#101012] border border-white/[0.08] rounded-2xl p-7 sm:p-8 space-y-5">
        <div>
          <h2 className="text-base font-semibold text-white flex items-center gap-3">
            <ShieldCheck className="w-5 h-5 text-zinc-400" aria-hidden="true" />
            <span>Session</span>
          </h2>
          <p className="text-sm text-zinc-400 mt-1">
            {authLoading && !user
              ? 'Loading your session…'
              : isDemo
                ? 'Demo sandbox session. Data stays in this browser; there is no real account or API token.'
                : `Signed in as ${user?.email || 'your account'}. Your session token stays in this browser and is never shown here.`}
          </p>
        </div>
      </div>

      {/* Sign Out Section */}
      <div className="pt-4 border-t border-white/[0.08] flex flex-col sm:flex-row sm:items-center justify-between gap-5">
        <div>
          <div className="text-base font-semibold text-zinc-200">Sign out</div>
          <div className="text-sm text-zinc-500 mt-0.5">End your session on this browser.</div>
        </div>
        <button
          type="button"
          onClick={logout}
          className="px-5 py-3 rounded-xl bg-white/[0.04] border border-white/[0.08] text-zinc-300 hover:text-white hover:bg-white/[0.04] text-sm font-medium transition-colors flex items-center gap-3 self-start sm:self-auto cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
        >
          <LogOut className="w-5 h-5" aria-hidden="true" />
          <span>Sign Out</span>
        </button>
      </div>
    </div>
  );
}
