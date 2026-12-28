'use client';

import React, { useState } from 'react';
import { useAuth } from '@/lib/auth-context';
import { api, getToken } from '@/lib/api';
import {
  User as UserIcon,
  Key,
  Copy,
  Check,
  LogOut,
  Loader2,
  Save,
} from 'lucide-react';
import { toast } from 'sonner';

export default function SettingsPage() {
  const { user, refreshUser, logout } = useAuth();
  const [fullName, setFullName] = useState(user?.fullName || '');
  const [avatarUrl, setAvatarUrl] = useState(user?.avatarUrl || '');
  const [saving, setSaving] = useState(false);
  const [copiedToken, setCopiedToken] = useState(false);
  const [success, setSuccess] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const token = getToken();

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim()) return;

    setSaving(true);
    setSuccess(null);
    setError(null);

    try {
      await api.auth.updateProfile({
        fullName: fullName.trim(),
        avatarUrl: avatarUrl.trim() || undefined,
      });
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

  const handleCopyToken = () => {
    if (token) {
      navigator.clipboard.writeText(token);
      setCopiedToken(true);
      toast.success('API JWT Token copied to clipboard');
      setTimeout(() => setCopiedToken(false), 2000);
    } else {
      toast.error('No token available');
    }
  };

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      {/* Header */}
      <div className="pb-6 border-b border-white/[0.08]">
        <h1 className="text-2xl font-semibold tracking-tight text-white">Settings</h1>
        <p className="text-sm text-zinc-400 mt-1">Manage your profile and session.</p>
      </div>

      {success && (
        <div role="status" className="flex items-start gap-2.5 p-3.5 rounded-lg bg-[#101012] border border-white/[0.08] text-zinc-300 text-sm">
          <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-400" aria-hidden="true" />
          <span>{success}</span>
        </div>
      )}

      {error && (
        <div role="alert" className="flex items-start gap-2.5 p-3.5 rounded-lg bg-[#101012] border border-white/[0.08] text-zinc-300 text-sm">
          <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-rose-400" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {/* Profile Section */}
      <div className="bg-[#101012] border border-white/[0.08] rounded-xl p-6 space-y-5">
        <h2 className="text-sm font-semibold text-white flex items-center gap-2">
          <UserIcon className="w-4 h-4 text-zinc-400" aria-hidden="true" />
          <span>Profile Information</span>
        </h2>

        <form onSubmit={handleSaveProfile} className="space-y-4 max-w-lg">
          <div>
            <label htmlFor="settings-email" className="block text-xs font-medium text-zinc-300 mb-1.5">
              Email (Read-only)
            </label>
            <input
              id="settings-email"
              type="email"
              disabled
              value={user?.email || ''}
              className="w-full bg-[#101012] border border-white/[0.08] rounded-lg px-3 py-2 text-sm text-zinc-500 font-mono cursor-not-allowed"
            />
          </div>

          <div>
            <label htmlFor="settings-name" className="block text-xs font-medium text-zinc-300 mb-1.5">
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
              className="w-full bg-[#09090b] border border-white/[0.08] focus:border-white/[0.25] rounded-lg px-3 py-2 text-sm text-zinc-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/40 transition-colors"
            />
          </div>

          <div>
            <label htmlFor="settings-avatar" className="block text-xs font-medium text-zinc-300 mb-1.5">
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
              className="w-full bg-[#09090b] border border-white/[0.08] focus:border-white/[0.25] rounded-lg px-3 py-2 text-sm text-zinc-100 font-mono focus:outline-none focus-visible:ring-2 focus-visible:ring-white/40 transition-colors"
            />
          </div>

          <button
            type="submit"
            disabled={saving}
            className="px-4 py-2 bg-white hover:bg-zinc-200 text-zinc-950 rounded-lg text-xs font-semibold transition-all flex items-center gap-2 disabled:opacity-50 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
          >
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
            <span>Save Profile</span>
          </button>
        </form>
      </div>

      {/* Developer API Token Section */}
      <div className="bg-[#101012] border border-white/[0.08] rounded-xl p-6 space-y-4">
        <div>
          <h2 className="text-sm font-semibold text-white flex items-center gap-2">
            <Key className="w-4 h-4 text-zinc-400" aria-hidden="true" />
            <span>Active Session JWT Bearer Token</span>
          </h2>
          <p className="text-xs text-zinc-400 mt-1">
            Your current session token, for calling the DevFlow API directly with <code className="font-mono text-zinc-300">curl</code> or Postman.
          </p>
        </div>

        {token ? (
          <div className="space-y-3">
            <div className="relative">
              <pre className="p-3.5 rounded-lg bg-[#09090b] border border-white/[0.08] text-[11px] font-mono text-zinc-400 overflow-x-auto whitespace-pre-wrap break-all max-h-32">
                {token}
              </pre>
            </div>
            <button
              type="button"
              onClick={handleCopyToken}
              className="px-3.5 py-1.5 bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] hover:border-white/[0.16] rounded-lg text-xs font-mono text-zinc-200 flex items-center gap-2 transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
            >
              {copiedToken ? (
                <>
                  <Check className="w-3.5 h-3.5 text-zinc-300" aria-hidden="true" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5 text-zinc-400" aria-hidden="true" />
                  <span>Copy Bearer Token</span>
                </>
              )}
            </button>
          </div>
        ) : (
          <p className="text-xs text-zinc-500 font-mono">No active token found in this session.</p>
        )}
      </div>

      {/* Sign Out Section */}
      <div className="pt-4 border-t border-white/[0.08] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="text-sm font-semibold text-zinc-200">Sign out</div>
          <div className="text-xs text-zinc-500 mt-0.5">End your session on this browser.</div>
        </div>
        <button
          type="button"
          onClick={logout}
          className="px-4 py-2 rounded-lg bg-white/[0.04] border border-white/[0.08] text-zinc-300 hover:text-white hover:bg-white/[0.04] text-xs font-medium transition-colors flex items-center gap-2 self-start sm:self-auto cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
        >
          <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Sign Out</span>
        </button>
      </div>
    </div>
  );
}
