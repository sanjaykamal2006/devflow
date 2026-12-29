'use client';

import React, { useState, useEffect } from 'react';
import {
  WebhookConfig,
  getWebhookConfig,
  saveWebhookConfig,
  detectPlatform,
  testWebhookPing,
} from '@/lib/webhook-dispatcher';
import { BellRing, Send, Check, Loader2 } from 'lucide-react';
import { toast } from 'sonner';

interface WebhookSettingsCardProps {
  projectId: string;
  projectKey: string;
  projectName: string;
  canManage: boolean;
}

export function WebhookSettingsCard({
  projectId,
  projectKey,
  projectName,
  canManage,
}: WebhookSettingsCardProps) {
  const [config, setConfig] = useState<WebhookConfig>(() => getWebhookConfig(projectId));
  const [testing, setTesting] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    setConfig(getWebhookConfig(projectId));
  }, [projectId]);

  const handleUrlChange = (url: string) => {
    const detected = detectPlatform(url);
    setConfig((prev) => ({
      ...prev,
      url,
      platform: detected !== 'custom' ? detected : prev.platform,
    }));
  };

  const handleSave = () => {
    saveWebhookConfig(projectId, config);
    setSaved(true);
    toast.success('Saved in this browser only — not shared with your team');
    setTimeout(() => setSaved(false), 2000);
  };

  const handleTestPing = async () => {
    if (!config.url.trim()) {
      toast.error('Enter a valid webhook URL first');
      return;
    }

    try {
      setTesting(true);
      const res = await testWebhookPing(config.url, config.platform);
      if (res.success) {
        toast.success(`${res.message} Check your channel.`);
      } else {
        toast.error(res.message);
      }
    } catch {
      toast.error('Failed to send webhook test ping');
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className="rounded-2xl border border-white/10 bg-[#101012] p-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-white/[0.06]">
        <div className="flex items-center gap-4">
          <div className="w-11 h-11 rounded-xl bg-white/[0.04] border border-white/10 flex items-center justify-center text-zinc-400">
            <BellRing className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base font-semibold text-white">Notifications Webhook (this browser)</h3>
            <p className="text-sm text-zinc-400">
              Post updates for {projectName} ({projectKey}) to a Discord or Slack channel when
              issues change in this browser. The URL and triggers are saved per-browser only
              (localStorage) — they are not stored on the server or shared with your team.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <label className="relative inline-flex items-center cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/50">
            <input
              type="checkbox"
              checked={config.enabled}
              onChange={(e) => setConfig((prev) => ({ ...prev, enabled: e.target.checked }))}
              disabled={!canManage}
              className="sr-only peer"
            />
            <div className="w-9 h-5 bg-zinc-800 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-zinc-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-transform after:duration-150 peer-checked:bg-white peer-checked:after:bg-zinc-950 peer-checked:after:border-zinc-950 peer-focus-visible:ring-2 peer-focus-visible:ring-white/50"></div>
            <span className="ml-2 text-sm font-mono text-zinc-300">
              {config.enabled ? 'Enabled' : 'Disabled'}
            </span>
          </label>
        </div>
      </div>

      <div className="space-y-5">
        {/* Webhook URL Input */}
        <div>
          <label className="block text-sm font-medium text-zinc-300 mb-1.5">
            Webhook URL <span className="text-zinc-500 font-mono">(Discord or Slack Webhook)</span>
          </label>
          <div className="flex flex-col sm:flex-row gap-3">
            <input
              type="url"
              value={config.url}
              onChange={(e) => handleUrlChange(e.target.value)}
              disabled={!canManage}
              placeholder="https://discord.com/api/webhooks/... or https://hooks.slack.com/services/..."
              className="flex-1 h-12 bg-[#09090b] border border-white/[0.08] rounded-xl px-4 text-sm text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-white/40 focus-visible:ring-2 focus-visible:ring-white/40 font-mono transition-colors disabled:bg-zinc-800 disabled:text-zinc-400 disabled:hover:bg-zinc-800"
            />
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setConfig((prev) => ({ ...prev, platform: 'discord' }))}
                className={`px-4 py-2.5 text-sm rounded-xl border font-mono transition-colors cursor-pointer ${
                  config.platform === 'discord'
                    ? 'bg-[#5865F2]/20 border-[#5865F2]/50 text-zinc-300 font-semibold'
                    : 'bg-zinc-900 border-white/[0.08] text-zinc-400 hover:text-zinc-200'
                }`}
              >
                Discord
              </button>
              <button
                type="button"
                onClick={() => setConfig((prev) => ({ ...prev, platform: 'slack' }))}
                className={`px-4 py-2.5 text-sm rounded-xl border font-mono transition-colors cursor-pointer ${
                  config.platform === 'slack'
                    ? 'bg-[#4A154B]/30 border-[#E01E5A]/50 text-pink-300 font-semibold'
                    : 'bg-zinc-900 border-white/[0.08] text-zinc-400 hover:text-zinc-200'
                }`}
              >
                Slack
              </button>
            </div>
          </div>
        </div>

        {/* Trigger Matrix */}
        <div>
          <label className="block text-sm font-medium text-zinc-300 mb-2">Notification Triggers</label>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <label className="flex items-start gap-3.5 p-3 rounded-2xl bg-[#09090b] border border-white/[0.06] hover:border-white/10 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/50">
              <input
                type="checkbox"
                checked={config.triggers.criticalHighCreated}
                onChange={(e) =>
                  setConfig((prev) => ({
                    ...prev,
                    triggers: { ...prev.triggers, criticalHighCreated: e.target.checked },
                  }))
                }
                disabled={!canManage}
                className="mt-0.5 rounded bg-zinc-900 border-zinc-700 accent-white focus-visible:ring-2 focus-visible:ring-white/40"
              />
              <div className="text-sm">
                <span className="font-medium text-zinc-200 block">Critical / High Issues</span>
                <span className="text-[13px] text-zinc-500 block">
                  Alert when urgent priority tasks are opened
                </span>
              </div>
            </label>

            <label className="flex items-start gap-3.5 p-3 rounded-2xl bg-[#09090b] border border-white/[0.06] hover:border-white/10 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/50">
              <input
                type="checkbox"
                checked={config.triggers.issueCompleted}
                onChange={(e) =>
                  setConfig((prev) => ({
                    ...prev,
                    triggers: { ...prev.triggers, issueCompleted: e.target.checked },
                  }))
                }
                disabled={!canManage}
                className="mt-0.5 rounded bg-zinc-900 border-zinc-700 accent-white focus-visible:ring-2 focus-visible:ring-white/40"
              />
              <div className="text-sm">
                <span className="font-medium text-zinc-200 block">Status: DONE</span>
                <span className="text-[13px] text-zinc-500 block">
                  Broadcast whenever an issue is closed
                </span>
              </div>
            </label>

            <label className="flex items-start gap-3.5 p-3 rounded-2xl bg-[#09090b] border border-white/[0.06] hover:border-white/10 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/50">
              <input
                type="checkbox"
                checked={config.triggers.commentAdded}
                onChange={(e) =>
                  setConfig((prev) => ({
                    ...prev,
                    triggers: { ...prev.triggers, commentAdded: e.target.checked },
                  }))
                }
                disabled={!canManage}
                className="mt-0.5 rounded bg-zinc-900 border-zinc-700 accent-white focus-visible:ring-2 focus-visible:ring-white/40"
              />
              <div className="text-sm">
                <span className="font-medium text-zinc-200 block">Discussion Comments</span>
                <span className="text-[13px] text-zinc-500 block">
                  Relay engineer comments to team channel
                </span>
              </div>
            </label>
          </div>
        </div>

        {/* Card Footer Actions */}
        <div className="flex flex-wrap items-center justify-between gap-4 pt-3 border-t border-white/[0.06]">
          <div className="text-[13px] text-zinc-500 font-mono">
            Format: {config.platform === 'discord' ? 'Discord Rich Embed (Cyan/Rose)' : 'Slack Block Kit (Header & Sections)'}
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={handleTestPing}
              disabled={testing || !config.url.trim()}
              className="px-4.5 py-2.5 rounded-xl text-sm font-medium text-zinc-300 hover:text-white bg-zinc-900 hover:bg-zinc-800 border border-white/[0.08] transition-colors flex items-center gap-3 disabled:bg-zinc-800 disabled:text-zinc-400 disabled:hover:bg-zinc-800 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/50"
            >
              {testing ? (
                <Loader2 className="w-5 h-5 animate-spin text-zinc-400" />
              ) : (
                <Send className="w-5 h-5 text-zinc-400" />
              )}
              <span>Send Test Ping</span>
            </button>

            {canManage && (
              <button
                type="button"
                onClick={handleSave}
                className="px-5 py-2.5 rounded-xl text-sm font-semibold bg-white hover:bg-zinc-200 text-zinc-950 transition-colors flex items-center gap-3 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/50"
              >
                {saved ? <Check className="w-5 h-5 text-emerald-600" /> : null}
                <span>{saved ? 'Saved' : 'Save Webhook'}</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
