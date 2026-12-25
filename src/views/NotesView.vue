<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import { getServiceRegistry } from '@/services/runtime';
import type { QuickNote } from '@/services';
import { usePreferencesStore } from '@/stores/preferences';

const router = useRouter();
const preferences = usePreferencesStore();
const notes = ref<QuickNote[]>([]);
const loading = ref(true);
const showForm = ref(false);
const title = ref('');
const content = ref('');
const error = ref('');

async function load() {
  loading.value = true;
  try {
    notes.value = await getServiceRegistry().quickNotes.list();
  } finally {
    loading.value = false;
  }
}

async function addNote() {
  error.value = '';
  try {
    await getServiceRegistry().quickNotes.create(title.value, content.value);
    title.value = '';
    content.value = '';
    showForm.value = false;
    await load();
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '添加便签失败。';
  }
}

async function removeNote(id: string) {
  if (!window.confirm('删除这条便签？')) return;
  await getServiceRegistry().quickNotes.remove(id);
  await load();
}

onMounted(load);
</script>

<template>
  <section class="page notes-page">
    <header class="notes-header">
      <div>
        <h1 class="notes-title">便签</h1>
        <p>随手记下灵感与待办</p>
      </div>
      <button type="button" class="avatar-button" aria-label="打开设置" @click="router.push({ name: 'settings' })">
        <img v-if="preferences.avatar" :src="preferences.avatar" alt="用户头像" />
        <span v-else>👤</span>
      </button>
    </header>

    <button type="button" class="add-note" @click="showForm = true">
      <span class="plus">＋</span>
      <span>写一条便签</span>
    </button>

    <div v-if="loading" class="glass-empty">正在加载便签…</div>
    <div v-else-if="notes.length === 0" class="glass-empty">还没有便签，写下第一条主题和内容吧。</div>
    <div v-else class="note-list">
      <article v-for="note in notes" :key="note.id" class="note-row">
        <div class="note-main">
          <h2>{{ note.title }}</h2>
          <p>{{ note.content || '没有正文内容' }}</p>
        </div>
        <button type="button" class="note-delete" aria-label="删除便签" @click="removeNote(note.id)">×</button>
      </article>
    </div>

    <div v-if="showForm" class="modal-mask" @click.self="showForm = false">
      <form class="glass-modal note-modal" @submit.prevent="addNote">
        <h2>新建便签</h2>
        <div v-if="error" class="form-error">{{ error }}</div>
        <label>
          <span>主题</span>
          <input v-model="title" type="text" maxlength="60" placeholder="给便签起个主题" autofocus />
        </label>
        <label>
          <span>内容</span>
          <textarea v-model="content" rows="6" placeholder="写下你想记住的内容…"></textarea>
        </label>
        <div class="modal-actions">
          <button type="button" class="glass-button" @click="showForm = false">取消</button>
          <button type="submit" class="glass-button primary">保存便签</button>
        </div>
      </form>
    </div>
  </section>
</template>

<style scoped>
.notes-page { padding-top: 20px; }
.notes-header { display: flex; align-items: center; justify-content: space-between; margin-bottom: 18px; }
.notes-title { margin: 0; font-size: 30px; color: var(--color-ink); letter-spacing: 1px; }
.notes-header p { margin: 4px 0 0; color: var(--color-muted); font-size: 13px; }
.avatar-button { width: 52px; height: 52px; padding: 0; overflow: hidden; border: 2px solid rgba(255,255,255,.85); border-radius: 50%; background: linear-gradient(135deg, #dbeafe, #ede9fe); font-size: 25px; cursor: pointer; box-shadow: 0 8px 22px rgba(64, 89, 140, .18); }
.avatar-button img { width: 100%; height: 100%; object-fit: cover; }
.add-note { display: flex; align-items: center; gap: 10px; width: 100%; margin-bottom: 15px; padding: 15px 18px; border: 1px solid var(--glass-border); border-radius: 20px; background: var(--glass-bg-strong); color: var(--color-ink); font-size: 15px; text-align: left; cursor: pointer; backdrop-filter: blur(20px); box-shadow: var(--glass-shadow); }
.plus { display: grid; place-items: center; width: 32px; height: 32px; border-radius: 50%; background: var(--accent); color: white; font-size: 22px; }
.glass-empty { padding: 34px 18px; border: 1px solid var(--glass-border); border-radius: 24px; background: var(--glass-bg); color: var(--color-muted); text-align: center; backdrop-filter: blur(20px); }
.note-list { display: flex; flex-direction: column; gap: 11px; }
.note-row { display: flex; align-items: center; gap: 12px; padding: 15px 17px; border: 1px solid var(--glass-border); border-radius: 22px; background: var(--glass-bg-strong); backdrop-filter: blur(20px); box-shadow: var(--glass-shadow); }
.note-main { flex: 1; min-width: 0; }
.note-main h2 { margin: 0 0 4px; color: var(--color-ink); font-size: 16px; font-weight: 700; }
.note-main p { margin: 0; overflow: hidden; color: var(--color-muted); font-size: 13px; text-overflow: ellipsis; white-space: nowrap; }
.note-delete { border: 0; background: transparent; color: var(--color-muted); font-size: 22px; cursor: pointer; }
.modal-mask { position: fixed; inset: 0; z-index: 60; display: grid; place-items: center; padding: 18px; background: rgba(30, 41, 59, .32); backdrop-filter: blur(8px); }
.glass-modal { width: min(100%, 430px); padding: 20px; border: 1px solid var(--glass-border); border-radius: 26px; background: var(--glass-bg-strong); backdrop-filter: blur(28px); box-shadow: var(--glass-shadow); }
.glass-modal h2 { margin: 0 0 14px; color: var(--color-ink); }
.glass-modal label { display: flex; flex-direction: column; gap: 6px; margin-bottom: 12px; color: var(--color-ink); font-size: 13px; font-weight: 600; }
.glass-modal input, .glass-modal textarea { width: 100%; border: 1px solid var(--glass-border); border-radius: 14px; padding: 11px 12px; background: rgba(255,255,255,.55); color: var(--color-ink); font: inherit; font-weight: 400; outline: 0; }
.form-error { margin-bottom: 10px; padding: 8px 10px; border-radius: 10px; background: rgba(254,226,226,.8); color: #b42318; font-size: 12px; }
.modal-actions { display: flex; justify-content: flex-end; gap: 9px; }
.glass-button { border: 1px solid var(--glass-border); border-radius: 13px; padding: 9px 15px; background: rgba(255,255,255,.55); color: var(--color-ink); cursor: pointer; }
.glass-button.primary { border-color: transparent; background: var(--accent); color: #fff; }
</style>