export interface RoutableAgent {
  id: string;
  name: string;
  keywords: string[];
  enabled: boolean;
  autoRouteEnabled: boolean;
  deleted?: boolean;
  protectedAgent?: boolean;
  sortOrder?: number;
}

export class AgentRouter {
  route(input: string, agents: RoutableAgent[]): RoutableAgent {
    this.assertFallbackProtection(agents);
    const candidates = agents
      .filter((agent) => agent.enabled && agent.autoRouteEnabled && !agent.deleted && !agent.protectedAgent)
      .map((agent) => ({ agent, score: this.score(input, agent.keywords) }))
      .filter((item) => item.score > 0)
      .sort((a, b) => b.score - a.score || (a.agent.sortOrder ?? 0) - (b.agent.sortOrder ?? 0));
    return candidates[0]?.agent ?? this.getFallback(agents);
  }

  assertFallbackProtection(agents: RoutableAgent[]): void {
    const fallback = this.getFallback(agents);
    if (!fallback.enabled || !fallback.autoRouteEnabled || fallback.deleted) {
      throw new Error('全能备忘录助手不可停用、不可关闭路由、不可删除。');
    }
  }

  private getFallback(agents: RoutableAgent[]): RoutableAgent {
    const fallback = agents.find((agent) => agent.protectedAgent);
    if (!fallback) {
      throw new Error('缺少兜底智能体「全能备忘录助手」。');
    }
    return fallback;
  }

  private score(input: string, keywords: string[]): number {
    const normalized = input.toLowerCase();
    let score = 0;
    for (const keyword of keywords) {
      const lower = keyword.toLowerCase();
      let index = 0;
      while ((index = normalized.indexOf(lower, index)) >= 0) {
        score += 1;
        index += lower.length;
      }
    }
    return score;
  }
}