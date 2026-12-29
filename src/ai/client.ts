import { fetch } from 'expo/fetch';
import { Buffer } from 'buffer';
import { getKey, isCurrent, type Profile } from './connection';
import { AiBatchError, AiError, buildRequest, endpoint, readOutput, type Settings, type Task } from './providers';

async function readBody(response: Awaited<ReturnType<typeof fetch>>) {
  const reader = response.body?.getReader();
  if (!reader) throw new AiError('Could not read the AI response. Try again.');
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > 256 * 1024) {
      await reader.cancel();
      throw new AiBatchError('truncated');
    }
    chunks.push(value);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch { throw new AiError('Could not read the AI response. Try again.'); }
}

export async function send(config: Settings, key: string, task: Task, signal: AbortSignal) {
  const controller = new AbortController();
  const cancel = () => controller.abort();
  if (signal.aborted) throw new Error('Cancelled');
  signal.addEventListener('abort', cancel);
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    cancel();
  }, task.image ? 60000 : 30000);
  try {
    const response = await fetch(endpoint(config), {
      method: 'POST', ...buildRequest(config, key, task), redirect: 'error', credentials: 'omit', signal: controller.signal,
    });
    if (!response.ok) {
      controller.abort();
      if ([401, 403].includes(response.status)) throw new AiError('Check your API key and model access.');
      if ([402, 429].includes(response.status)) {
        const delay = Number(response.headers.get('retry-after'));
        throw new AiError('Check your API balance or try again later.', Number.isSafeInteger(delay) && delay > 0 ? delay : undefined);
      }
      if (response.status === 400) throw new AiError('Check the API key or request settings.');
      if (response.status === 413) throw new AiError('Select less text and try again.');
      if (response.status < 500) throw new AiError('Check the model and its capabilities.');
      throw new AiError('AI is unavailable. Try again later.');
    }
    return readOutput(config, await readBody(response));
  } catch (error) {
    if (timedOut && !signal.aborted) {
      throw new AiBatchError('timeout');
    }
    throw error;
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', cancel);
  }
}

export async function request(profile: Profile, task: Task, signal: AbortSignal) {
  const key = await getKey(profile);
  if (!isCurrent(profile)) throw new Error('Connection changed');
  const result = await send(profile, key, task, signal);
  if (!isCurrent(profile) || signal.aborted) throw new Error('Cancelled');
  return result;
}
