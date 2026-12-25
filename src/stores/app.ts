import { defineStore } from 'pinia';

export const useAppStore = defineStore('app', {
  state: () => ({
    databaseReady: false,
  }),
  actions: {
    setDatabaseReady(value: boolean) {
      this.databaseReady = value;
    },
  },
});
