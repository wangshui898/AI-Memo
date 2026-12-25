<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import TopBar from '@/components/TopBar.vue';
import { getServiceRegistry } from '@/services/runtime';
import type { QuickNote } from '@/services';

const notes = ref<QuickNote[]>([]);
const search = ref('');
const loading = ref(true);
const showForm = ref(false);
const title = ref('');
const content = ref('');
const error = ref('');

const visibleNotes = computed(() => {
  const keyword = search.value.trim().toLowerCase();
  if (!keyword) return notes.value;
  return notes.value.filter((note) => `${note.title} ${note.content}`.toLowerCase().includes(keyword));
});

async function load() {
  loading.value = true;
  try { notes.value = await getServiceRegistry().quickNotes.list(); }
  finally { loading.value = false; }
}

async function addNote() {
  error.value = '';
  try {
    await getServiceRegistry().quickNotes.create(title.value, content.value);
    title.value = '';
    content.value = '';
    showForm.value = false;
    await load();
  } catch (cause) { error.value = cause instanceof Error ? cause.message : '添加便签失败。'; }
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
    <TopBar v-model="search" placeholder="搜索便签" />

    <button type="button" class="add-note glass-surface" @click="showForm = true">
      <span class="plus">＋</span><span>写一条便签</span>
    </button>

    <div v-if="loading" class="glass-empty glass-surface">正在加载便签…</div>
    <div v-else-if="visibleNotes.length === 0" class="glass-empty glass-surface">还没有便签，写下第一条主题和内容吧。</div>
    <div v-else class="note-list">
      <article v-for="note in visibleNotes" :key="note.id" class="note-row glass-surface">
        <div class="note-main"><h2>{{ note.title }}</h2><p>{{ note.content || '没有正文内容' }}</p></div>
        <button type="button" class="note-delete" aria-label="删除便签" @click="removeNote(note.id)">×</button>
      </article>
    </div>

    <div v-if="showForm" class="modal-mask" @click.self="showForm = false">
      <form class="glass-modal note-modal" @submit.prevent="addNote">
        <h2>新建便签</h2>
        <div v-if="error" class="form-error">{{ error }}</div>
        <label><span>主题</span><input v-model="title" type="text" maxlength="60" placeholder="给便签起个主题" autofocus /></label>
        <label><span>内容</span><textarea v-model="content" rows="6" placeholder="写下你想记住的内容…"></textarea></label>
        <div class="modal-actions"><button type="button" class="glass-button" @click="showForm = false">取消</button><button type="submit" class="glass-button primary">保存便签</button></div>
      </form>
    </div>
  </section>
</template>

<style scoped>
.notes-page { padding-top: 14px; }
.add-note { display: flex; align-items: center; gap: 10px; width: 100%; margin-bottom: 15px; padding: 14px 18px; border-radius: 22px; color: var(--color-ink); font-size: 15px; text-align: left; cursor: pointer; }
.plus { display: grid; place-items: center; width: 32px; height: 32px; border-radius: 50%; background: var(--accent); color: white; font-size: 22px; }
.glass-empty { padding: 34px 18px; border-radius: 24px; color: var(--color-muted); text-align: center; }
.note-list { display: flex; flex-direction: column; gap: 11px; }
.note-row { display: flex; align-items: center; gap: 12px; padding: 15px 17px; border-radius: 22px; }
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