export interface DatabaseMigration {
  version: number;
  statements: string[];
}

export const migrations: DatabaseMigration[] = [
  {
    version: 1,
    statements: [
      `CREATE TABLE IF NOT EXISTS category (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        icon TEXT NOT NULL DEFAULT '',
        color TEXT NOT NULL DEFAULT '#64748b',
        description TEXT NOT NULL DEFAULT '',
        keywords TEXT NOT NULL DEFAULT '',
        sort_order INTEGER NOT NULL DEFAULT 0,
        enabled INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0, 1)),
        created_at INTEGER NOT NULL
      )`,
      `CREATE TABLE IF NOT EXISTS memo (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL CHECK (length(title) > 0),
        content TEXT NOT NULL DEFAULT '',
        remarks TEXT NOT NULL DEFAULT '',
        category_id TEXT REFERENCES category(id) ON DELETE SET NULL,
        scheduled_at INTEGER,
        timezone TEXT,
        priority TEXT NOT NULL DEFAULT 'normal' CHECK (priority IN ('normal', 'important', 'urgent')),
        status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'completed')),
        source TEXT NOT NULL DEFAULT 'manual' CHECK (source IN ('manual', 'ai')),
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        completed_at INTEGER
      )`,
      `CREATE TABLE IF NOT EXISTS reminder (
        id TEXT PRIMARY KEY,
        memo_id TEXT NOT NULL UNIQUE REFERENCES memo(id) ON DELETE CASCADE,
        remind_at INTEGER NOT NULL,
        timezone TEXT NOT NULL,
        repeat_rule TEXT,
        notification_id INTEGER,
        status TEXT NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled', 'triggered', 'cancelled', 'completed', 'failed')),
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      )`,
      `CREATE TABLE IF NOT EXISTS category_suggestions (
        id TEXT PRIMARY KEY,
        memo_id TEXT NOT NULL REFERENCES memo(id) ON DELETE CASCADE,
        suggested_category_id TEXT NOT NULL REFERENCES category(id) ON DELETE SET NULL,
        confidence REAL NOT NULL CHECK (confidence >= 0 AND confidence <= 1),
        status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'rejected', 'expired')),
        created_at INTEGER NOT NULL,
        expires_at INTEGER NOT NULL,
        handled_at INTEGER
      )`,
      `CREATE TABLE IF NOT EXISTS ai_models (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        base_url TEXT NOT NULL,
        model_name TEXT NOT NULL,
        api_type TEXT NOT NULL DEFAULT 'openai',
        temperature REAL,
        max_tokens INTEGER,
        timeout INTEGER,
        extra_params TEXT,
        is_enabled INTEGER NOT NULL DEFAULT 1 CHECK (is_enabled IN (0, 1)),
        is_default INTEGER NOT NULL DEFAULT 0 CHECK (is_default IN (0, 1)),
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      )`,
      `CREATE TABLE IF NOT EXISTS ai_agents (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        icon TEXT NOT NULL DEFAULT '',
        model_id TEXT REFERENCES ai_models(id) ON DELETE SET NULL,
        tool_permissions TEXT NOT NULL DEFAULT '{"v":1,"allowed":[]}',
        temperature REAL,
        max_tokens INTEGER,
        timeout INTEGER,
        is_builtin INTEGER NOT NULL DEFAULT 0 CHECK (is_builtin IN (0, 1)),
        is_enabled INTEGER NOT NULL DEFAULT 1 CHECK (is_enabled IN (0, 1)),
        is_default INTEGER NOT NULL DEFAULT 0 CHECK (is_default IN (0, 1)),
        auto_route_enabled INTEGER NOT NULL DEFAULT 1 CHECK (auto_route_enabled IN (0, 1)),
        sort_order INTEGER NOT NULL DEFAULT 0,
        is_deleted INTEGER NOT NULL DEFAULT 0 CHECK (is_deleted IN (0, 1)),
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      )`,
      `CREATE TABLE IF NOT EXISTS ai_prompts (
        id TEXT PRIMARY KEY,
        agent_id TEXT NOT NULL UNIQUE REFERENCES ai_agents(id) ON DELETE CASCADE,
        default_prompt TEXT NOT NULL,
        custom_prompt TEXT,
        active_version_id TEXT,
        is_customized INTEGER NOT NULL DEFAULT 0 CHECK (is_customized IN (0, 1)),
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      )`,
      `CREATE TABLE IF NOT EXISTS ai_prompt_versions (
        id TEXT PRIMARY KEY,
        prompt_id TEXT NOT NULL REFERENCES ai_prompts(id) ON DELETE CASCADE,
        version INTEGER NOT NULL,
        content TEXT NOT NULL,
        source TEXT NOT NULL DEFAULT 'default' CHECK (source IN ('default', 'user_edit', 'import', 'restore')),
        is_archived INTEGER NOT NULL DEFAULT 0 CHECK (is_archived IN (0, 1)),
        remark TEXT,
        created_at INTEGER NOT NULL,
        UNIQUE (prompt_id, version)
      )`,
      `CREATE TABLE IF NOT EXISTS ai_conversations (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        agent_id TEXT NOT NULL REFERENCES ai_agents(id) ON DELETE RESTRICT,
        agent_name_snapshot TEXT NOT NULL,
        model_id TEXT REFERENCES ai_models(id) ON DELETE SET NULL,
        model_name_snapshot TEXT,
        prompt_version_id TEXT REFERENCES ai_prompt_versions(id) ON DELETE SET NULL,
        prompt_version_snapshot TEXT,
        created_at INTEGER NOT NULL
      )`,
      `CREATE TABLE IF NOT EXISTS ai_messages (
        id TEXT PRIMARY KEY,
        conversation_id TEXT NOT NULL REFERENCES ai_conversations(id) ON DELETE CASCADE,
        role TEXT NOT NULL CHECK (role IN ('system', 'user', 'assistant', 'tool')),
        content TEXT NOT NULL DEFAULT '',
        tool_calls TEXT,
        created_at INTEGER NOT NULL
      )`,
      `CREATE TABLE IF NOT EXISTS operation_logs (
        id TEXT PRIMARY KEY,
        batch_id TEXT NOT NULL,
        action_type TEXT NOT NULL,
        target_id TEXT,
        before_data TEXT,
        after_data TEXT,
        can_undo INTEGER NOT NULL DEFAULT 0 CHECK (can_undo IN (0, 1)),
        is_undone INTEGER NOT NULL DEFAULT 0 CHECK (is_undone IN (0, 1)),
        created_at INTEGER NOT NULL,
        undone_at INTEGER
      )`,
      `CREATE TABLE IF NOT EXISTS app_settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL,
        updated_at INTEGER NOT NULL
      )`,
      `CREATE INDEX IF NOT EXISTS idx_memo_status_scheduled ON memo (status, scheduled_at)`,
      `CREATE INDEX IF NOT EXISTS idx_memo_category ON memo (category_id)`,
      `CREATE INDEX IF NOT EXISTS idx_memo_updated ON memo (updated_at)`,
      `CREATE INDEX IF NOT EXISTS idx_reminder_remind_at ON reminder (remind_at)`,
      `CREATE INDEX IF NOT EXISTS idx_reminder_status ON reminder (status)`,
      `CREATE INDEX IF NOT EXISTS idx_suggestions_status_expires ON category_suggestions (status, expires_at)`,
      `CREATE INDEX IF NOT EXISTS idx_models_enabled_default ON ai_models (is_enabled, is_default)`,
      `CREATE INDEX IF NOT EXISTS idx_agents_enabled ON ai_agents (is_enabled, is_deleted)`,
      `CREATE INDEX IF NOT EXISTS idx_prompt_versions_prompt ON ai_prompt_versions (prompt_id, version)`,
      `CREATE INDEX IF NOT EXISTS idx_conversations_created ON ai_conversations (created_at)`,
      `CREATE INDEX IF NOT EXISTS idx_messages_conversation ON ai_messages (conversation_id, created_at)`,
      `CREATE INDEX IF NOT EXISTS idx_operation_logs_batch ON operation_logs (batch_id)`,
      `CREATE INDEX IF NOT EXISTS idx_operation_logs_created ON operation_logs (created_at)`,
    ],
  },
  {
    version: 2,
    statements: [
      `CREATE TABLE category_suggestions_v2 (
        id TEXT PRIMARY KEY,
        memo_id TEXT NOT NULL REFERENCES memo(id) ON DELETE CASCADE,
        suggested_category_id TEXT REFERENCES category(id) ON DELETE SET NULL,
        confidence REAL NOT NULL CHECK (confidence >= 0 AND confidence <= 1),
        status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'rejected', 'expired')),
        created_at INTEGER NOT NULL,
        expires_at INTEGER NOT NULL,
        handled_at INTEGER
      )`,
      `INSERT INTO category_suggestions_v2 (id, memo_id, suggested_category_id, confidence, status, created_at, expires_at, handled_at)
       SELECT id, memo_id, suggested_category_id, confidence, status, created_at, expires_at, handled_at FROM category_suggestions`,
      `DROP TABLE category_suggestions`,
      `ALTER TABLE category_suggestions_v2 RENAME TO category_suggestions`,
      `CREATE INDEX IF NOT EXISTS idx_suggestions_status_expires ON category_suggestions (status, expires_at)`,
    ],
  },
  {
    version: 3,
    statements: [
      `CREATE TABLE IF NOT EXISTS quick_notes (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL CHECK (length(title) > 0),
        content TEXT NOT NULL DEFAULT '',
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      )`,
      `CREATE INDEX IF NOT EXISTS idx_quick_notes_created ON quick_notes (created_at DESC)`,
    ],
  },
  {
    version: 4,
    statements: [
      `CREATE TABLE IF NOT EXISTS usage_events (
        id TEXT PRIMARY KEY,
        event_type TEXT NOT NULL CHECK (event_type IN ('model_request', 'agent_route')),
        model_id TEXT,
        model_name TEXT,
        agent_id TEXT,
        agent_name TEXT,
        amount INTEGER NOT NULL DEFAULT 1,
        created_at INTEGER NOT NULL
      )`,
      `CREATE INDEX IF NOT EXISTS idx_usage_events_type_time ON usage_events (event_type, created_at)`,
    ],
  },
  {
    version: 5,
    statements: [
      `ALTER TABLE memo ADD COLUMN pinned_at INTEGER`,
      `CREATE INDEX IF NOT EXISTS idx_memo_pinned ON memo (pinned_at)`,
    ],
  },
  {
    version: 6,
    statements: [
      `ALTER TABLE quick_notes ADD COLUMN archived_at INTEGER`,
      `CREATE INDEX IF NOT EXISTS idx_quick_notes_archived ON quick_notes (archived_at, updated_at)`,
    ],
  },
  {
    version: 7,
    statements: [
      `ALTER TABLE memo ADD COLUMN sort_order INTEGER`,
      `ALTER TABLE quick_notes ADD COLUMN pinned_at INTEGER`,
      `ALTER TABLE quick_notes ADD COLUMN sort_order INTEGER`,
      `UPDATE memo SET sort_order = (SELECT rn FROM (SELECT id, ROW_NUMBER() OVER (ORDER BY CASE priority WHEN 'urgent' THEN 0 WHEN 'important' THEN 1 ELSE 2 END ASC, created_at ASC, rowid ASC) - 1 AS rn FROM memo) ordered WHERE ordered.id = memo.id)`,
      `UPDATE quick_notes SET sort_order = (SELECT rn FROM (SELECT id, ROW_NUMBER() OVER (ORDER BY created_at DESC, rowid DESC) - 1 AS rn FROM quick_notes) ordered WHERE ordered.id = quick_notes.id)`,
      `CREATE INDEX IF NOT EXISTS idx_memo_sort_order ON memo (sort_order)`,
      `CREATE INDEX IF NOT EXISTS idx_quick_notes_pinned_sort ON quick_notes (pinned_at, sort_order)`,
    ],
  },
  {
    version: 8,
    statements: [
      `ALTER TABLE memo ADD COLUMN deleted_at INTEGER`,
      `CREATE INDEX IF NOT EXISTS idx_memo_deleted_at ON memo (deleted_at)`,
    ],
  },
  {
    version: 9,
    statements: [
      `ALTER TABLE memo ADD COLUMN assistant_operation_id TEXT`,
      `CREATE UNIQUE INDEX IF NOT EXISTS idx_memo_assistant_operation ON memo (assistant_operation_id) WHERE assistant_operation_id IS NOT NULL`,
      `ALTER TABLE quick_notes ADD COLUMN deleted_at INTEGER`,
      `ALTER TABLE quick_notes ADD COLUMN assistant_operation_id TEXT`,
      `CREATE UNIQUE INDEX IF NOT EXISTS idx_quick_notes_assistant_operation ON quick_notes (assistant_operation_id) WHERE assistant_operation_id IS NOT NULL`,
      `CREATE INDEX IF NOT EXISTS idx_quick_notes_deleted_at ON quick_notes (deleted_at)`,
      `CREATE TABLE IF NOT EXISTS assistant_operations (
        id TEXT PRIMARY KEY,
        conversation_id TEXT,
        user_message TEXT NOT NULL,
        action TEXT NOT NULL,
        status TEXT NOT NULL CHECK (status IN ('planned', 'awaiting_input', 'succeeded', 'failed', 'cancelled')),
        payload TEXT NOT NULL DEFAULT '{}',
        clarification TEXT,
        target_type TEXT,
        target_id TEXT,
        result TEXT,
        error TEXT,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        completed_at INTEGER
      )`,
      `CREATE INDEX IF NOT EXISTS idx_assistant_operations_conversation ON assistant_operations (conversation_id, created_at DESC)`,
      `CREATE INDEX IF NOT EXISTS idx_assistant_operations_status ON assistant_operations (status, updated_at DESC)`,
    ],
  },
  {
    version: 10,
    statements: [
      `CREATE TABLE IF NOT EXISTS reminder_fires (
        id TEXT PRIMARY KEY,
        reminder_id TEXT NOT NULL,
        memo_id TEXT NOT NULL,
        title TEXT NOT NULL,
        content TEXT NOT NULL DEFAULT '',
        scheduled_at INTEGER NOT NULL,
        fired_at INTEGER NOT NULL,
        repeat_rule TEXT,
        UNIQUE (reminder_id, scheduled_at)
      )`,
      `CREATE INDEX IF NOT EXISTS idx_reminder_fires_scheduled ON reminder_fires (scheduled_at DESC, fired_at DESC)`,
      `CREATE INDEX IF NOT EXISTS idx_reminder_fires_memo ON reminder_fires (memo_id)`,
      `INSERT OR IGNORE INTO reminder_fires (id, reminder_id, memo_id, title, content, scheduled_at, fired_at, repeat_rule)
       SELECT 'legacy-' || r.id, r.id, r.memo_id, m.title, m.content, r.remind_at, r.updated_at, r.repeat_rule
       FROM reminder r JOIN memo m ON m.id = r.memo_id WHERE r.status = 'triggered'`,
    ],
  },
  {
    version: 11,
    statements: [
      // 旧版本的全部模型都是对话模型；显式默认值保证升级无感。
      `ALTER TABLE ai_models ADD COLUMN purpose TEXT NOT NULL DEFAULT 'chat' CHECK (purpose IN ('chat', 'speech'))`,
      `CREATE INDEX IF NOT EXISTS idx_models_purpose_enabled_default ON ai_models (purpose, is_enabled, is_default)`,
    ],
  },
  {
    version: 12,
    statements: [
      // 提前提醒分钟数属于备忘录的计划偏好，闹钟取消/重启恢复后仍可复用。
      `ALTER TABLE memo ADD COLUMN remind_before_minutes INTEGER NOT NULL DEFAULT 0 CHECK (remind_before_minutes >= 0 AND remind_before_minutes <= 10080)`,
      `ALTER TABLE memo ADD COLUMN remind_after_minutes INTEGER NOT NULL DEFAULT 0 CHECK (remind_after_minutes >= 0 AND remind_after_minutes <= 10080)`,
    ],
  },
  {
    version: 13,
    statements: [
      // 空值代表跟随全局默认；用户单独选择一次/三次后固定保存，后续重启、重排与备份均保留。
      `ALTER TABLE reminder ADD COLUMN ring_count INTEGER CHECK (ring_count IS NULL OR ring_count IN (1, 3))`,
    ],
  },
  {
    version: 14,
    statements: [
      // 便签可选归类；删除分类时自动回到未分类，不影响便签本体与归档/删除状态。
      `ALTER TABLE quick_notes ADD COLUMN category_id TEXT REFERENCES category(id) ON DELETE SET NULL`,
      `CREATE INDEX IF NOT EXISTS idx_quick_notes_category ON quick_notes (category_id)`,
    ],
  },
  {
    version: 15,
    statements: [
      // 助手消息的展示元数据；旧消息为空并继续按纯文本渲染，不参与模型上下文。
      `ALTER TABLE ai_messages ADD COLUMN metadata TEXT`,
    ],
  },
];
