import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DatabaseManager } from '@/database';
import { createServices, type ServiceRegistry } from '@/services';
import { setServiceRegistry } from '@/services/runtime';
import { clampBubblePosition } from '@/utils/voiceBubble';
import { createTestDatabase, type SqlJsDriver } from './helpers/sqlJsTestDb';

class MemoryStorage implements Storage {
  private values = new Map<string, string>();
  get length() { return this.values.size; }
  clear() { this.values.clear(); }
  getItem(key: string) { return this.values.get(key) ?? null; }
  key(index: number) { return [...this.values.keys()][index] ?? null; }
  removeItem(key: string) { this.values.delete(key); }
  setItem(key: string, value: string) { this.values.set(key, value); }
}

const NOW = new Date(2026, 11, 25, 10, 0, 0, 0).getTime();

describe('voice bubble geometry', () => {
  it('uses the rendered bubble size so it can reach every screen edge', () => {
    const viewport = { width: 360, height: 640 };
    const bubble = { width: 76, height: 80 };
    expect(clampBubblePosition({ x: -100, y: 999 }, viewport, bubble)).toEqual({ x: 46, y: 592 });
    expect(clampBubblePosition({ x: 1000, y: -20 }, viewport, bubble)).toEqual({ x: 314, y: 48 });
    expect(clampBubblePosition({ x: 314, y: 592 }, viewport, bubble, 0)).toEqual({ x: 314, y: 592 });
  });

  it('respects safe-area insets and recenters when the viewport is too small', () => {
    expect(clampBubblePosition({ x: 0, y: 0 }, { width: 360, height: 640, insetTop: 30, insetBottom: 24 }, { width: 76, height: 80 })).toEqual({ x: 46, y: 78 });
    expect(clampBubblePosition({ x: 400, y: 400 }, { width: 60, height: 70 }, { width: 76, height: 80 })).toEqual({ x: 30, y: 35 });
  });
});

describe('memo voice extraction', () => {
  let manager: DatabaseManager;
  let driver: SqlJsDriver;
  let services: ServiceRegistry;
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    const setup = await createTestDatabase();
    manager = setup.manager;
    driver = setup.driver;
    services = createServices(driver);
    setServiceRegistry(services);
    vi.stubGlobal('localStorage', new MemoryStorage());
    vi.spyOn(Date, 'now').mockReturnValue(NOW);
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    await services.models.create({ name: '测试模型', baseUrl: 'https://model.example.test/v1', modelName: 'memo-test', apiKey: 'sk-test' });
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    await manager.close();
  });

  it('sends only the recognized text through the single memo-agent protocol and fills an editable draft', async () => {
    const category = await services.category.create({ name: '工作' });
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({
      choices: [{
        message: {
          role: 'assistant',
          content: JSON.stringify({
            action: 'create',
            title: '项目评审',
            content: '带上原型图',
            remarks: '会议室 A',
            category_name: '工作',
            date_expr: 'tomorrow',
            time_expr: '09:00',
            repeat_rule: null,
            priority: 'important',
            schedule_requested: true,
          }),
          finish_reason: 'stop',
        },
      }],
    }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
    const transcript = '明天上午九点项目评审，带上原型图，工作分类';
    const draft = await services.memoVoice.extract(transcript);
    const body = JSON.parse(String((fetchMock.mock.calls[0]?.[1] as RequestInit).body)) as {
      stream: boolean;
      messages: Array<{ role: string; content: string }>;
    };

    expect(body.stream).toBe(false);
    expect(body.messages).toHaveLength(2);
    expect(body.messages[0]?.content).toContain('APP 操作协议');
    expect(body.messages[0]?.content).not.toContain('remarks');
    expect(body.messages[0]?.content).toContain('可用分类：工作');
    expect(body.messages[1]?.content).toBe(transcript);
    expect(body).not.toHaveProperty('audio');
    expect(fetchMock.mock.calls[0]?.[0]).toBe('https://model.example.test/v1/chat/completions');
    expect(draft).toMatchObject({
      transcript,
      title: '项目评审',
      content: '带上原型图',
      remindBeforeMinutes: 0,
      remindAfterMinutes: 0,
      categoryId: category.id,
      priority: 'important',
      reminderEnabled: true,
      repeatRule: null,
      agentId: 'builtin-general',
      agentName: '备忘录智能体',
      warning: null,
    });
    expect(draft.scheduledAt).toBe(new Date(2026, 11, 26, 9, 0, 0, 0).getTime());
  });

  it('fills advance reminder offsets in a natural-language draft even when the model leaks the phrase into free text', async () => {
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({
      choices: [{
        message: {
          role: 'assistant',
          content: JSON.stringify({
            action: 'create', title: '项目评审', content: null, remarks: '提前20分钟提醒我',
            date_expr: 'tomorrow', time_expr: '09:00', schedule_requested: true, remind_before_minutes: null,
          }),
          finish_reason: 'stop',
        },
      }],
    }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
    const draft = await services.memoVoice.extract('明天上午九点项目评审，提前20分钟提醒我');
    expect(draft).toMatchObject({
      title: '项目评审', content: '', scheduledAt: new Date(2026, 11, 26, 9, 0, 0, 0).getTime(),
      remindBeforeMinutes: 20, remindAfterMinutes: 0, reminderEnabled: true,
    });
    expect(draft).not.toHaveProperty('remarks');
  });

  it('keeps the recognized transcript in the form when the model reply cannot be used', async () => {
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({
      choices: [{ message: { role: 'assistant', content: '已帮你记好了' }, finish_reason: 'stop' }],
    }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
    const draft = await services.memoVoice.extract('记得买牛奶');
    expect(draft).toMatchObject({ transcript: '记得买牛奶', title: '记得买牛奶', content: '记得买牛奶', scheduledAt: null, reminderEnabled: false });
    expect(draft.warning).toContain('智能体整理失败');
  });
});
