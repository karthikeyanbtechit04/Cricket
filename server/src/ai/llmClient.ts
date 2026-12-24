import type { AppConfig } from '../config.js';

export interface LlmGenerateOptions {
  systemPrompt: string;
  userPrompt: string;
  temperature?: number;
  maxTokens?: number;
  jsonMode?: boolean;
  timeoutMs?: number;
}

export interface LlmClient {
  readonly isConfigured: boolean;
  readonly provider: 'gemini' | 'groq';
  readonly model: string;
  generate(options: LlmGenerateOptions): Promise<string | null>;
}

export function createLlmClient(
  config: Pick<AppConfig, 'llmProvider' | 'llmApiKey' | 'llmModel' | 'llmTimeoutMs'>
): LlmClient {
  const apiKey = config.llmApiKey?.trim();
  const isConfigured = Boolean(apiKey);

  return {
    isConfigured,
    provider: config.llmProvider,
    model: config.llmModel,

    async generate(options: LlmGenerateOptions): Promise<string | null> {
      if (!apiKey) return null;

      const timeoutMs = options.timeoutMs ?? config.llmTimeoutMs;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);

      try {
        if (config.llmProvider === 'groq') {
          const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${apiKey}`,
            },
            body: JSON.stringify({
              model: config.llmModel,
              messages: [
                { role: 'system', content: options.systemPrompt },
                { role: 'user', content: options.userPrompt },
              ],
              temperature: options.temperature ?? 0.2,
              max_tokens: options.maxTokens ?? 180,
              ...(options.jsonMode ? { response_format: { type: 'json_object' } } : {}),
            }),
            signal: controller.signal,
          });

          if (!response.ok) return null;
          const data = (await response.json()) as {
            choices?: { message?: { content?: string } }[];
          };
          const text = data.choices?.[0]?.message?.content?.trim();
          return text && text.length > 0 ? text : null;
        }

        // Gemini generateContent API
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
          config.llmModel
        )}:generateContent?key=${encodeURIComponent(apiKey)}`;

        const response = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            systemInstruction: {
              parts: [{ text: options.systemPrompt }],
            },
            contents: [
              {
                role: 'user',
                parts: [{ text: options.userPrompt }],
              },
            ],
            generationConfig: {
              temperature: options.temperature ?? 0.2,
              maxOutputTokens: options.maxTokens ?? 180,
              ...(options.jsonMode ? { responseMimeType: 'application/json' } : {}),
            },
          }),
          signal: controller.signal,
        });

        if (!response.ok) return null;
        const data = (await response.json()) as {
          candidates?: { content?: { parts?: { text?: string }[] } }[];
        };
        const text = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
        return text && text.length > 0 ? text : null;
      } catch {
        return null;
      } finally {
        clearTimeout(timer);
      }
    },
  };
}
