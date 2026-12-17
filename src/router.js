import { createRouter, createWebHistory } from 'vue-router'
import { applyHead } from './seo.js'

// routes
const routes = [
    {
        path: '/',
        name: 'Home',
        component: () => import('./components/Home.vue'),
    },
    {
        path: '/g/AsteroidMiner',
        name: 'AsteroidMiner',
        component: () => import('./components/Games/AsteroidMiner.vue'),
    },
    {
        path: '/g/OrbitSlinger',
        name: 'OrbitSlinger',
        component: () => import('./components/Games/OrbitSlinger.vue'),
    },
    {
        path: '/g/LightClock',
        name: 'LightClock',
        component: () => import('./components/Games/LightClock.vue'),
    },
    {
        path: '/g/SwarmHarvest',
        name: 'SwarmHarvest',
        component: () => import('./components/Games/SwarmHarvest.vue'),
    },
    {
        path: '/g/SixDays',
        name: 'SixDays',
        component: () => import('./components/Games/SixDays.vue'),
    },
    {
        path: '/g/PeerReview',
        name: 'PeerReview',
        component: () => import('./components/Games/PeerReview.vue'),
    },
    {
        path: '/g/LinuxCastle',
        name: 'LinuxCastle',
        component: () => import('./components/Games/LinuxCastle.vue'),
    },
    {
        path: '/g/Ascent',
        name: 'Ascent',
        component: () => import('./components/Games/Ascent.vue'),
    },
    {
        path: '/p/Particles',
        name: 'Particles',
        component: () => import('./components/ProceduralModels/Particles.vue'),
    },
    // Removed pages (/v/cube, /p/Geometry, /Sci-fi_Container_Game) and any
    // unknown path fall back to the landing board.
    {
        path: '/:pathMatch(.*)*',
        redirect: '/',
    }
];

const router = createRouter({
    history: createWebHistory(),
    routes,
});

// Each page's title, description and share tags (see src/seo.js)
router.afterEach((to) => applyHead(to.path));

export default router