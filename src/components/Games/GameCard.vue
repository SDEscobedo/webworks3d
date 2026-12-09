<template>
    <router-link :to="game.route" :aria-label="`Play ${game.title}: ${game.tagline}`"
        class="game-card group relative block h-full min-h-[14rem] overflow-hidden rounded bg-black ring-1 ring-cyan-400/30 transition-shadow duration-300 hover:shadow-2xl hover:shadow-cyan-500/40 focus:outline-none focus-visible:ring-4 focus-visible:ring-cyan-300 focus-visible:ring-offset-2 focus-visible:ring-offset-white">
        <img :src="game.cover" :alt="game.alt" width="1200" height="750" loading="lazy" decoding="async"
            class="game-card__img absolute inset-0 h-full w-full object-cover" />
        <div class="absolute inset-0 bg-gradient-to-t from-black/90 via-black/20 to-black/50" aria-hidden="true"></div>
        <div class="game-card__scanlines absolute inset-0 pointer-events-none" aria-hidden="true"></div>

        <span class="game-card__coin arcade absolute top-3 left-3 text-[0.55rem] text-yellow-300" aria-hidden="true">INSERT COIN</span>

        <div class="absolute inset-x-0 bottom-0 flex flex-col items-center gap-3 p-4 text-center">
            <h2 class="game-card__title arcade text-base sm:text-lg leading-relaxed text-cyan-100">{{ game.title.toUpperCase() }}</h2>
            <p class="text-sm text-blue-100/90">{{ game.tagline }}</p>
            <span class="game-card__badge arcade rounded border-2 border-yellow-300 bg-black/60 px-3 py-2 text-[0.65rem] text-yellow-300" aria-hidden="true">PLAY &#9654;</span>
        </div>
    </router-link>
</template>

<script>
export default {
    name: "GameCard",
    props: {
        game: { type: Object, required: true },
    },
}
</script>

<style scoped>
.arcade {
    font-family: "Press Start 2P", ui-monospace, monospace;
    letter-spacing: 0.04em;
}
.game-card__img {
    transition: transform 0.6s ease, filter 0.6s ease;
    filter: saturate(1.05) brightness(0.9);
}
.game-card:hover .game-card__img,
.game-card:focus-visible .game-card__img {
    transform: scale(1.06);
    filter: saturate(1.2) brightness(1.05);
}
.game-card__scanlines {
    background: repeating-linear-gradient(to bottom, rgba(0, 0, 0, 0) 0, rgba(0, 0, 0, 0) 2px, rgba(0, 0, 0, 0.22) 3px, rgba(0, 0, 0, 0) 4px);
    mix-blend-mode: multiply;
}
.game-card__title {
    text-shadow: 0 0 4px #67e8f9, 0 0 12px #22d3ee, 0 0 24px #db2777;
    transition: text-shadow 0.3s ease;
}
.game-card:hover .game-card__title,
.game-card:focus-visible .game-card__title {
    text-shadow: 0 0 6px #cffafe, 0 0 16px #22d3ee, 0 0 32px #22d3ee, 0 0 48px #ec4899;
}
.game-card__badge {
    box-shadow: 0 0 10px rgba(253, 224, 71, 0.35);
    transition: box-shadow 0.3s ease;
}
.game-card:hover .game-card__badge,
.game-card:focus-visible .game-card__badge {
    animation: badge-pulse 1.1s ease-in-out infinite;
}
.game-card__coin {
    text-shadow: 0 0 6px rgba(253, 224, 71, 0.8);
    animation: coin-blink 2.4s steps(2, start) infinite;
}
@keyframes badge-pulse {
    0%, 100% { box-shadow: 0 0 8px rgba(253, 224, 71, 0.4); transform: scale(1); }
    50% { box-shadow: 0 0 22px rgba(253, 224, 71, 0.9); transform: scale(1.06); }
}
@keyframes coin-blink {
    to { visibility: hidden; }
}
@media (prefers-reduced-motion: reduce) {
    .game-card__img,
    .game-card__title,
    .game-card__badge { transition: none; }
    .game-card:hover .game-card__img,
    .game-card:focus-visible .game-card__img { transform: none; }
    .game-card:hover .game-card__badge,
    .game-card:focus-visible .game-card__badge,
    .game-card__coin { animation: none; }
}
</style>
