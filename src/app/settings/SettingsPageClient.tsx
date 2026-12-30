'use client';

import Link from 'next/link';
import { useState, useSyncExternalStore } from 'react';
import { Eye, EyeOff, Check, Trash2, ExternalLink, Loader2, Sparkles, Shield } from 'lucide-react';
import { AI_PROVIDERS, QWEN_REGIONS, type AIProvider } from '@/lib/ai-providers';
import { hasChatProxy, testAIConnection, type ConnectionResult } from '@/lib/ai-fetch';
import {
  getApiKeys, setApiKey, clearApiKey, maskKey, getQwenRegion, setQwenRegion, getApiKeySnapshot, subscribeApiSettings,
} from '@/lib/api-keys';
import type { ApiKeyStore } from '@/lib/api-keys';

const PROVIDER_META: Record<string, { color: string; bg: string; url: string; desc: string }> = {
  deepseek: {
    color: 'text-blue-700',
    bg: 'bg-blue-50',
    url: 'https://platform.deepseek.com/api_keys',
    desc: '高性价比推理模型，支持深度思考',
  },
  qwen: {
    color: 'text-purple-300',
    bg: 'bg-purple-50',
    url: 'https://bailian.console.aliyun.com/cn-beijing/settings/api-key',
    desc: '阿里云百炼按量付费',
  },
  kimi: {
    color: 'text-emerald-700',
    bg: 'bg-emerald-50',
    url: 'https://platform.kimi.com/console/projects/api-keys',
    desc: '月之暗面 Kimi，长上下文支持',
  },
  openai: {
    color: 'text-gray-800',
    bg: 'bg-gray-50',
    url: 'https://platform.openai.com/api-keys',
    desc: 'OpenAI GPT-4o，最强 Vision 图纸识别',
  },
  mimo: {
    color: 'text-orange-700',
    bg: 'bg-orange-50',
    url: 'https://platform.xiaomimimo.com/',
    desc: '小米 MiMo 按量付费 API，key 格式 sk-xxxxx',
  },
  'mimo-cn': {
    color: 'text-orange-700',
    bg: 'bg-orange-50',
    url: 'https://platform.xiaomimimo.com/',
    desc: '小米 MiMo Token Plan 中国集群，key 格式 tp-xxxxx',
  },
  'mimo-sgp': {
    color: 'text-orange-700',
    bg: 'bg-orange-50',
    url: 'https://platform.xiaomimimo.com/',
    desc: '小米 MiMo Token Plan 新加坡集群，key 格式 tp-xxxxx',
  },
  'mimo-ams': {
    color: 'text-orange-700',
    bg: 'bg-orange-50',
    url: 'https://platform.xiaomimimo.com/',
    desc: '小米 MiMo Token Plan 欧洲集群，key 格式 tp-xxxxx',
  },
};

export function SettingsPageClient() {
  const keys = getApiKeys(useSyncExternalStore(subscribeApiSettings, getApiKeySnapshot, () => null));
  const region = useSyncExternalStore(subscribeApiSettings, getQwenRegion, () => QWEN_REGIONS[0].id);
  const [editing, setEditing] = useState<string | null>(null);
  const [inputValue, setInputValue] = useState('');
  const [showKey, setShowKey] = useState<Record<string, boolean>>({});
  const [testResult, setTestResult] = useState<Record<string, ConnectionResult | 'testing' | null>>({});

  const changeRegion = (id: string) => {
    setQwenRegion(id);
    setTestResult(prev => ({ ...prev, qwen: null }));
  };

  const handleSave = (providerId: string) => {
    if (inputValue.trim()) {
      setApiKey(providerId, inputValue.trim());
      setTestResult(prev => ({ ...prev, [providerId]: null }));
      setShowKey(prev => ({ ...prev, [providerId]: false }));
    }
    setEditing(null);
    setInputValue('');
  };

  const handleDelete = (providerId: string) => {
    clearApiKey(providerId);
    setShowKey(prev => ({ ...prev, [providerId]: false }));
    setTestResult(prev => ({ ...prev, [providerId]: null }));
  };

  const handleTest = async (provider: AIProvider, key: string) => {
    setTestResult(prev => ({ ...prev, [provider.id]: 'testing' }));
    const result = await testAIConnection(provider, key);
    setTestResult(prev => ({ ...prev, [provider.id]: result }));
  };

  const configuredCount = Object.values(keys).filter(Boolean).length;

  return (
    <main className="rv-utility-page">
      <div className="mb-6">
        <h1 className="text-xl font-bold text-primary flex items-center gap-2">
          <Sparkles className="w-5 h-5 text-accent" />
          AI 助手设置
        </h1>
        <p className="text-sm text-muted mt-1">
          配置 API Key 后即可使用 AI 平法助手功能，至少配置一个即可
        </p>
      </div>

      <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 mb-6">
        <div className="text-xs text-blue-700 space-y-1.5">
          <p className="font-medium">新手先看</p>
          <p>1. API 是程序调用 AI 服务的接口，API Key 是调用权限钥匙。</p>
          <p>2. 只有 API Key 还不够，大多数服务商还需要账户有余额或已开通计费。</p>
          <p>3. 充值不是在 RebarViz 里充，而是在各服务商官网后台充值或绑定支付方式。</p>
          <p>4. 建议先去服务商官网开通 API、充值、创建 Key，再回到这里粘贴并测试连接。</p>
          <p>
            详细说明见：
            {' '}
            <Link href="/api-help" target="_blank" rel="noopener noreferrer" className="font-medium underline hover:text-blue-900">
              API 配置帮助文档
            </Link>
          </p>
        </div>
      </div>

      <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 mb-6">
        <div className="flex items-start gap-2">
          <Shield className="w-4 h-4 text-amber-600 mt-0.5 shrink-0" />
          <div className="text-xs text-amber-700 space-y-1">
            <p className="font-medium">安全说明</p>
            <p>API Key 保存在本机浏览器。测试和对话优先直连所选服务商。{hasChatProxy && '直连受阻时，本站会转发请求和密钥，不保存密钥。'}</p>
          </div>
        </div>
      </div>

      <div className="bg-rose-50 border border-rose-200 rounded-xl p-4 mb-6">
        <div className="text-xs text-rose-700 space-y-1">
          <p className="font-medium">计费提醒</p>
          <p>每次测试会向默认模型发送一条简短请求，可能消耗少量额度。</p>
        </div>
      </div>

      <div className="space-y-4">
        {AI_PROVIDERS.map(provider => {
          const meta = PROVIDER_META[provider.id];
          const key = keys[provider.id as keyof ApiKeyStore];
          const isEditing = editing === provider.id;
          const isShow = showKey[provider.id];
          const result = testResult[provider.id];
          const isTesting = result === 'testing';

          return (
            <div key={provider.id} className="bg-white rounded-xl border border-gray-200 overflow-hidden">
              <div className={`px-5 py-4 ${meta.bg} border-b border-gray-100`}>
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className={`font-semibold ${meta.color}`}>{provider.name}</h3>
                    <p className="text-xs text-muted mt-0.5">{meta.desc}</p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2 whitespace-nowrap">
                    {key && !isEditing && (
                      <span className="flex items-center gap-1 text-[11px] font-medium text-green-700 bg-green-50 px-2 py-0.5 rounded-full">
                        <Check className="w-3 h-3" /> 已配置
                      </span>
                    )}
                    <a
                      href={meta.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center gap-1 text-xs text-accent hover:underline"
                    >
                      获取 Key <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                </div>
              </div>

              <div className="px-5 py-4">
                {isEditing ? (
                  <div className="space-y-3">
                    <div>
                      <label className="text-xs text-muted mb-1 block">API Key</label>
                      <input
                        type="password"
                        autoComplete="off"
                        value={inputValue}
                        onChange={e => setInputValue(e.target.value)}
                        placeholder={`输入 ${provider.name} API Key`}
                        className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm outline-none focus:border-accent focus:ring-2 focus:ring-accent/10 transition-colors font-mono"
                        autoFocus
                        onKeyDown={e => { if (e.key === 'Enter') handleSave(provider.id); if (e.key === 'Escape') { setEditing(null); setInputValue(''); } }}
                      />
                      <p className="mt-1 text-[11px] text-muted">
                        提醒：创建 Key 后，通常还需要去 {provider.name} 官网确认账户有余额或已开通计费，否则接口仍可能无法使用。
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => handleSave(provider.id)}
                        disabled={!inputValue.trim()}
                        className="px-4 py-1.5 bg-accent text-white text-xs font-medium rounded-lg hover:bg-blue-600 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
                      >
                        保存
                      </button>
                      <button
                        onClick={() => { setEditing(null); setInputValue(''); }}
                        className="px-4 py-1.5 bg-gray-100 text-muted text-xs font-medium rounded-lg hover:bg-gray-200 transition-colors cursor-pointer"
                      >
                        取消
                      </button>
                    </div>
                  </div>
                ) : key ? (
                  <div className="space-y-3">
                    <div className="flex items-center gap-2">
                      <code className="min-w-0 break-all flex-1 text-sm font-mono text-gray-600 bg-gray-50 px-3 py-2 rounded-lg">
                        {isShow ? key : maskKey(key)}
                      </code>
                      <button
                        onClick={() => setShowKey(prev => ({ ...prev, [provider.id]: !isShow }))}
                        className="p-2 rounded-lg text-muted hover:bg-gray-100 transition-colors cursor-pointer"
                        title={isShow ? '隐藏' : '显示'}
                      >
                        {isShow ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {provider.id === 'qwen' && (
                        <label className="flex w-full sm:w-auto items-center gap-2 text-xs text-muted">
                          Key 地域
                          <select
                            value={region}
                            disabled={isTesting}
                            onChange={event => changeRegion(event.target.value)}
                            className="flex-1 rounded-lg border border-gray-200 bg-white py-1 px-1.5 text-xs text-gray-700"
                          >
                            {QWEN_REGIONS.map(item => (
                              <option key={item.id} value={item.id}>{item.name}</option>
                            ))}
                          </select>
                        </label>
                      )}
                      <button
                        disabled={isTesting}
                        onClick={() => { setEditing(provider.id); setInputValue(key); }}
                        className="px-3 py-1.5 bg-gray-100 text-gray-700 text-xs font-medium rounded-lg hover:bg-gray-200 transition-colors cursor-pointer"
                      >
                        修改
                      </button>
                      <button
                        onClick={() => handleTest(provider, key)}
                        disabled={isTesting}
                        className="px-3 py-1.5 bg-accent/10 text-accent text-xs font-medium rounded-lg hover:bg-accent/20 disabled:opacity-50 transition-colors cursor-pointer flex items-center gap-1"
                      >
                        {isTesting ? <Loader2 className="w-3 h-3 animate-spin" /> : null}
                        测试连接
                      </button>
                      <button
                        disabled={isTesting}
                        onClick={() => handleDelete(provider.id)}
                        className="p-1.5 rounded-lg text-red-400 hover:bg-red-50 hover:text-red-600 transition-colors cursor-pointer"
                        title="删除"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                      {result && result !== 'testing' && (
                        result.ok ? (
                          <span role="status" className="text-xs text-green-700 flex items-center gap-1">
                            <Check className="w-3 h-3" /> 连接成功
                          </span>
                        ) : (
                          <span role="alert" className="text-xs text-red-500 leading-5">{result.message}</span>
                        )
                      )}
                    </div>
                  </div>
                ) : (
                  <button
                    onClick={() => { setEditing(provider.id); setInputValue(''); }}
                    className="w-full py-3 border-2 border-dashed border-gray-200 rounded-lg text-sm text-muted hover:border-accent hover:text-accent transition-colors cursor-pointer"
                  >
                    + 添加 API Key
                  </button>
                )}

                {/* Models info */}
                <div className="mt-3 pt-3 border-t border-gray-100">
                  <p className="text-[11px] text-muted">
                    默认模型 <span className="inline-block">{provider.defaultModel}</span>
                    <span className="block mt-1 sm:inline sm:ml-3 sm:mt-0">可选模型 {provider.models.filter(model => model !== provider.defaultModel).join('、')}</span>
                  </p>
                  <p className="text-[11px] text-muted mt-1">
                    充值 / 开通计费请前往：
                    {' '}
                    <a href={meta.url} target="_blank" rel="noopener noreferrer" className="underline hover:text-accent">
                      {provider.name} 官网
                    </a>
                  </p>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {configuredCount > 0 && (
        <div className="mt-6 p-4 bg-green-50 border border-green-200 rounded-xl">
          <p className="text-sm text-green-700">
            已配置 {configuredCount} 个 AI 服务商，点击页面右下角 ✨ 按钮即可开始使用 AI 平法助手。
          </p>
        </div>
      )}
    </main>
  );
}
