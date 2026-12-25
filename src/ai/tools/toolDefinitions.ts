import type { ToolDefinition } from '../types';

const memoFields = {
  title: { type: 'string', description: '事项标题，必填' },
  content: { type: 'string', description: '详细内容' },
  remarks: { type: 'string', description: '备注' },
  priority: { type: 'string', enum: ['normal', 'important', 'urgent'] },
  date_expr: { type: 'string', description: '结构化日期，如 today、tomorrow 或 YYYY-MM-DD；不得输出时间戳' },
  time_expr: { type: 'string', description: '结构化时间，如 15:00、下午3点；模糊时必须追问' },
  repeat_rule: { type: 'string', description: '标准 RRULE，如 FREQ=DAILY' },
};

export const toolDefinitions: ToolDefinition[] = [
  {
    name: 'query_memos',
    description: '按关键词、分类、状态或计划时间查询已有备忘录，不修改数据。处理取消、删除、修改已有事项前必须先调用此工具确认 memo.id',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: '标题、正文或分类名关键词' },
        category_id: { type: ['string', 'null'], description: '分类 ID，null 表示未分类' },
        status: { type: 'string', enum: ['active', 'completed'] },
        limit: { type: 'integer', minimum: 1, maximum: 100 },
      },
    },
    riskLevel: 'read',
    requiresConfirmation: false,
  },
  {
    name: 'create_memo',
    description: '仅在用户要记录或新增事项时创建备忘录。用户说取消、删掉、不去了、完成了等针对已有事项的操作时禁止调用；时间只能给结构化表达式',
    parameters: {
      type: 'object',
      required: ['title'],
      properties: {
        ...memoFields,
        category_id: { type: ['string', 'null'], description: '已启用分类 ID；没有分类可省略' },
        model_score: { type: 'number', minimum: 0, maximum: 1, description: '模型自评分类置信度，仅供参考' },
      },
    },
    riskLevel: 'write',
    requiresConfirmation: false,
  },
  {
    name: 'update_memo',
    description: '按真实 memo.id 更新已有备忘录，仅修改明确给出的字段；禁止把取消/删除指令改成修改标题',
    parameters: {
      type: 'object',
      required: ['id'],
      properties: {
        id: { type: 'string', description: '备忘录 ID' },
        ...memoFields,
        category_id: { type: ['string', 'null'] },
      },
    },
    riskLevel: 'write',
    requiresConfirmation: false,
  },
  {
    name: 'delete_memo',
    description: '删除已有备忘录。用户说饭局取消、不去了、删掉事项时使用；必须先用 query_memos 找到真实 memo.id，再调用本工具，执行前会由 APP 弹出确认',
    parameters: {
      type: 'object',
      required: ['id'],
      properties: { id: { type: 'string', description: '备忘录 ID' } },
    },
    riskLevel: 'dangerous',
    requiresConfirmation: false,
  },
  {
    name: 'complete_memo',
    description: '把已有备忘录标记为已完成。仅用于用户说已经完成/做完了，不用于取消或删除',
    parameters: {
      type: 'object',
      required: ['id'],
      properties: { id: { type: 'string' } },
    },
    riskLevel: 'write',
    requiresConfirmation: false,
  },
  {
    name: 'reopen_memo',
    description: '把已完成备忘录重新打开为待办',
    parameters: {
      type: 'object',
      required: ['id'],
      properties: { id: { type: 'string' } },
    },
    riskLevel: 'write',
    requiresConfirmation: false,
  },
  {
    name: 'set_reminder',
    description: '为备忘录设置原生提醒；时间使用结构化表达式',
    parameters: {
      type: 'object',
      required: ['memo_id', 'date_expr', 'time_expr'],
      properties: {
        memo_id: { type: 'string' },
        date_expr: memoFields.date_expr,
        time_expr: memoFields.time_expr,
        repeat_rule: memoFields.repeat_rule,
      },
    },
    riskLevel: 'write',
    requiresConfirmation: false,
  },
  {
    name: 'cancel_reminder',
    description: '只取消已有备忘录的提醒并保留事项本身。用户说取消饭局/不去了时应删除事项，不应使用本工具',
    parameters: {
      type: 'object',
      required: ['memo_id'],
      properties: { memo_id: { type: 'string' } },
    },
    riskLevel: 'write',
    requiresConfirmation: false,
  },
  {
    name: 'query_calendar',
    description: '查询 APP 内备忘录与提醒的日程，不读取系统或第三方日历',
    parameters: {
      type: 'object',
      properties: {
        date_expr: { type: 'string', description: 'today、tomorrow 或 YYYY-MM-DD' },
      },
    },
    riskLevel: 'read',
    requiresConfirmation: false,
  },
  {
    name: 'batch_update',
    description: '批量修改多条备忘录，属高风险操作，必须预览确认',
    parameters: {
      type: 'object',
      required: ['ids'],
      properties: {
        ids: { type: 'array', items: { type: 'string' } },
        category_id: { type: ['string', 'null'] },
        priority: memoFields.priority,
        status: { type: 'string', enum: ['active', 'completed'] },
      },
    },
    riskLevel: 'dangerous',
    requiresConfirmation: true,
  },
  {
    name: 'update_category',
    description: '修改某条备忘录所属分类',
    parameters: {
      type: 'object',
      required: ['memo_id', 'category_id'],
      properties: {
        memo_id: { type: 'string' },
        category_id: { type: ['string', 'null'], description: '目标分类 ID，null 表示未分类' },
      },
    },
    riskLevel: 'write',
    requiresConfirmation: false,
  },
];