import { describe, expect, it } from 'vitest';
import { formatReleaseNotes } from '../scripts/releaseNotes.mjs';

describe('release notes formatting', () => {
  it('collects numbered update items, falls back per commit subject, and renumbers continuously', () => {
    const messages = [
      '改进提醒交互',
      '更新内容:',
      '1. 已提醒闹钟次数按钮置灰',
      '2. 便签复制改为文字按钮',
    ].join('\n') + '\x1e' + [
      '完善备份页面',
      '1、精简说明文字',
      '2、优化更新说明格式',
    ].join('\n') + '\x1e紧急修复若干问题\x1e';
    expect(formatReleaseNotes(messages)).toBe([
      '1. 已提醒闹钟次数按钮置灰',
      '2. 便签复制改为文字按钮',
      '3. 精简说明文字',
      '4. 优化更新说明格式',
      '5. 紧急修复若干问题',
      '',
    ].join('\n'));
  });

  it('falls back to numbered commit subjects or the supplied fallback when no body list exists', () => {
    const messages = '[重大更新] 全新首页\x1e普通提交\x1e';
    expect(formatReleaseNotes(messages)).toBe('1. 全新首页\n2. 普通提交\n');
    expect(formatReleaseNotes('', '更新至 AI-Memo 1.0.9')).toBe('1. 更新至 AI-Memo 1.0.9\n');
  });
});
