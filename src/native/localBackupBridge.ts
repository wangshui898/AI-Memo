import { Capacitor, registerPlugin } from '@capacitor/core';

interface LocalBackupNative {
  saveFile(options: { fileName: string; dataBase64: string; mimeType?: string; directory?: string }): Promise<{ fileName: string; path: string; uri: string }>;
}

interface LocalBackupSaved {
  fileName: string;
  path: string;
  uri: string | null;
}

const native = registerPlugin<LocalBackupNative>('LocalBackup');

function utf8ToBase64(value: string): string {
  const bytes = new TextEncoder().encode(value);
  let binary = '';
  const chunk = 0x8000;
  for (let index = 0; index < bytes.length; index += chunk) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunk));
  }
  return btoa(binary);
}

/** Android 写入系统“下载/AI-Memo”；浏览器环境回退到普通下载。 */
export async function saveLocalBackupFile(fileName: string, content: string, directory = 'AI-Memo'): Promise<LocalBackupSaved> {
  if (Capacitor.isNativePlatform()) {
    return native.saveFile({ fileName, dataBase64: utf8ToBase64(content), mimeType: 'application/json', directory });
  }
  const url = URL.createObjectURL(new Blob([content], { type: 'application/json' }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  return { fileName, path: `浏览器默认下载目录/${directory}/${fileName}`, uri: null };
}

export function localBackupDirectoryHint(directory: string): string {
  return Capacitor.isNativePlatform()
    ? `/storage/emulated/0/Download/${directory}/（Android 10+；旧系统为应用文档目录）`
    : `浏览器默认下载目录/${directory}/`;
}
