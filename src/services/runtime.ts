import type { ServiceRegistry } from './index';

let registry: ServiceRegistry | null = null;

export function setServiceRegistry(value: ServiceRegistry): void {
  registry = value;
}

export function getServiceRegistry(): ServiceRegistry {
  if (!registry) {
    throw new Error('应用服务尚未初始化，请稍后重试。');
  }
  return registry;
}