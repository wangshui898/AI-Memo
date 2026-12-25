import type { ToolCall, ToolDefinition } from '../types';
import { toolDefinitions } from './toolDefinitions';

export interface ToolPermission {
  v: number;
  allowed: string[];
}

export class ToolRegistry {
  private readonly tools = new Map<string, ToolDefinition>();

  constructor(definitions: ToolDefinition[] = toolDefinitions) {
    for (const tool of definitions) {
      this.tools.set(tool.name, tool);
    }
  }

  all(): ToolDefinition[] {
    return [...this.tools.values()];
  }

  forPermissions(permissions: ToolPermission | null): ToolDefinition[] {
    const normalized = this.normalizePermissions(permissions);
    return [...this.tools.values()].filter((tool) => normalized.allowed.includes(tool.name));
  }

  get(name: string): ToolDefinition | null {
    return this.tools.get(name) ?? null;
  }

  isAllowed(name: string, permissions: ToolPermission | null): boolean {
    return this.forPermissions(permissions).some((tool) => tool.name === name);
  }

  requiresConfirmation(name: string): boolean {
    return this.tools.get(name)?.requiresConfirmation ?? false;
  }

  validate(call: ToolCall): Record<string, unknown> {
    const tool = this.tools.get(call.name);
    if (!tool) {
      throw new Error(`未授权或不存在的工具：${call.name}`);
    }
    let args: unknown;
    try {
      args = JSON.parse(call.arguments || '{}');
    } catch {
      throw new Error(`工具 ${call.name} 的参数不是合法 JSON。`);
    }
    if (!args || typeof args !== 'object' || Array.isArray(args)) {
      throw new Error(`工具 ${call.name} 的参数必须是 JSON 对象。`);
    }
    const required = (tool.parameters as { required?: string[] }).required ?? [];
    const record = args as Record<string, unknown>;
    for (const key of required) {
      if (record[key] === undefined || record[key] === null || record[key] === '') {
        throw new Error(`工具 ${call.name} 缺少必填参数 ${key}。`);
      }
    }
    return record;
  }

  private normalizePermissions(permissions: ToolPermission | null): ToolPermission {
    if (!permissions || permissions.v !== 1 || !Array.isArray(permissions.allowed)) {
      return { v: 1, allowed: ['query_memos', 'create_memo', 'update_memo', 'complete_memo', 'reopen_memo', 'query_calendar', 'update_category'] };
    }
    return permissions;
  }
}