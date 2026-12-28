export const EXIT_BACK_WINDOW_MS = 2_000;

/** 只有第一次提示仍在有效窗口内，第二次返回才允许退出。 */
export function shouldExitAfterSecondBack(firstPromptAt: number, now = Date.now(), windowMs = EXIT_BACK_WINDOW_MS): boolean {
  return firstPromptAt > 0 && now >= firstPromptAt && now - firstPromptAt <= windowMs;
}

/** vue-router 的 history.state.back 为字符串时，表示应用内还有上一级可返回。 */
export function hasInAppHistory(state: unknown): boolean {
  if (!state || typeof state !== 'object') return false;
  const back = (state as { back?: unknown }).back;
  return typeof back === 'string' && back.length > 0;
}
