<script setup>
import { computed, nextTick, ref, watch } from 'vue';
import { RouterLink, RouterView, useRoute, useRouter } from 'vue-router';
import Icon from './Icon.vue';
import Brand from './Brand.vue';
import { isJumpValue, resolveJumpTarget } from '../jumps.js';

const props = defineProps({ config: Object, sourceTab: Number });
const route = useRoute();
const router = useRouter();
const collapsed = ref(false);
const activePage = computed(() => props.config.pages.find((page) => page.id === route.name));
const error = ref('');
const main = ref(null);
const scrollPositions = new Map();
const jumpContexts = new Map();
const canGoBack = computed(() => Boolean(route.fullPath && router.options.history.state.back));

function cacheKey(current) {
  const token = typeof current.query.jump === 'string' ? current.query.jump : '';
  return String(current.name) + (token ? ':' + token : '');
}
function jumpContext(current) {
  const token = typeof current.query.jump === 'string' ? current.query.jump : '';
  if (!token) return null;
  const context = jumpContexts.get(token) || router.options.history.state.resetJump;
  if (context?.token !== token || context.targetPageId !== current.name) return null;
  if (!resolveJumpTarget(props.config.pages, context) || !isJumpValue(context.value)) return null;
  jumpContexts.set(token, context);
  return context;
}
async function jumpTo(choice) {
  if (!resolveJumpTarget(props.config.pages, choice) || !isJumpValue(choice.value)) return;
  const token = crypto.randomUUID();
  const context = { token, targetPageId: choice.targetPageId, target: choice.target, value: choice.value };
  jumpContexts.set(token, context);
  await router.push({ name: choice.targetPageId, query: { jump: token }, state: { resetJump: context } });
}
watch(() => cacheKey(route), async (key, previous) => {
  if (main.value && previous) scrollPositions.set(previous, main.value.scrollTop);
  await nextTick();
  if (main.value && cacheKey(route) === key) main.value.scrollTop = scrollPositions.get(key) || 0;
});

async function returnToSite() {
  error.value = '';
  try {
    const tab = await chrome.tabs.update(props.sourceTab, { active: true });
    if (tab.windowId) await chrome.windows.update(tab.windowId, { focused: true });
  } catch { error.value = '原網站分頁已關閉。'; }
}
</script>
<template>
  <div class="flex h-screen min-h-0 bg-slate-50 text-slate-800">
    <aside class="flex shrink-0 flex-col border-r border-slate-200 bg-white transition-[width]" :class="collapsed ? 'w-[68px]' : 'w-[220px]'">
      <div class="flex h-[70px] shrink-0 items-center justify-center overflow-hidden border-b border-slate-200 px-3" :class="collapsed ? '' : 'justify-start'">
        <div v-if="collapsed" class="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary text-white"><Icon name="logo" :size="23" /></div><Brand v-else />
      </div>
      <div v-if="!collapsed" class="px-4 pb-2 pt-5">
        <div class="truncate text-xs font-bold text-slate-500">功能選單</div>
      </div>
      <nav class="flex flex-1 flex-col gap-1 overflow-auto p-2" :class="collapsed ? 'pt-4' : ''">
        <RouterLink v-for="page in config.pages" :key="page.id" :to="page.path" :title="page.name" class="flex items-center gap-3 rounded-lg px-3 py-3 text-sm font-semibold text-slate-600 hover:bg-slate-50" :class="collapsed ? 'justify-center !px-2' : ''" active-class="!bg-primary-50 !text-primary">
          <Icon name="table" :size="20" class="shrink-0" /><span v-if="!collapsed" class="min-w-0 flex-1 truncate">{{ page.name }}</span>
        </RouterLink>
      </nav>
      <div v-if="!collapsed" class="border-t border-slate-100 px-4 py-3 text-xs"><div class="font-semibold text-slate-600">{{ config.name }}</div><div class="mt-1 truncate text-slate-400" :title="config.site">{{ config.site }}</div></div>
    </aside>
    <div class="flex min-h-0 min-w-0 flex-1 flex-col">
      <header class="flex h-[70px] shrink-0 items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 sm:px-6">
        <div class="flex min-w-0 items-center gap-3">
          <button type="button" class="icon-btn !size-10 border border-slate-200" :aria-label="collapsed ? '展開選單' : '收合選單'" :aria-expanded="!collapsed" @click="collapsed = !collapsed"><Icon name="menu" :size="22" /></button>
          <button v-if="canGoBack" type="button" class="btn btn-secondary !px-3" @click="router.back()"><Icon name="chevron" class="rotate-180" :size="16" /> 上一頁</button>
          <div class="hidden truncate text-sm font-bold text-slate-800 sm:block">{{ config.name }}</div>
          <Icon name="chevron" :size="15" class="hidden shrink-0 text-slate-400 sm:block" />
          <div class="min-w-0"><div class="truncate text-sm font-semibold text-slate-700">{{ activePage?.name }}</div><div class="hidden text-xs text-slate-400 sm:block">{{ route.path }}</div></div>
        </div>
        <button class="btn btn-secondary" @click="returnToSite"><Icon name="globe" :size="16" /> 原網站</button>
      </header>
      <p v-if="error" role="alert" class="mx-4 mt-4 rounded-lg bg-red-50 p-3 text-sm text-danger">{{ error }}</p>
      <main ref="main" class="min-h-0 flex-1 overflow-auto">
        <RouterView v-slot="{ Component, route: current }">
          <KeepAlive>
            <component :is="Component" :key="cacheKey(current)" :jump-context="jumpContext(current)" @jump="jumpTo" />
          </KeepAlive>
        </RouterView>
      </main>
    </div>
  </div>
</template>
