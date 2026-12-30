const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rebar-ai-'));
after(() => fs.rmSync(dir, { recursive: true, force: true }));
execFileSync(process.execPath, [require.resolve('typescript/bin/tsc'),
  'src/app/api/chat/route.ts', 'src/lib/ai-agent-engine.ts', '--rootDir', 'src',
  '--outDir', dir, '--module', 'commonjs', '--target', 'es2020', '--strict', '--skipLibCheck',
], { cwd: root });

const { AI_PROVIDERS } = require(path.join(dir, 'lib/ai-providers.js'));
const { aiFetch, testAIConnection } = require(path.join(dir, 'lib/ai-fetch.js'));
const { POST } = require(path.join(dir, 'app/api/chat/route.js'));
const { runAgent } = require(path.join(dir, 'lib/ai-agent-engine.js'));
const provider = id => AI_PROVIDERS.find(p => p.id === id);
const key = 'dummy-connection-fixture';
const answer = () => Response.json({ choices: [{ message: { role: 'assistant', content: 'OK' } }] });

test('Qwen 与 Kimi 的默认对话和识图使用在服模型，按各自协议传参', async t => {
  const requests = [];
  t.mock.method(global, 'fetch', async (url, init) => {
    requests.push({ url, headers: init.headers, body: JSON.parse(init.body) });
    return answer();
  });
  for (const id of ['qwen', 'kimi']) {
    const p = provider(id);
    const messages = [{ role: 'user', content: [{ type: 'text', text: '识图' }] }];
    await aiFetch({ provider: p, model: p.visionModel, apiKey: key, messages,
      systemPrompt: '规则', tools: [{ type: 'function' }], tool_choice: 'auto', stream: false, max_tokens: 512 });
    const { url, headers, body } = requests.at(-1);
    assert.equal(headers.Authorization, 'Bearer ' + key);
    assert.equal(body.model, p.defaultModel);
    assert.equal(body.stream, false);
    assert.equal(body.tool_choice, 'auto');
    assert.deepEqual(body.messages, [{ role: 'system', content: '规则' }, ...messages]);
    if (id === 'qwen') {
      assert.equal(url, 'https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions');
      assert.equal(body.model, 'qwen3.8-flash');
      assert.equal(body.enable_thinking, false);
      assert.equal(body.max_tokens, 512);
    } else {
      assert.equal(url, 'https://api.moonshot.cn/v1/chat/completions');
      assert.equal(body.model, 'kimi-k3.2-flash');
      assert.equal(body.reasoning_effort, 'low');
      assert.equal(body.max_completion_tokens, 512);
      for (const field of ['enable_thinking', 'temperature', 'max_tokens']) assert.ok(!(field in body));
    }
  }
});

test('测试连接和正式请求保持相同鉴权及模型参数，只有直连失败的两家走代理', async t => {
  const requests = [];
  t.mock.method(global, 'fetch', async (url, init) => {
    const body = JSON.parse(init.body);
    requests.push([url, body.model]);
    if (url !== '/api/chat' && !url.includes('deepseek.com')) throw new TypeError('Failed to fetch');
    return answer();
  });
  for (const id of ['deepseek', 'qwen', 'kimi']) {
    assert.deepEqual(await testAIConnection(provider(id), key), { ok: true });
  }
  assert.deepEqual(requests, [
    ['https://api.deepseek.com/v1/chat/completions', 'deepseek-chat'],
    ['https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions', 'qwen3.8-flash'],
    ['/api/chat', 'qwen3.8-flash'],
    ['https://api.moonshot.cn/v1/chat/completions', 'kimi-k3.2-flash'],
    ['/api/chat', 'kimi-k3.2-flash'],
  ]);
});

test('服务商明确拒绝时不重试，区分鉴权、额度、权限、模型、限流且不回显密钥', async t => {
  let response;
  const mock = t.mock.method(global, 'fetch', async () => response);
  for (const [status, code, expected] of [
    [401, 'InvalidApiKey', /地域/],
    [403, 'Arrearage', /余额/],
    [403, 'AccessDenied', /权限/],
    [404, 'ModelNotFound', /模型/],
    [429, 'RateLimit', /频繁|限流/],
    [429, 'insufficient_quota', /额度/],
    [503, 'ServiceUnavailable', /服务/],
  ]) {
    response = Response.json({ error: { code, message: 'sensitive ' + key } }, { status });
    const result = await testAIConnection(provider('qwen'), key);
    assert.equal(result.ok, false);
    assert.match(result.message, expected);
    assert.ok(result.message.includes(String(status)));
    assert.ok(!result.message.includes(key));
  }
  assert.equal(mock.mock.callCount(), 7);
});

test('空响应、HTML、200 内嵌错误和缺少回复的结果不能显示成功', async t => {
  const responses = [new Response(null, { status: 204 }), new Response('<html>error</html>'),
    Response.json({ error: { message: key } }), Response.json({ choices: [] }),
    Response.json({ choices: [{ message: { content: '' } }] })];
  t.mock.method(global, 'fetch', async () => responses.shift());
  while (responses.length) {
    const result = await testAIConnection(provider('kimi'), key);
    assert.equal(result.ok, false);
    assert.ok(!result.message.includes(key));
  }
});

test('超时后停止测试，不发起第二个请求', async t => {
  const mock = t.mock.method(global, 'fetch', async () => { throw new DOMException('expired', 'TimeoutError'); });
  const result = await testAIConnection(provider('qwen'), key);
  assert.equal(result.ok, false);
  assert.match(result.message, /超时/);
  assert.equal(mock.mock.callCount(), 1);
});

const proxyRequest = body => POST(new Request('http://localhost/api/chat', {
  method: 'POST', body: JSON.stringify({ apiKey: key, messages: [{ role: 'user', content: 'OK' }], ...body }),
}));

test('转发只允许预设的百炼地域，服务端重建鉴权和模型参数', async t => {
  const calls = [];
  t.mock.method(global, 'fetch', async (url, init) => {
    calls.push({ url, headers: init.headers, body: JSON.parse(init.body) });
    return answer();
  });
  const invalid = await proxyRequest({ providerId: 'qwen', qwenRegion: 'unrecognised' });
  assert.equal(invalid.status, 400);
  assert.equal(calls.length, 0);

  const qwen = await proxyRequest({ providerId: 'qwen', qwenRegion: 'ap-southeast-1', stream: false });
  assert.equal(qwen.status, 200);
  assert.equal(calls[0].url, 'https://dashscope-intl.aliyuncs.com/compatible-mode/v1/chat/completions');
  assert.equal(calls[0].body.enable_thinking, false);
  assert.equal(calls[0].body.model, provider('qwen').defaultModel);
  const kimi = await proxyRequest({ providerId: 'kimi', temperature: 0.3, max_tokens: 512, stream: false });
  assert.equal(kimi.status, 200);
  assert.equal(calls[1].body.max_completion_tokens, 512);
  assert.ok(!('temperature' in calls[1].body));
  assert.equal(calls[1].body.reasoning_effort, 'low');
  assert.equal(calls[1].headers.Authorization, 'Bearer ' + key);
  assert.ok(!JSON.stringify(calls[1].body).includes(key));

  await proxyRequest({ providerId: 'mimo', max_tokens: 50 });
  assert.equal(calls[2].headers['api-key'], key);
  assert.equal(calls[2].body.max_completion_tokens, 50);
});

test('站内转发保留原始错误状态提示，避免上游回显的密钥进入客户端', async t => {
  t.mock.method(global, 'fetch', async () => Response.json({ error: { message: key } }, { status: 404 }));
  const res = await proxyRequest({ providerId: 'kimi', stream: false });
  const { error } = await res.json();
  assert.match(error, /模型.*404/);
  assert.ok(!error.includes(key));
});

test('Kimi 规划、工具和流式回答均使用当前模型，并原样回传中间的 assistant 消息', async t => {
  const plan = { role: 'assistant', content: '先查看当前状态', reasoning_content: 'fixture-plan' };
  const call = {
    role: 'assistant', content: null, reasoning_content: 'fixture-call',
    tool_calls: [{ id: 'id-1', type: 'function', function: { name: 'get_current_state', arguments: '{}' } }],
  };
  const requests = [];
  t.mock.method(global, 'fetch', async (url, init) => {
    requests.push(JSON.parse(init.body));
    if (requests.length < 3) {
      return Response.json({ choices: [{ message: requests.length === 1 ? plan : call }] });
    }
    return new Response('data: {"choices":[{"delta":{"content":"完成"}}]}\n\ndata: [DONE]\n\n',
      { headers: { 'Content-Type': 'text/event-stream' } });
  });
  const kimi = provider('kimi');
  const result = await runAgent({
    provider: kimi, apiKey: key, model: kimi.defaultModel, maxToolRounds: 2, componentType: 'beam', context: '',
  }, [{ role: 'user', content: '请先检查当前参数然后对比方案' }], {
    onGetCurrentState: () => ({ success: true, message: 'ok' }),
  }, { onStepAdded() {}, onStreamUpdate() {}, onParamsApplied() {} }, new AbortController().signal);
  assert.equal(result.assistantContent, '完成');
  assert.equal(requests.length, 3);
  assert.deepEqual(requests[1].messages.at(-2), plan);
  assert.deepEqual(requests[2].messages.at(-2), call);
  assert.equal(requests[2].messages.at(-1).tool_call_id, 'id-1');
  assert.equal(requests[2].stream, true);
  assert.ok(requests.every(r => r.model === kimi.defaultModel && !('temperature' in r)));
});

test('图纸识别缺少不确定字段等必要数据时，拒绝进入结果页', () => {
  const { parseScanResult } = require(path.join(dir, 'lib/ai-vision-prompt.js'));
  const complete = {
    detectedType: 'beam', confidence: 0.8, params: { sectionWidth: 300 },
    uncertain: ['sectionWidth'], rawAnnotations: '', summary: '测试图纸',
  };
  assert.deepEqual(parseScanResult(JSON.stringify(complete)), complete);
  for (const change of [{ uncertain: undefined }, { uncertain: {} }, { params: [] },
    { confidence: null }, { detectedType: 'other' }, { summary: {} }]) {
    assert.equal(parseScanResult(JSON.stringify({ ...complete, ...change })), null);
  }
});

test('静态导出遇到网络错误不向 /api/chat 发送密钥', async t => {
  const filename = require.resolve(path.join(dir, 'lib/ai-fetch.js'));
  const original = process.env.NEXT_PUBLIC_STATIC_EXPORT;
  const cached = require.cache[filename];
  t.after(() => {
    if (original === undefined) delete process.env.NEXT_PUBLIC_STATIC_EXPORT;
    else process.env.NEXT_PUBLIC_STATIC_EXPORT = original;
    require.cache[filename] = cached;
  });
  process.env.NEXT_PUBLIC_STATIC_EXPORT = 'true';
  delete require.cache[filename];
  const client = require(filename);
  const mock = t.mock.method(global, 'fetch', async () => { throw new TypeError('Failed to fetch'); });
  const result = await client.testAIConnection(provider('kimi'), key);
  assert.equal(result.ok, false);
  assert.match(result.message, /静态站点/);
  assert.equal(mock.mock.callCount(), 1);
  assert.equal(mock.mock.calls[0].arguments[0], 'https://api.moonshot.cn/v1/chat/completions');
});
