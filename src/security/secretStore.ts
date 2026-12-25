import { Capacitor, registerPlugin } from '@capacitor/core';

interface SecureStorageNative {
  get(options: { key: string }): Promise<{ value: string | null }>;
  set(options: { key: string; value: string }): Promise<void>;
  remove(options: { key: string }): Promise<void>;
}

const native = registerPlugin<SecureStorageNative>('SecureStorage');
const DEV_PREFIX = 'aimemo.dev.secret.';

async function browserGet(key: string): Promise<string | null> {
  if (typeof localStorage === 'undefined') {
    return null;
  }
  return localStorage.getItem(`${DEV_PREFIX}${key}`);
}

async function browserSet(key: string, value: string): Promise<void> {
  if (typeof localStorage === 'undefined') {
    throw new Error('当前环境不支持安全存储。');
  }
  localStorage.setItem(`${DEV_PREFIX}${key}`, value);
}

async function browserRemove(key: string): Promise<void> {
  if (typeof localStorage === 'undefined') {
    return;
  }
  localStorage.removeItem(`${DEV_PREFIX}${key}`);
}

export async function getSecret(key: string): Promise<string | null> {
  if (Capacitor.isNativePlatform()) {
    const result = await native.get({ key });
    return result.value;
  }
  return browserGet(key);
}

export async function setSecret(key: string, value: string): Promise<void> {
  if (Capacitor.isNativePlatform()) {
    await native.set({ key, value });
    return;
  }
  await browserSet(key, value);
}

export async function removeSecret(key: string): Promise<void> {
  if (Capacitor.isNativePlatform()) {
    await native.remove({ key });
    return;
  }
  await browserRemove(key);
}