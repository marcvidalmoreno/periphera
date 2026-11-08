import { createApp } from 'vue';
import { createPinia } from 'pinia';
import App from './App.vue';
import { router } from './router';
import { useLog } from './stores/log';
import './styles/tokens.css';
import './styles/base.css';

const app = createApp(App).use(createPinia()).use(router);
// One stream for the whole app: every route is a projection of the same log.
useLog().connect();
app.mount('#app');
