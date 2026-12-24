import type { LlmClient } from '../ai/llmClient.js';

export interface ModerationResult {
  allowed: boolean;
  reason?: string;
  source: 'local' | 'llm' | 'local-fallback';
}

const BLOCKED_WORDS = [
  'fuck',
  'fucking',
  'fucker',
  'shit',
  'bitch',
  'asshole',
  'bastard',
  'dick',
  'pussy',
  'cunt',
  'slut',
  'whore',
  'nigger',
  'nigga',
  'faggot',
  'retard',
  'kill yourself',
  'kys',
  'die idiot',
  'madarchod',
  'bhenchod',
  'chutiya',
  'harami',
  'kamina',
  'otha',
  'thevdiya',
  'punda',
  'scam link',
  'buy followers',
];

function normalizeForModeration(input: string): string {
  return input
    .toLowerCase()
    .replace(/0/g, 'o')
    .replace(/1/g, 'i')
    .replace(/3/g, 'e')
    .replace(/4/g, 'a')
    .replace(/5/g, 's')
    .replace(/7/g, 't')
    .replace(/@/g, 'a')
    .replace(/\$/g, 's')
    .replace(/[^a-z\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function collapseRepeats(input: string): string {
  return input.replace(/(.)\1{2,}/g, '$1$1');
}

export function checkLocalBlocklist(text: string): ModerationResult {
  const normalized = normalizeForModeration(text);
  const collapsed = collapseRepeats(normalized);
  const compact = normalized.replace(/\s+/g, '');

  for (const term of BLOCKED_WORDS) {
    if (term.includes(' ')) {
      if (normalized.includes(term) || collapsed.includes(term)) {
        return {
          allowed: false,
          reason: 'Message violates community guidelines',
          source: 'local',
        };
      }
      continue;
    }

    const regex = new RegExp(`\\b${term}\\b`, 'i');
    if (regex.test(normalized) || regex.test(collapsed)) {
      return {
        allowed: false,
        reason: 'Message contains prohibited or abusive language',
        source: 'local',
      };
    }

    // Catch simple letter-spacing bypasses like "f u c k"
    if (term.length >= 4 && compact === term) {
      return {
        allowed: false,
        reason: 'Message contains prohibited or abusive language',
        source: 'local',
      };
    }
  }

  return { allowed: true, source: 'local' };
}

export async function moderateChatMessage(
  text: string,
  llmClient?: LlmClient
): Promise<ModerationResult> {
  // Always run fast deterministic local blocklist first
  const localCheck = checkLocalBlocklist(text);
  if (!localCheck.allowed) {
    return localCheck;
  }

  if (!llmClient || !llmClient.isConfigured) {
    return { allowed: true, source: 'local-fallback' };
  }

  try {
    const raw = await llmClient.generate({
      systemPrompt:
        'You are a strict live-sports chat moderator. Reply ONLY with compact JSON: {"allowed":true|false,"reason":"short reason"}. Block hate speech, harassment, slurs, threats, sexual abuse, match-fixing spam, or severe profanity. Allow enthusiastic cricket banter (like "What a six!", "Oh no dropped catch", "Bowler got smashed!").',
      userPrompt: `Moderate this cricket fan chat message:\n${JSON.stringify(text)}`,
      temperature: 0,
      maxTokens: 60,
      jsonMode: true,
      timeoutMs: 2000,
    });

    if (!raw) {
      return { allowed: true, source: 'local-fallback' };
    }

    const parsed = JSON.parse(raw) as { allowed?: unknown; reason?: unknown };
    if (typeof parsed.allowed === 'boolean') {
      return {
        allowed: parsed.allowed,
        reason:
          parsed.allowed
            ? undefined
            : typeof parsed.reason === 'string' && parsed.reason.trim()
              ? parsed.reason.trim()
              : 'Message flagged by moderation',
        source: 'llm',
      };
    }
  } catch {
    // Graceful fallback to local blocklist result
  }

  return { allowed: true, source: 'local-fallback' };
}
