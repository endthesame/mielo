import { z } from 'zod';
import type { Message } from '../i18n/messages';

export const provider = z.enum(['gemini', 'claude', 'custom']);
export const settings = z.object({
  provider, model: z.string().trim().min(1).max(160), base: z.string().max(512),
  instant: z.boolean().default(false), images: z.boolean(), strict: z.boolean(), enabled: z.boolean(),
});
export type Settings = z.infer<typeof settings>;
export const models = {
  gemini: 'gemini-3.8-flash',
  claude: 'claude-haiku-4-5-20251001',
  custom: '',
};

export class AiError extends Error {
  constructor(readonly label: Message, readonly retryAfter?: number) { super(label); }
}

export class AiBatchError extends AiError {
  constructor(reason: 'timeout' | 'truncated') {
    super(reason === 'timeout'
      ? 'The AI request timed out. Check your connection or try a smaller request.'
      : 'The AI response was cut short. Try a smaller request.');
  }
}

export function endpoint(config: Settings) {
  if (config.provider === 'gemini') return 'https://generativelanguage.googleapis.com/v1beta/interactions';
  if (config.provider === 'claude') return 'https://api.anthropic.com/v1/messages';
  const base = config.base.trim();
  if (!/^https:\/\/[^\s\\?#@]+$/i.test(base)) throw new AiError('Enter an HTTPS base URL without credentials or query parameters.');
  let url: URL;
  try { url = new URL(base); }
  catch { throw new AiError('Enter an HTTPS base URL without credentials or query parameters.'); }
  if (!url.hostname || url.username || url.password) throw new AiError('Enter an HTTPS base URL without credentials or query parameters.');
  const normalized = url.href.replace(/\/+$/, '');
  if (normalized.endsWith('/chat/completions')) throw new AiError('Enter the base URL without /chat/completions.');
  return normalized + '/chat/completions';
}

export function recipient(config: Settings) {
  if (config.provider === 'gemini') return 'Google Gemini';
  if (config.provider === 'claude') return 'Anthropic Claude';
  return new URL(endpoint(config)).host;
}

export type Task = {
  instruction: string;
  input: object;
  schema: object;
  image?: string;
};

export function buildRequest(config: Settings, key: string, task: Task) {
  const { provider } = config;
  const model = config.model.trim();
  const { instruction, schema, image } = task;
  const text = JSON.stringify(task.input);
  if (text.length > 24000) throw new AiError('Select less text and try again.');
  if (image && !config.images) throw new AiError('Check the model and its capabilities.');
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  let body: object;
  if (provider === 'gemini') {
    headers['x-goog-api-key'] = key;
    headers['Api-Revision'] = '2026-05-20';
    body = {
      model, store: false, system_instruction: instruction,
      input: image ? [{ type: 'text', text }, { type: 'image', data: image, mime_type: 'image/jpeg' }] : text,
      response_format: { type: 'text', mime_type: 'application/json', schema },
      generation_config: { max_output_tokens: 8192 },
    };
  } else if (provider === 'claude') {
    headers['x-api-key'] = key;
    headers['anthropic-version'] = '2023-06-01';
    const content = image ? [
      { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: image } },
      { type: 'text', text },
    ] : text;
    body = {
      model, system: instruction, messages: [{ role: 'user', content }], max_tokens: 8192,
      output_config: { format: { type: 'json_schema', schema } },
    };
  } else {
    headers.Authorization = 'Bearer ' + key;
    const content = image ? [{ type: 'text', text }, { type: 'image_url', image_url: { url: 'data:image/jpeg;base64,' + image } }] : text;
    body = {
      model, stream: false, max_tokens: 8192,
      messages: [
        { role: 'system', content: config.strict ? instruction : instruction + '\nUse this JSON schema: ' + JSON.stringify(schema) },
        { role: 'user', content },
      ],
      response_format: config.strict ? { type: 'json_schema', json_schema: { name: 'result', strict: true, schema } } : undefined,
    };
  }
  return { headers, body: JSON.stringify(body) };
}

const blocks = z.array(z.object({ type: z.string(), text: z.string().optional() }));
const gemini = z.object({ status: z.literal('completed'), steps: z.array(z.object({ type: z.string(), content: z.unknown() })) });
const claude = z.object({ stop_reason: z.literal('end_turn'), content: blocks });
const chat = z.object({ choices: z.array(z.object({ finish_reason: z.literal('stop'), message: z.object({ content: z.string(), refusal: z.nullish(z.never()) }) })) });

const truncated = {
  custom: z.object({ choices: z.tuple([z.object({ finish_reason: z.literal('length') })]).rest(z.unknown()) }),
  claude: z.object({ stop_reason: z.literal('max_tokens') }),
  gemini: z.object({ status: z.literal('incomplete') }),
};

export function readOutput(config: Settings, response: unknown): unknown {
  if (truncated[config.provider].safeParse(response).success) throw new AiBatchError('truncated');
  try {
    let output: string;
    if (config.provider === 'custom') output = chat.parse(response).choices[0].message.content;
    else {
      const content = config.provider === 'gemini'
        ? blocks.parse(gemini.parse(response).steps.filter(step => step.type === 'model_output').at(-1)?.content)
        : claude.parse(response).content;
      output = content.filter(block => block.type === 'text').map(block => block.text).join('');
    }
    return JSON.parse(output);
  } catch {
    throw new AiError('Could not read the AI response. Try again.');
  }
}
