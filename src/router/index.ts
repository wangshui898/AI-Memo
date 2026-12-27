import { createRouter, createWebHistory } from 'vue-router';

export const navEntries = [
  { path: '/memo', label: '备忘录', icon: 'memo' },
  { path: '/assistant', label: 'AI 助手', icon: 'assistant' },
  { path: '/alarm', label: '闹钟', icon: 'alarm' },
  { path: '/notes', label: '便签', icon: 'notes' },
] as const;

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    {
      path: '/',
      redirect: '/memo',
    },
    {
      path: '/memo',
      name: 'memo',
      component: () => import('@/views/MemoHomeView.vue'),
    },
    {
      path: '/memo/new',
      name: 'memo-create',
      component: () => import('@/views/MemoEditorView.vue'),
    },
    {
      path: '/memo/:id',
      name: 'memo-detail',
      component: () => import('@/views/MemoDetailView.vue'),
    },
    {
      path: '/memo/:id/edit',
      name: 'memo-edit',
      component: () => import('@/views/MemoEditorView.vue'),
    },
    {
      path: '/assistant',
      name: 'assistant',
      component: () => import('@/views/AssistantView.vue'),
    },
    {
      path: '/alarm',
      name: 'alarm',
      component: () => import('@/views/AlarmView.vue'),
    },
    {
      path: '/notes',
      name: 'notes',
      component: () => import('@/views/NotesView.vue'),
    },
    {
      path: '/notes/:id',
      name: 'note-detail',
      component: () => import('@/views/NoteDetailView.vue'),
    },
    {
      path: '/settings',
      name: 'settings',
      component: () => import('@/views/SettingsView.vue'),
    },
    {
      path: '/:pathMatch(.*)*',
      redirect: '/memo',
    },
  ],
});

export default router;
