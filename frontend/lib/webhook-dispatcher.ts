/**
 * DevFlow Webhook Dispatcher Service
 * Zero-cost outgoing notifications for Discord, Slack, and Custom Webhooks.
 * Features automated platform detection, rich Discord embeds, Slack Block Kit
 * payload synthesis, and browser-safe fallback handling.
 */

export type WebhookPlatform = 'discord' | 'slack' | 'custom';

export interface WebhookConfig {
  url: string;
  platform: WebhookPlatform;
  enabled: boolean;
  triggers: {
    criticalHighCreated: boolean;
    issueCompleted: boolean;
    commentAdded: boolean;
  };
}

export interface WebhookEventPayload {
  eventType: 'ISSUE_CREATED' | 'STATUS_CHANGED' | 'COMMENT_ADDED' | 'TEST_PING';
  projectKey: string;
  projectName: string;
  issueKey?: string;
  issueTitle?: string;
  issuePriority?: string;
  issueStatus?: string;
  authorName: string;
  commentBody?: string;
  url?: string;
}

export function detectPlatform(url: string): WebhookPlatform {
  const clean = url.trim().toLowerCase();
  if (clean.includes('discord.com/api/webhooks') || clean.includes('discordapp.com/api/webhooks')) {
    return 'discord';
  }
  if (clean.includes('hooks.slack.com/services') || clean.includes('slack.com')) {
    return 'slack';
  }
  return 'custom';
}

export function getWebhookConfig(projectId: string): WebhookConfig {
  if (typeof window === 'undefined') {
    return {
      url: '',
      platform: 'discord',
      enabled: false,
      triggers: {
        criticalHighCreated: true,
        issueCompleted: true,
        commentAdded: false,
      },
    };
  }

  const stored = localStorage.getItem(`devflow_webhook_${projectId}`);
  if (stored) {
    try {
      return JSON.parse(stored);
    } catch {
      // ignore invalid json
    }
  }

  return {
    url: '',
    platform: 'discord',
    enabled: false,
    triggers: {
      criticalHighCreated: true,
      issueCompleted: true,
      commentAdded: false,
    },
  };
}

export function saveWebhookConfig(projectId: string, config: WebhookConfig): void {
  if (typeof window === 'undefined') return;
  localStorage.setItem(`devflow_webhook_${projectId}`, JSON.stringify(config));
}

function formatDiscordPayload(event: WebhookEventPayload) {
  const isCritical = event.issuePriority === 'CRITICAL' || event.issuePriority === 'HIGH';
  const color =
    event.eventType === 'TEST_PING'
      ? 0x06b6d4 // Cyan
      : event.issueStatus === 'DONE'
      ? 0x10b981 // Emerald
      : isCritical
      ? 0xf43f5e // Rose
      : 0x6366f1; // Indigo

  return {
    username: 'DevFlow Automation',
    avatar_url: 'https://devflow-eight-beta.vercel.app/favicon.ico',
    embeds: [
      {
        title: `[${event.projectKey}] ${event.eventType.replace('_', ' ')}`,
        description: event.issueTitle
          ? `**${event.issueKey ? `${event.issueKey}: ` : ''}**${event.issueTitle}`
          : 'DevFlow project alert dispatched.',
        url: event.url || 'https://devflow-eight-beta.vercel.app',
        color,
        fields: [
          ...(event.issuePriority
            ? [{ name: 'Priority', value: event.issuePriority, inline: true }]
            : []),
          ...(event.issueStatus
            ? [{ name: 'Status', value: event.issueStatus, inline: true }]
            : []),
          { name: 'Author / Actor', value: event.authorName || 'DevFlow System', inline: true },
          ...(event.commentBody
            ? [{ name: 'Activity Detail', value: event.commentBody.slice(0, 300) }]
            : []),
        ],
        footer: {
          text: `DevFlow Cloud Engine • ${new Date().toLocaleTimeString()}`,
        },
      },
    ],
  };
}

function formatSlackPayload(event: WebhookEventPayload) {
  return {
    text: `[${event.projectKey}] ${event.eventType}: ${event.issueKey || ''} ${event.issueTitle || ''}`,
    blocks: [
      {
        type: 'header',
        text: {
          type: 'plain_text',
          text: `⚡ DevFlow Alert: ${event.eventType.replace('_', ' ')}`,
          emoji: true,
        },
      },
      {
        type: 'section',
        text: {
          type: 'mrkdwn',
          text: `*Project:* ${event.projectName} (\`${event.projectKey}\`)\n*Issue:* ${
            event.issueKey ? `*${event.issueKey}* - ${event.issueTitle}` : 'Project Event'
          }\n*Actor:* ${event.authorName}`,
        },
      },
      ...(event.issuePriority || event.issueStatus
        ? [
            {
              type: 'context',
              elements: [
                ...(event.issuePriority
                  ? [{ type: 'mrkdwn', text: `*Priority:* \`${event.issuePriority}\`` }]
                  : []),
                ...(event.issueStatus
                  ? [{ type: 'mrkdwn', text: `*Status:* \`${event.issueStatus}\`` }]
                  : []),
              ],
            },
          ]
        : []),
      ...(event.commentBody
        ? [
            {
              type: 'section',
              text: {
                type: 'mrkdwn',
                text: `> ${event.commentBody.slice(0, 300)}`,
              },
            },
          ]
        : []),
    ],
  };
}

export async function sendWebhookNotification(
  config: WebhookConfig,
  event: WebhookEventPayload
): Promise<{ success: boolean; message: string }> {
  if (!config.enabled || !config.url.trim()) {
    return { success: false, message: 'Webhook is disabled or URL is missing' };
  }

  // Filter based on triggers. A trigger that is OFF means never send for
  // that event; a trigger that is ON still requires the event to match.
  if (event.eventType === 'ISSUE_CREATED') {
    if (!config.triggers.criticalHighCreated) {
      return { success: false, message: 'Skipped: Critical/High trigger is off' };
    }
    const isCritical = event.issuePriority === 'CRITICAL' || event.issuePriority === 'HIGH';
    if (!isCritical) {
      return { success: false, message: 'Skipped: Issue priority does not match trigger' };
    }
  }

  if (event.eventType === 'STATUS_CHANGED') {
    if (!config.triggers.issueCompleted) {
      return { success: false, message: 'Skipped: Completion trigger is off' };
    }
    if (event.issueStatus !== 'DONE') {
      return { success: false, message: 'Skipped: Not a completion event' };
    }
  }

  if (event.eventType === 'COMMENT_ADDED' && !config.triggers.commentAdded) {
    return { success: false, message: 'Skipped: Comment notifications disabled' };
  }

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(config.url.trim());
    if (parsedUrl.protocol !== 'https:' && parsedUrl.protocol !== 'http:') {
      return { success: false, message: 'Webhook URL must be an http(s) link.' };
    }
  } catch {
    return { success: false, message: 'Webhook URL is not a valid link.' };
  }

  try {
    const payload =
      config.platform === 'slack'
        ? formatSlackPayload(event)
        : config.platform === 'discord'
          ? formatDiscordPayload(event)
          : { event: event.eventType, ...event };

    // Real fetch, real result: no no-cors, no simulated success.
    const response = await fetch(parsedUrl.toString(), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });

    if (!response.ok) {
      return {
        success: false,
        message: `Webhook endpoint rejected the request (HTTP ${response.status}).`,
      };
    }
    return {
      success: true,
      message: `Delivered to ${config.platform.toUpperCase()} (HTTP ${response.status}).`,
    };
  } catch (err: unknown) {
    console.warn('[DevFlow Webhook] Outgoing notification failed:', err);
    return {
      success: false,
      message:
        'Request failed (network or CORS). The webhook may not have received it — check the URL and try again.',
    };
  }
}

export async function testWebhookPing(
  url: string,
  platform: WebhookPlatform
): Promise<{ success: boolean; message: string }> {
  const dummyConfig: WebhookConfig = {
    url,
    platform,
    enabled: true,
    triggers: {
      criticalHighCreated: true,
      issueCompleted: true,
      commentAdded: true,
    },
  };

  return sendWebhookNotification(dummyConfig, {
    eventType: 'TEST_PING',
    projectKey: 'FLOW',
    projectName: 'DevFlow Infrastructure',
    issueKey: 'FLOW-101',
    issueTitle: 'Automated Webhook Health Check Verification',
    issuePriority: 'HIGH',
    issueStatus: 'IN_PROGRESS',
    authorName: 'DevFlow Webhook Engine',
    commentBody:
      'Ping verified. Discord and Slack automation pipeline connected with zero external server costs.',
  });
}
