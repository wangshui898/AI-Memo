import type { SqliteDriver } from '@/database';
import type { Category } from '@/types/models';
import { createId } from '@/utils/id';
import type {
  CategoryDeleteOptions,
  CategoryService,
  CreateCategoryInput,
  UpdateCategoryInput,
} from './contracts';

interface CategoryRow {
  id: string;
  name: string;
  icon: string;
  color: string;
  description: string;
  keywords: string;
  sort_order: number;
  enabled: number;
  created_at: number;
}

function mapRow(row: CategoryRow): Category {
  return {
    id: row.id,
    name: row.name,
    icon: row.icon,
    color: row.color,
    description: row.description,
    keywords: row.keywords,
    sortOrder: Number(row.sort_order),
    enabled: Number(row.enabled),
    createdAt: Number(row.created_at),
  };
}

export class DefaultCategoryService implements CategoryService {
  constructor(private readonly driver: SqliteDriver) {}

  async listAll(): Promise<Category[]> {
    const rows = await this.driver.query<CategoryRow>(
      'SELECT * FROM category ORDER BY sort_order ASC, created_at ASC, id ASC',
    );
    return rows.map(mapRow);
  }

  async listEnabled(): Promise<Category[]> {
    const rows = await this.driver.query<CategoryRow>(
      'SELECT * FROM category WHERE enabled = 1 ORDER BY sort_order ASC, created_at ASC, id ASC',
    );
    return rows.map(mapRow);
  }

  async create(input: CreateCategoryInput): Promise<Category> {
    const name = input.name.trim();
    if (!name) {
      throw new Error('分类名称不能为空。');
    }
    await this.assertNameAvailable(name);
    const maxRows = await this.driver.query<{ max_order: number | null }>('SELECT MAX(sort_order) AS max_order FROM category');
    const now = Date.now();
    const category: Category = {
      id: createId(),
      name,
      icon: input.icon?.trim() || '📁',
      color: input.color?.trim() || '#0f766e',
      description: input.description?.trim() || '',
      keywords: input.keywords?.trim() || '',
      sortOrder: Number(maxRows[0]?.max_order ?? -1) + 1,
      enabled: input.enabled === false ? 0 : 1,
      createdAt: now,
    };
    await this.driver.execute(
      `INSERT INTO category (id, name, icon, color, description, keywords, sort_order, enabled, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        category.id,
        category.name,
        category.icon,
        category.color,
        category.description,
        category.keywords,
        category.sortOrder,
        category.enabled,
        category.createdAt,
      ],
    );
    return category;
  }

  async update(id: string, patch: UpdateCategoryInput): Promise<Category | null> {
    const current = await this.findById(id);
    if (!current) {
      return null;
    }
    let name = current.name;
    if (patch.name !== undefined) {
      name = patch.name.trim();
      if (!name) {
        throw new Error('分类名称不能为空。');
      }
      await this.assertNameAvailable(name, id);
    }
    const updated: Category = {
      ...current,
      name,
      icon: patch.icon !== undefined ? patch.icon.trim() || '📁' : current.icon,
      color: patch.color !== undefined ? patch.color.trim() || '#0f766e' : current.color,
      description: patch.description !== undefined ? patch.description.trim() : current.description,
      keywords: patch.keywords !== undefined ? patch.keywords.trim() : current.keywords,
      enabled: patch.enabled !== undefined ? (patch.enabled ? 1 : 0) : current.enabled,
    };
    await this.driver.execute(
      `UPDATE category SET name = ?, icon = ?, color = ?, description = ?, keywords = ?, enabled = ? WHERE id = ?`,
      [updated.name, updated.icon, updated.color, updated.description, updated.keywords, updated.enabled, id],
    );
    return updated;
  }

  async remove(id: string, options: CategoryDeleteOptions): Promise<boolean> {
    const current = await this.findById(id);
    if (!current) {
      return false;
    }
    let transferTo: string | null = null;
    if (options.mode === 'transfer') {
      transferTo = options.transferToCategoryId?.trim() || null;
      if (!transferTo || transferTo === id) {
        throw new Error('请选择一个其他分类作为转移目标。');
      }
      const targets = await this.driver.query<{ enabled: number }>('SELECT enabled FROM category WHERE id = ? LIMIT 1', [transferTo]);
      if (!targets[0]) {
        throw new Error('转移目标分类不存在。');
      }
      if (Number(targets[0].enabled) !== 1) {
        throw new Error('转移目标分类已停用。');
      }
    }
    const now = Date.now();
    await this.driver.transaction(async (executor) => {
      if (transferTo) {
        await executor.execute('UPDATE memo SET category_id = ?, updated_at = ? WHERE category_id = ?', [transferTo, now, id]);
        await executor.execute('UPDATE quick_notes SET category_id = ?, updated_at = ? WHERE category_id = ?', [transferTo, now, id]);
      } else {
        await executor.execute('UPDATE memo SET category_id = NULL, updated_at = ? WHERE category_id = ?', [now, id]);
        await executor.execute('UPDATE quick_notes SET category_id = NULL, updated_at = ? WHERE category_id = ?', [now, id]);
      }
      await executor.execute('DELETE FROM category WHERE id = ?', [id]);
    });
    return true;
  }

  async move(id: string, direction: 'up' | 'down'): Promise<Category[]> {
    await this.driver.transaction(async (executor) => {
      const rows = await executor.query<CategoryRow>('SELECT * FROM category ORDER BY sort_order ASC, created_at ASC, id ASC');
      const categories = rows.map(mapRow);
      const index = categories.findIndex((item) => item.id === id);
      if (index < 0) {
        return;
      }
      const targetIndex = direction === 'up' ? index - 1 : index + 1;
      if (targetIndex < 0 || targetIndex >= categories.length) {
        return;
      }
      const reordered = [...categories];
      const moved = reordered[index] as Category;
      const swapped = reordered[targetIndex] as Category;
      reordered[index] = swapped;
      reordered[targetIndex] = moved;
      for (let order = 0; order < reordered.length; order += 1) {
        await executor.execute('UPDATE category SET sort_order = ? WHERE id = ?', [order, (reordered[order] as Category).id]);
      }
    });
    return this.listAll();
  }

  async countMemos(id: string): Promise<number> {
    const rows = await this.driver.query<{ count: number }>('SELECT COUNT(*) AS count FROM memo WHERE category_id = ?', [id]);
    return Number(rows[0]?.count ?? 0);
  }

  private async findById(id: string): Promise<Category | null> {
    const rows = await this.driver.query<CategoryRow>('SELECT * FROM category WHERE id = ? LIMIT 1', [id]);
    return rows[0] ? mapRow(rows[0]) : null;
  }

  private async assertNameAvailable(name: string, excludeId?: string): Promise<void> {
    const rows = await this.driver.query<{ id: string }>(
      'SELECT id FROM category WHERE lower(name) = lower(?) AND (? IS NULL OR id <> ?) LIMIT 1',
      [name, excludeId ?? null, excludeId ?? null],
    );
    if (rows[0]) {
      throw new Error(`分类“${name}”已存在。`);
    }
  }
}
