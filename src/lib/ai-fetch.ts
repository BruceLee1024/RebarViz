import type { AIProvider } from './ai-providers';
import { getQwenRegion } from './api-keys';
import { requestProvider, type AIRequest } from './ai-request';

const proxyRequired = new Set<string>();
export const hasChatProxy = process.env.NEXT_PUBLIC_STATIC_EXPORT !== 'true';

/** Retry only network failures through the same-origin proxy, never an explicit API rejection. */
export async function aiFetch(opts: Omit<AIRequest, 'qwenRegion'> & { recheckDirect?: boolean }): Promise<{ response: Response; proxied: boolean }> {
  const { provider, signal, recheckDirect, ...params } = opts;
  const qwenRegion = provider.id === 'qwen' ? getQwenRegion() : undefined;
  const endpoint = qwenRegion ?? provider.id;

  if (recheckDirect) proxyRequired.delete(endpoint);
  if (!hasChatProxy || !proxyRequired.has(endpoint)) {
    try {
      const response = await requestProvider({ ...opts, qwenRegion });
      return { response, proxied: false };
    } catch (err) {
      if (!hasChatProxy || signal?.aborted || !(err instanceof TypeError) ||
          !/fetch|network|load failed/i.test(err.message)) throw err;
    }
  }

  const response = await fetch('/api/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ providerId: provider.id, ...params, qwenRegion }),
    signal,
    redirect: 'error',
  });
  if (response.ok && !response.headers.get('content-type')?.includes('text/html')) {
    proxyRequired.add(endpoint);
  } else {
    proxyRequired.delete(endpoint);
  }
  return { response, proxied: true };
}

export type ConnectionResult = { ok: true } | { ok: false; message: string };

export async function testAIConnection(provider: AIProvider, apiKey: string): Promise<ConnectionResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 30_000);
  try {
    const { response, proxied } = await aiFetch({
      provider,
      apiKey,
      model: provider.defaultModel,
      messages: [{ role: 'user', content: '只回复 OK' }],
      recheckDirect: true,
      stream: false,
      // K3 always reasons before emitting content. Leave room for that in the limit.
      max_tokens: provider.id === 'kimi' ? 512 : 50,
      signal: controller.signal,
    });
    const data = await response.json().catch(() => null);
    controller.signal.throwIfAborted();
    if (!response.ok && typeof data?.error === 'string' && !data.error.includes(apiKey)) {
      return { ok: false, message: data.error };
    }
    if (proxied && !data) {
      return { ok: false, message: `站内转发不可用（HTTP ${response.status}），请检查部署或网络` };
    }
    const content = data?.choices?.[0]?.message?.content;
    if (!response.ok || data?.error || typeof content !== 'string' || !content.trim()) {
      return { ok: false, message: `未收到有效的模型回复（HTTP ${response.status}）` };
    }
    return { ok: true };
  } catch (err) {
    if (controller.signal.aborted || (err instanceof Error && err.name === 'TimeoutError')) {
      return { ok: false, message: '请求超时，请稍后重试' };
    }
    return { ok: false, message: hasChatProxy
      ? '网络请求失败，请检查网络和站内转发服务'
      : '浏览器直连失败，静态站点不支持转发，请检查网络或改用服务端版本' };
  } finally {
    clearTimeout(timer);
  }
}
