import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/** 将提交消息整理成更新卡可读的 1. 2. 3. 列表；优先使用提交正文中的编号条目。 */
export function formatReleaseNotes(rawMessages, fallback = '') {
  const blocks = String(rawMessages ?? '')
    .replace(/\r\n?/g, '\n')
    .split('\x1e')
    .map((block) => block.trim())
    .filter(Boolean);
  const items = [];
  for (const block of blocks) {
    const lines = block.split('\n').map((line) => line.trim()).filter(Boolean);
    if (!lines.length) continue;
    const subject = lines[0].replace(/^\[(?:重大更新|Major)\]\s*/i, '').trim();
    const numbered = [];
    for (const line of lines.slice(1)) {
      const match = line.match(/^(?:\d+[.、)]|[-*])\s*(.+)$/);
      if (match?.[1]?.trim()) numbered.push(match[1].trim());
    }
    if (numbered.length) items.push(...numbered);
    else if (subject) items.push(subject);
  }
  if (!items.length && String(fallback).trim()) items.push(String(fallback).trim());
  if (!items.length) return '';
  return `${items.map((item, index) => `${index + 1}. ${item}`).join('\n')}\n`;
}

function main() {
  const [inputPath, outputPath, fallback = ''] = process.argv.slice(2);
  if (!inputPath || !outputPath) throw new Error('用法：node scripts/releaseNotes.mjs <提交消息文件> <输出文件> [兜底说明]');
  const notes = formatReleaseNotes(readFileSync(inputPath, 'utf8'), fallback);
  writeFileSync(outputPath, notes, 'utf8');
  console.log(notes.trim() || '无更新说明');
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main();
