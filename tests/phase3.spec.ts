import { describe, expect, it } from 'vitest';
import {
  DEFAULT_ASSISTANT_PROMPT,
  TimeParser,
  buildAssistantSystemPrompt,
  normalizeBaseUrl,
  parseAssistantPlan,
  repairJson,
} from '@/ai';

describe('phase 3 assistant language protocol', () => {
  it('parses one constrained operation plan and rejects invented timestamps', () => {
    const plan = parseAssistantPlan('```json\n{"action":"create","title":"买牛奶","date_expr":"tomorrow","time_expr":"15:00","schedule_requested":true}\n```');
    expect(plan.action).toBe('create');
    expect(plan.title).toBe('买牛奶');
    expect(plan.dateExpr).toBe('tomorrow');
    expect(plan.timeExpr).toBe('15:00');
    expect(plan.scheduleRequested).toBe(true);
    expect(parseAssistantPlan('{"action":"delete","target":{"query":"饭局","kind":"auto"}}').target?.query).toBe('饭局');
    expect(parseAssistantPlan('{"action":"delete","candidate_index":"2"}').candidateIndex).toBe(2);
    const multi = parseAssistantPlan('{"action":"delete","candidate_indexes":[1,"2",2]}');
    expect(multi.candidateIndexes).toEqual([1, 2]);
    const semantic = parseAssistantPlan('{"action":"delete","target":{"query":"饭局","terms":["去吃饭","聚餐"],"period":"下午","kind":"auto"}}');
    expect(semantic.target).toMatchObject({ query: '饭局', terms: ['去吃饭', '聚餐', '饭局'], period: 'afternoon' });
    expect(() => parseAssistantPlan('{"action":"not-a-real-action"}')).toThrow('未定义');
    expect(() => parseAssistantPlan('{"action":"create","title":"买牛奶","timestamp":1798297200000}')).toThrow('不得直接返回最终时间戳');
  });

  it('assembles one editable prompt with fixed protocol and runtime context', () => {
    const prompt = buildAssistantSystemPrompt({
      editablePrompt: '回答简短，先给结论。',
      categories: ['工作', '生活'],
      now: new Date(2026, 11, 25, 10, 0, 0, 0).getTime(),
      pending: { id: 'op-1', action: 'create', payload: { title: '吃药' } },
    });
    expect(prompt).toContain('APP 操作协议');
    expect(prompt).toContain('回答简短，先给结论。');
    expect(prompt).toContain('可用分类：工作、生活');
    expect(prompt).toContain('待补充操作');
    expect(prompt).toContain('不能编造');
    expect(prompt).toContain('candidate_indexes');
    expect(buildAssistantSystemPrompt()).toContain(DEFAULT_ASSISTANT_PROMPT);
  });

  it('parses and validates structured time expressions', () => {
    const parser = new TimeParser();
    const now = new Date(2026, 11, 25, 10, 0, 0, 0).getTime();
    const exact = parser.parse({ dateExpr: 'today', timeExpr: '15:00' }, now);
    expect(exact.timestamp).toBe(new Date(2026, 11, 25, 15, 0, 0, 0).getTime());
    expect(parser.parse({ dateExpr: 'today', timeExpr: '下午3点' }, now).timestamp).toBe(exact.timestamp);
    expect(parser.parse({ dateExpr: 'today', timeExpr: '3点' }, now).clarification).toBe('ambiguous_time');
    expect(parser.parse({ dateExpr: 'yesterday', timeExpr: '15:00' }, now).clarification).toBe('past_time');
    expect(parser.parse({ dateExpr: 'today' }, now).clarification).toBe('ambiguous_time');
  });

  it('repairs JSON and normalizes base URLs', () => {
    expect(repairJson('```json\n{"a": 1}\n```')).toEqual({ a: 1 });
    expect(() => repairJson('no json here')).toThrow('未找到 JSON');
    expect(normalizeBaseUrl('api.example.com')).toBe('https://api.example.com');
    expect(() => normalizeBaseUrl('http://api.example.com')).toThrow('HTTPS');
    expect(normalizeBaseUrl('http://localhost:8080', true)).toBe('http://localhost:8080');
  });
});
