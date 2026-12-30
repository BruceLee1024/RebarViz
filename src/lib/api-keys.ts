/**
 * Client-side API key management via localStorage
 * Keys are stored locally in the browser, never sent to our server for storage.
 * On hosts with a backend, the same-origin chat proxy can forward a request.
 */

import { QWEN_REGIONS } from './ai-providers';

const STORAGE_KEY = 'rebarviz_api_keys';
const QWEN_REGION_KEY = 'rebarviz_qwen_region';
const CHANGE_EVENT = 'rebarviz-api-settings-change';

export function subscribeApiSettings(onChange: () => void) {
  window.addEventListener('storage', onChange);
  window.addEventListener(CHANGE_EVENT, onChange);
  return () => {
    window.removeEventListener('storage', onChange);
    window.removeEventListener(CHANGE_EVENT, onChange);
  };
}

function readLocalValue(key: string) {
  try {
    return typeof window === 'undefined' ? null : localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function getQwenRegion(): string {
  const region = readLocalValue(QWEN_REGION_KEY);
  return QWEN_REGIONS.find(item => item.id === region)?.id ?? QWEN_REGIONS[0].id;
}

export function setQwenRegion(region: string): void {
  localStorage.setItem(QWEN_REGION_KEY, region);
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

export interface ApiKeyStore {
  deepseek?: string;
  qwen?: string;
  kimi?: string;
  openai?: string;
  mimo?: string;
  'mimo-cn'?: string;
  'mimo-sgp'?: string;
  'mimo-ams'?: string;
}

export function getApiKeySnapshot() {
  return readLocalValue(STORAGE_KEY);
}

export function getApiKeys(raw = getApiKeySnapshot()): ApiKeyStore {
  try {
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export function setApiKeys(keys: ApiKeyStore): void {
  if (typeof window === 'undefined') return;
  localStorage.setItem(STORAGE_KEY, JSON.stringify(keys));
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

export function getApiKey(providerId: string): string | undefined {
  const keys = getApiKeys();
  return keys[providerId as keyof ApiKeyStore];
}

export function setApiKey(providerId: string, key: string): void {
  const keys = getApiKeys();
  keys[providerId as keyof ApiKeyStore] = key;
  setApiKeys(keys);
}

export function clearApiKey(providerId: string): void {
  const keys = getApiKeys();
  delete keys[providerId as keyof ApiKeyStore];
  if (providerId === 'qwen' && typeof window !== 'undefined') localStorage.removeItem(QWEN_REGION_KEY);
  setApiKeys(keys);
}

/** Mask key for display: sk-abc...xyz */
export function maskKey(key: string): string {
  if (!key || key.length < 10) return key ? '••••••••' : '';
  return key.slice(0, 6) + '••••••' + key.slice(-4);
}
