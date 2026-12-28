import { defineStore } from 'pinia';

export interface ConfirmOptions {
  title: string;
  message?: string;
  confirmText?: string;
  cancelText?: string;
  danger?: boolean;
}

let pendingResolver: ((value: boolean) => void) | null = null;
let exitHintTimer: ReturnType<typeof setTimeout> | null = null;

export const useUiStore = defineStore('ui', {
  state: () => ({
    confirmVisible: false,
    confirmTitle: '',
    confirmMessage: '',
    confirmText: '确认',
    cancelText: '取消',
    confirmDanger: false,
    exitHintVisible: false,
    exitHintText: '',
  }),
  actions: {
    confirm(options: ConfirmOptions): Promise<boolean> {
      if (pendingResolver) pendingResolver(false);
      this.confirmTitle = options.title;
      this.confirmMessage = options.message ?? '';
      this.confirmText = options.confirmText ?? '确认';
      this.cancelText = options.cancelText ?? '取消';
      this.confirmDanger = options.danger ?? false;
      this.confirmVisible = true;
      return new Promise<boolean>((resolve) => { pendingResolver = resolve; });
    },
    resolveConfirm(value: boolean) {
      const resolver = pendingResolver;
      pendingResolver = null;
      this.confirmVisible = false;
      resolver?.(value);
    },
    showExitHint(text = '再按一次返回键退出 AI-Memo', duration = 2000) {
      if (exitHintTimer !== null) clearTimeout(exitHintTimer);
      this.exitHintText = text;
      this.exitHintVisible = true;
      exitHintTimer = setTimeout(() => {
        exitHintTimer = null;
        this.exitHintVisible = false;
      }, Math.max(600, duration));
    },
    hideExitHint() {
      if (exitHintTimer !== null) clearTimeout(exitHintTimer);
      exitHintTimer = null;
      this.exitHintVisible = false;
    },
  },
});
