import { createRouter, createWebHistory } from 'vue-router';
import MainView from './views/MainView.vue';

export const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', component: MainView },
    // /lab: rough, greyscale variants of the main screen, for judgement (BRIEF §11).
    {
      path: '/lab',
      component: () => import('./lab/LabShell.vue'),
      children: [
        { path: '', redirect: '/lab/a' },
        { path: 'a', component: () => import('./lab/LabA.vue') },
        { path: 'b', component: () => import('./lab/LabB.vue') },
        { path: 'c', component: () => import('./lab/LabC.vue') },
        { path: 'hybrid', component: () => import('./lab/LabHybrid.vue') },
      ],
    },
  ],
});
