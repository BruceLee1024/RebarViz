import { AI_PROVIDERS, QWEN_REGIONS } from '../../../lib/ai-providers';
import { requestProvider, type AIRequest } from '../../../lib/ai-request';

// Edge timed out before the Beijing endpoint sent headers. Keep the relay
// near the providers without changing the user's selected DashScope region.
export const runtime = 'nodejs';
export const preferredRegion = 'hkg1';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS });
}

type ProxyRequest = Omit<AIRequest, 'provider' | 'signal' | 'model' | 'apiKey'> & {
  providerId: string;
  model?: string;
  apiKey?: string;
};

function failure(error: string, status: number) {
  return Response.json({ error }, { status, headers: CORS });
}

/** Forward to a configured provider only. The browser never supplies a destination URL. */
export async function POST(req: Request) {
  const body: ProxyRequest | null = await req.json().catch(() => null);
  if (!body || !Array.isArray(body.messages)) return failure('请求缺少对话消息', 400);

  const provider = AI_PROVIDERS.find(p => p.id === body.providerId);
  if (!provider) return failure('未知的 AI 提供商', 400);
  if (provider.id === 'qwen' && body.qwenRegion !== undefined &&
      !QWEN_REGIONS.some(region => region.id === body.qwenRegion)) {
    return failure('未知的百炼地域', 400);
  }
  const apiKey = body.apiKey || process.env[provider.envKey];
  if (!apiKey) return failure(`未配置 ${provider.name} API Key，请在设置页面中添加`, 400);

  try {
    const response = await requestProvider({
      ...body,
      provider,
      apiKey,
      model: body.model || provider.defaultModel,
      signal: req.signal,
    });
    // Some hosts replace upstream 404s with an HTML error page. Keep the original
    // code in the sanitized JSON message and distinguish it from a missing proxy.
    return new Response(response.body, {
      status: response.status === 404 ? 400 : response.status,
      headers: {
        ...CORS,
        'Content-Type': response.headers.get('content-type') || 'application/json',
        'Cache-Control': 'no-store',
      },
    });
  } catch {
    return failure('站内转发无法连接服务商，请检查服务器网络或稍后重试', 502);
  }
}
