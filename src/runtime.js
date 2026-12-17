import { createApp } from 'vue';
import { createRouter, createWebHashHistory } from 'vue-router';
import { getApps, validateApp } from './crud.js';
import { createRequester } from './bridge.js';
import RuntimeShell from './components/RuntimeShell.vue';
import CrudView from './components/CrudView.vue';
import './styles.css';

async function start() {
  const params = new URLSearchParams(location.search);
  const sourceTab = Number(params.get('tab'));
  const config = (await getApps()).find((app) => app.id === params.get('app'));
  if (!config) throw new Error('找不到已儲存的管理系統，請從擴充功能重新開啟。');
  const problem = validateApp(config);
  if (problem) throw new Error(problem);
  const requester = createRequester(sourceTab, config.site);
  const routes = config.pages.map((page) => ({
    path: page.path,
    name: page.id,
    component: CrudView,
    props: { page, pages: config.pages, site: config.site, requester },
  }));
  routes.push({ path: '/:pathMatch(.*)*', redirect: config.pages[0].path });
  const router = createRouter({ history: createWebHashHistory(), routes });
  const app = createApp(RuntimeShell, { config, sourceTab });
  app.use(router);
  await router.isReady();
  app.mount('#root');
}

start().catch((error) => {
  const root = document.querySelector('#root');
  const message = document.createElement('div');
  message.className = 'mx-auto mt-12 max-w-lg panel p-6 text-danger';
  message.textContent = error.message;
  root.append(message);
});
