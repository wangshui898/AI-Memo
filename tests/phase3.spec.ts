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
    expect(parseAssistantPlan('{"action":"delete","target":{"id":"3F9A2C1E","query":"饭局"}}').target?.id).toBe('3F9A2C1E');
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

  it('specifies standard time output and everyday inference habits in the fixed protocol', () => {
    const prompt = buildAssistantSystemPrompt({ now: new Date(2026, 11, 26, 18, 9, 0, 0).getTime() });
    expect(prompt).toContain('date_expr 只能输出 today、tomorrow、yesterday、YYYY-MM-DD 或 null');
    expect(prompt).toContain('time_expr 只能输出 24 小时制 HH:mm');
    expect(prompt).toContain('绝不能输出“今天、今晚、明天、明早、明晚、后天”等中文日期');
    expect(prompt).toContain('中文数字表达时刻');
    expect(prompt).toContain('date_expr 默认填 today');
    expect(prompt).toContain('08:30 说“10点去开会”是今天 10:00');
    expect(prompt).toContain('15:00 说“5点接孩子”是今天 17:00');
    expect(prompt).toContain('{"action":"create","title":"烤蛋挞","date_expr":"today","time_expr":"20:00","schedule_requested":true}');
    expect(prompt).toContain('{"action":"create","title":"烤蛋挞","date_expr":"tomorrow","time_expr":"07:00","schedule_requested":true}');
    expect(prompt).toContain('绝不能擅自改成 tomorrow');
  });

  it('covers Chinese colloquial dates, clock arithmetic, titles and pragmatic corrections', () => {
    const prompt = buildAssistantSystemPrompt({ now: new Date(2026, 11, 26, 16, 40, 0, 0).getTime() });
    expect(prompt).toContain('中文日常口语归一化');
    expect(prompt).toContain('“今儿/今儿个/今早/今天早上/今晚/今天晚上”都归为 today');
    expect(prompt).toContain('“明儿/明儿个/明早/明天早上/明晚”都归为 tomorrow');
    expect(prompt).toContain('“两点”和“二点”都表示 2 点');
    expect(prompt).toContain('“X点半”是 X:30');
    expect(prompt).toContain('“一个半小时”按 90 分钟计算');
    expect(prompt).toContain('如果跨过午夜，日期同步变成 tomorrow 或 YYYY-MM-DD');
    expect(prompt).toContain('“一会儿、待会、晚点、回头、过阵子”不是精确时刻');
    expect(prompt).toContain('“马上/立刻/现在就提醒我”表示立即执行，remind_in_minutes=1');
    expect(prompt).toContain('明确说“明早/明晚”，仍应把 date_expr 填 tomorrow');
    expect(prompt).toContain('自动去掉“嗯、啊、那个、就是、帮我、麻烦、记一下');
    expect(prompt).toContain('“记得买牛奶、记一下带伞、备忘：xxx”这类只是内容记忆');
    expect(prompt).toContain('“不是明天，是后天”“改成五点”');
    expect(prompt).toContain('“去不了了、参加不了、不开了、饭局吹了/黄了、算了不去了');
    expect(prompt).toContain('“别提醒我、把提醒关了、不用叫我”只是关闭提醒');
    expect(prompt).toContain('当前 23:45，用户“半小时后关火”');
    expect(prompt).toContain('date_expr="tomorrow"、time_expr="00:15"');
    expect(prompt).toContain('用户“晚点提醒我交水费”');
    expect(prompt).toContain('date_expr=null、time_expr=null、schedule_requested=true');
    expect(prompt).toContain('每次输出都必须包含布尔字段 revert_previous');
    expect(prompt).toContain('不能只匹配某个固定短语');
    expect(prompt).toContain('撤回本次修改、撤销刚才的修改、恢复修改前');
    expect(prompt).toContain('remind_before_minutes');
    expect(prompt).not.toContain('remarks');
    expect(prompt).toContain('APP 已取消“备注”功能');
    expect(prompt).toContain('remind_after_minutes');
    expect(prompt).toContain('remind_in_minutes');
    expect(prompt).toContain('我一会去打球，50分钟之后提醒我');
    expect(prompt).toContain('不是要求用户说固定口令，也不是让 APP 按关键词匹配');
    expect(prompt).toContain('相对事项开始之前');
    expect(prompt).toContain('相对明确事项结束之后');
    expect(prompt).toContain('纯从当前时刻倒计时');
    expect(prompt).toContain('“不是明天，是后天”是对时间的新修正，revert_previous=false');
  });

  it('pins intent-level create and update guidance with the order-dinner regression example', () => {
    const prompt = buildAssistantSystemPrompt({ now: new Date(2026, 11, 31, 9, 0, 0, 0).getTime() });
    expect(prompt).toContain('已完成（标有[已完成]）或已过期的旧事项不是普通的修改对象');
    expect(prompt).toContain('通常想新做一件，返回 action=create 新建');
    expect(prompt).toContain('今天用户说“十点40订饭”');
    expect(prompt).toContain('而不是修改那条旧记录');
    expect(prompt).toContain('不依赖固定关键词');
    expect(prompt).toContain('输出前自检');
    expect(prompt).toContain('只提取第一件最明确的参数');
    expect(prompt).toContain('target 的日期/时刻/时段只用来描述');
    expect(prompt).toContain('要改到的新时间绝不能填进 target');
    expect(prompt).toContain('要改成的 date_expr/time_expr 只放顶层字段，绝不能把新时间填进 target');
    expect(prompt).toContain('period=afternoon');
    expect(prompt).toContain('优先把对应短编号填进 target.id');
    expect(prompt).toContain('标有[已删除]的行是最近删除、还能恢复的记录');
    expect(prompt).toContain('target.id 指向该行短编号、status="active"');
    const contextItems = buildAssistantSystemPrompt({
      now: new Date(2026, 11, 31, 9, 0, 0, 0).getTime(),
      knownItems: [
        { type: 'memo', id: '3f9a2c1e-7b1d-4c2a-9e8f-1a2b3c4d5e6f', title: '订饭', scheduledAt: new Date(2026, 11, 30, 10, 30, 0, 0).getTime(), status: 'active' },
        { type: 'memo', id: 'aaaa1111-2222-4c2a-9e8f-1a2b3c4d5e6f', title: '去吃饭', scheduledAt: new Date(2026, 11, 26, 18, 20, 0, 0).getTime(), status: 'active', deleted: true },
      ],
    });
    expect(contextItems).toContain('供 create/update/delete/query 做语义判断');
    expect(contextItems).toContain('判断是否该新建时对照这里避免重复');
    expect(contextItems).toContain('标有[已删除]的是最近删除、可恢复的记录');
    expect(contextItems).toContain('3f9a2c1e 备忘录:订饭');
    expect(contextItems).toContain('[已删除]去吃饭');
  });

  it('builds a trimmed extract-only prompt for voice capture', () => {
    const prompt = buildAssistantSystemPrompt({ mode: 'extract', now: new Date(2026, 11, 31, 9, 0, 0, 0).getTime() });
    expect(prompt).toContain('APP 操作协议');
    expect(prompt).toContain('date_expr 只能输出 today、tomorrow、yesterday、YYYY-MM-DD 或 null');
    expect(prompt).toContain('remind_in_minutes');
    expect(prompt).toContain('“差一刻X点”是 X 点前 15 分钟');
    expect(prompt).toContain('action 固定为 create');
    expect(prompt).not.toContain('action=delete');
    expect(prompt).not.toContain('action=update');
    expect(prompt).not.toContain('revert_previous');
    expect(prompt).not.toContain('candidate_index');
    expect(prompt).not.toContain('现有事项');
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
