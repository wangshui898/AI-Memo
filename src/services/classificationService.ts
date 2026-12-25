import type { SqliteDriver } from '@/database';
import type { CategorySuggestion, Memo } from '@/types/models';
import { createId } from '@/utils/id';
import { DefaultCategoryService } from './categoryService';
import { DefaultSettingsService } from './settingsService';

export interface ClassificationInput {
  memo: Memo;
  modelScore?: number | null;
  now?: number;
}

interface SuggestionRow {
  id: string;
  memo_id: string;
  suggested_category_id: string | null;
  confidence: number;
  status: CategorySuggestion['status'];
  created_at: number;
  expires_at: number;
  handled_at: number | null;
}

function mapRow(row: SuggestionRow): CategorySuggestion {
  return {
    id: row.id,
    memoId: row.memo_id,
    suggestedCategoryId: row.suggested_category_id,
    confidence: Number(row.confidence),
    status: row.status,
    createdAt: Number(row.created_at),
    expiresAt: Number(row.expires_at),
    handledAt: row.handled_at ? Number(row.handled_at) : null,
  };
}

export class DefaultClassificationService {
  private readonly categories: DefaultCategoryService;
  private readonly settings: DefaultSettingsService;

  constructor(private readonly driver: SqliteDriver) {
    this.categories = new DefaultCategoryService(driver);
    this.settings = new DefaultSettingsService(driver);
  }

  async evaluate(input: ClassificationInput): Promise<CategorySuggestion | null> {
    const enabled = await this.categories.listEnabled();
    if (!enabled.length) {
      return null;
    }
    const text = `${input.memo.title} ${input.memo.content} ${input.memo.remarks}`.toLowerCase();
    const [keywordWeight, modelWeight, ruleWeight, highThreshold] = await Promise.all([
      this.settings.getNumber('classification.keyword_weight', 0.4),
      this.settings.getNumber('classification.model_weight', 0.4),
      this.settings.getNumber('classification.rule_weight', 0.2),
      this.settings.getNumber('classification.high_threshold', 0.8),
    ]);
    let best: { categoryId: string; score: number } | null = null;
    for (const category of enabled) {
      const keywordScore = this.keywordScore(text, category.keywords);
      const modelScore = this.clamp(input.modelScore ?? 0);
      const ruleScore = this.ruleScore(text, category.description);
      const score = keywordWeight * keywordScore + modelWeight * modelScore + ruleWeight * ruleScore;
      if (!best || score > best.score) {
        best = { categoryId: category.id, score };
      }
    }
    if (!best || best.score < highThreshold) {
      return null;
    }
    const countdown = await this.settings.getNumber('classification.countdown_seconds', 5);
    const now = input.now ?? Date.now();
    const id = createId();
    await this.driver.execute(
      `INSERT INTO category_suggestions (id, memo_id, suggested_category_id, confidence, status, created_at, expires_at)
       VALUES (?, ?, ?, ?, 'pending', ?, ?)`,
      [id, input.memo.id, best.categoryId, best.score, now, now + Math.min(10, Math.max(3, countdown)) * 1000],
    );
    return (await this.findById(id)) as CategorySuggestion;
  }

  async listPending(now = Date.now()): Promise<CategorySuggestion[]> {
    await this.processExpired(now);
    const rows = await this.driver.query<SuggestionRow>(
      "SELECT * FROM category_suggestions WHERE status = 'pending' AND expires_at > ? ORDER BY created_at ASC",
      [now],
    );
    return rows.map(mapRow);
  }

  async findById(id: string): Promise<CategorySuggestion | null> {
    const rows = await this.driver.query<SuggestionRow>('SELECT * FROM category_suggestions WHERE id = ? LIMIT 1', [id]);
    return rows[0] ? mapRow(rows[0]) : null;
  }

  async accept(id: string, now = Date.now()): Promise<CategorySuggestion | null> {
    const suggestion = await this.findById(id);
    if (!suggestion || suggestion.status !== 'pending') {
      return null;
    }
    if (suggestion.suggestedCategoryId) {
      await this.driver.execute('UPDATE memo SET category_id = ?, updated_at = ? WHERE id = ?', [suggestion.suggestedCategoryId, now, suggestion.memoId]);
    }
    await this.driver.execute("UPDATE category_suggestions SET status = 'accepted', handled_at = ? WHERE id = ?", [now, id]);
    return this.findById(id);
  }

  async reject(id: string, now = Date.now()): Promise<CategorySuggestion | null> {
    const suggestion = await this.findById(id);
    if (!suggestion || suggestion.status !== 'pending') {
      return null;
    }
    await this.driver.execute("UPDATE category_suggestions SET status = 'rejected', handled_at = ? WHERE id = ?", [now, id]);
    return this.findById(id);
  }

  async adjust(id: string, categoryId: string | null, now = Date.now()): Promise<CategorySuggestion | null> {
    const suggestion = await this.findById(id);
    if (!suggestion || suggestion.status !== 'pending') {
      return null;
    }
    if (categoryId) {
      const enabled = await this.driver.query<{ enabled: number }>('SELECT enabled FROM category WHERE id = ? LIMIT 1', [categoryId]);
      if (!enabled[0] || Number(enabled[0].enabled) !== 1) {
        throw new Error('所选分类不可用。');
      }
    }
    await this.driver.execute('UPDATE memo SET category_id = ?, updated_at = ? WHERE id = ?', [categoryId, now, suggestion.memoId]);
    await this.driver.execute("UPDATE category_suggestions SET status = 'accepted', suggested_category_id = ?, handled_at = ? WHERE id = ?", [categoryId, now, id]);
    return this.findById(id);
  }

  async processExpired(now = Date.now()): Promise<void> {
    const rows = await this.driver.query<SuggestionRow>("SELECT * FROM category_suggestions WHERE status = 'pending' AND expires_at <= ?", [now]);
    for (const row of rows) {
      const suggestion = mapRow(row);
      if (suggestion.suggestedCategoryId) {
        await this.driver.execute('UPDATE memo SET category_id = ?, updated_at = ? WHERE id = ?', [suggestion.suggestedCategoryId, now, suggestion.memoId]);
      }
      await this.driver.execute("UPDATE category_suggestions SET status = 'accepted', handled_at = ? WHERE id = ?", [now, suggestion.id]);
    }
  }

  private keywordScore(text: string, keywords: string): number {
    const tokens = this.tokens(keywords);
    if (!tokens.length) {
      return 0;
    }
    const hit = tokens.filter((token) => text.includes(token)).length;
    return hit / tokens.length;
  }

  private ruleScore(text: string, description: string): number {
    const tokens = this.tokens(description);
    if (!tokens.length) {
      return 0;
    }
    const hit = tokens.filter((token) => text.includes(token)).length;
    return hit / tokens.length;
  }

  private tokens(value: string): string[] {
    return [...new Set(value.toLowerCase().split(/[\s,，、;；/|]+/).map((item) => item.trim()).filter(Boolean))];
  }

  private clamp(value: number): number {
    return Math.min(1, Math.max(0, Number.isFinite(value) ? value : 0));
  }
}