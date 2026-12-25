import type { SqliteDriver } from '@/database';
import { createId } from '@/utils/id';

export interface UsageCount { name: string; count: number }
export interface StatisticsReport {
  start: number;
  end: number;
  memosCreated: number;
  memosPending: Array<{ id: string; title: string }>;
  memosCompleted: Array<{ id: string; title: string }>;
  notesCreated: Array<{ id: string; title: string }>;
  remindersScheduled: number;
  remindersTriggered: number;
  conversationsCreated: number;
  messagesSent: number;
  modelRequests: UsageCount[];
  agentRoutes: UsageCount[];
}

export class DefaultStatisticsService {
  constructor(private readonly driver: SqliteDriver) {}

  async recordAgentRoute(agentId: string, agentName: string, now = Date.now(), amount = 1): Promise<void> {
    await this.driver.execute(
      `INSERT INTO usage_events (id, event_type, agent_id, agent_name, amount, created_at) VALUES (?, 'agent_route', ?, ?, ?, ?)`,
      [createId(), agentId, agentName, amount, now],
    );
  }

  async recordModelRequests(modelId: string, modelName: string, amount: number, now = Date.now()): Promise<void> {
    if (amount <= 0) return;
    await this.driver.execute(
      `INSERT INTO usage_events (id, event_type, model_id, model_name, amount, created_at) VALUES (?, 'model_request', ?, ?, ?, ?)`,
      [createId(), modelId, modelName, amount, now],
    );
  }

  async report(start: number, end: number): Promise<StatisticsReport> {
    const [memosCreated, pending, completed, notes, remindersScheduled, remindersTriggered, conversations, messages, modelRequests, agentRoutes] = await Promise.all([
      this.count('SELECT COUNT(*) AS count FROM memo WHERE created_at >= ? AND created_at < ?', [start, end]),
      this.driver.query<{ id: string; title: string }>("SELECT id, title FROM memo WHERE status = 'active' AND created_at >= ? AND created_at < ? ORDER BY created_at DESC", [start, end]),
      this.driver.query<{ id: string; title: string }>('SELECT id, title FROM memo WHERE completed_at >= ? AND completed_at < ? ORDER BY completed_at DESC', [start, end]),
      this.driver.query<{ id: string; title: string }>('SELECT id, title FROM quick_notes WHERE created_at >= ? AND created_at < ? ORDER BY created_at DESC', [start, end]),
      this.count('SELECT COUNT(*) AS count FROM reminder WHERE created_at >= ? AND created_at < ?', [start, end]),
      this.count("SELECT COUNT(*) AS count FROM reminder WHERE status = 'triggered' AND updated_at >= ? AND updated_at < ?", [start, end]),
      this.count('SELECT COUNT(*) AS count FROM ai_conversations WHERE created_at >= ? AND created_at < ?', [start, end]),
      this.count('SELECT COUNT(*) AS count FROM ai_messages WHERE created_at >= ? AND created_at < ?', [start, end]),
      this.usage('model_request', start, end),
      this.usage('agent_route', start, end),
    ]);
    return {
      start, end, memosCreated, memosPending: pending, memosCompleted: completed, notesCreated: notes,
      remindersScheduled, remindersTriggered, conversationsCreated: conversations, messagesSent: messages,
      modelRequests, agentRoutes,
    };
  }

  private async count(sql: string, params: Array<number>): Promise<number> {
    const rows = await this.driver.query<{ count: number }>(sql, params);
    return Number(rows[0]?.count ?? 0);
  }

  private async usage(type: 'model_request' | 'agent_route', start: number, end: number): Promise<UsageCount[]> {
    const column = type === 'model_request' ? 'model_name' : 'agent_name';
    const rows = await this.driver.query<{ name: string; count: number }>(
      `SELECT ${column} AS name, SUM(amount) AS count FROM usage_events WHERE event_type = ? AND created_at >= ? AND created_at < ? GROUP BY ${column} ORDER BY count DESC`,
      [type, start, end],
    );
    return rows.map((row) => ({ name: row.name || '未知', count: Number(row.count) }));
  }
}