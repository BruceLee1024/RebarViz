import { qwenBaseUrl, type AIProvider } from './ai-providers';

export interface AIRequest {
  provider: AIProvider;
  model: string;
  apiKey: string;
  qwenRegion?: string;
  systemPrompt?: string;
  messages: Array<{ role: string; content?: unknown; tool_calls?: unknown; tool_call_id?: string; name?: string }>;
  tools?: unknown[];
  tool_choice?: string;
  stream?: boolean;
  temperature?: number;
  max_tokens?: number;
  signal?: AbortSignal;
}

// Some upstream error messages echo the submitted key. Never log or display them verbatim.
function providerError(provider: AIProvider, status: number, detail: string): string {
  if (status === 402 || /arrearage|insufficient[_ ]?(balance|quota)|exceededquota\.freetieronly|billing|余额不足|欠费/i.test(detail)) {
    return '请检查账户余额、可用额度和计费状态';
  }
  if (status === 401 || /invalid[_ ]?api[_ ]?key|incorrect_api_key/i.test(detail)) {
    return provider.id === 'qwen'
      ? '鉴权失败，请核对百炼按量付费 Key 和创建时选择的地域'
      : '鉴权失败，请核对开放平台 API Key 是否完整、有效';
  }
  if (status === 404 || /model[_ .-]?not[_ .-]?found|model.*does not exist/i.test(detail)) {
    return '模型不可用，请确认服务商已为该账号开通此模型';
  }
  if (status === 403) return '访问被拒绝，请检查模型权限和 IP 白名单';
  if (status === 429) return '请求过于频繁，请稍后重试';
  if (status === 408 || status === 504) return '服务商响应超时，请稍后重试';
  if (status >= 500) return '服务商暂时不可用，请稍后重试';
  if (/tool|function.call/i.test(detail)) return '当前模型不支持此工具调用（tools）';
  if (/context_length|too many tokens|maximum context/i.test(detail)) return '对话过长，请缩短输入或开启新对话';
  return '请求被拒绝，请检查模型及请求参数';
}

/** Browser and server use the exact same provider-specific headers and payload. */
export async function requestProvider(opts: AIRequest): Promise<Response> {
  const { provider, model, apiKey, qwenRegion, systemPrompt, messages, tools, tool_choice, stream = true,
    max_tokens = 4096, signal } = opts;
  const baseUrl = provider.id === 'qwen' && qwenRegion ? qwenBaseUrl(qwenRegion) : provider.baseUrl;
  const payload = {
    model,
    messages: systemPrompt ? [{ role: 'system', content: systemPrompt }, ...messages] : messages,
    stream,
    temperature: provider.temperature === null ? undefined : provider.temperature ?? opts.temperature ?? 0.3,
    [provider.maxTokensParam ?? 'max_tokens']: max_tokens,
    ...(tools?.length ? { tools, tool_choice } : {}),
    ...provider.extraParams,
  };

  const response = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(provider.authHeader === 'api-key' ? { 'api-key': apiKey } : { Authorization: `Bearer ${apiKey}` }),
    },
    body: JSON.stringify(payload),
    signal,
  });
  if (response.ok) return response;

  const detail = await response.text().catch(() => '');
  const error = `${providerError(provider, response.status, detail)}（HTTP ${response.status}）`;
  return Response.json({ error }, { status: response.status });
}
