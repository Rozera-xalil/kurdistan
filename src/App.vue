<script setup>
import { ref, onMounted, onBeforeUnmount, watch } from 'vue'
import { clamp, sm, RM } from './lib/util'
import { createFlagScene } from './lib/flagScene'
import { useAudio } from './composables/useAudio'
import StoryBeats from './components/StoryBeats.vue'
import EntryGate from './components/EntryGate.vue'
import HudControls from './components/HudControls.vue'
import FallbackFlag from './components/FallbackFlag.vue'

const canvas = ref(null)
const veil = ref(null)
const flash = ref(null)
const progress = ref(null)
const progFill = ref(null)
const story = ref(null)

const entered = ref(false)
const hudVisible = ref(false)
const hudFade = ref(null)
const noGL = ref(false)
const wind = ref(.5)
const audio = useAudio()

let scene = null, raf = 0, t0 = 0, beatEls = [], hudTimer = 0

/* the camera/story occupies the first 82% of the scroll; the last 18% is the 17-12 finale + credit */
const STORY_END = .82

function applyBeats(pC, r) {
  for (const el of beatEls) {
    const a = +el.dataset.a, b = +el.dataset.b
    const q = el.hasAttribute('data-e') ? r : pC
    const o = (a <= 0 ? 1 : sm(a, a + .04, q)) * (1 - sm(b - .04, b, q))
    el.style.opacity = o
    el.style.transform = `translateY(${(1 - o) * 30}px) scale(${1 + (1 - o) * .05})`
    el.style.filter = o < .98 ? `blur(${(1 - o) * 10}px)` : 'none'
  }
  if (progFill.value) progFill.value.style.height = clamp(r, 0, 1) * 100 + '%'
  if (progress.value) progress.value.style.opacity = 1 - sm(.92, .95, r)
  if (flash.value) flash.value.style.opacity = sm(.80, .84, r) * (1 - sm(.84, .88, r)) * .55
  const f = r > .92 ? 1 - sm(.92, .95, r) : null
  if (f !== hudFade.value) hudFade.value = f
}

function loop(now) {
  raf = requestAnimationFrame(loop)
  if (noGL.value && scene) { scene.dispose(); scene = null }
  const scroll = scrollY / Math.max(1, document.documentElement.scrollHeight - innerHeight)
  let pS = scroll, rev = entered.value ? 1 : 0
  if (scene) {
    const o = scene.update(now, { entered: entered.value, t0, wind: wind.value, scroll })
    pS = o.pS; rev = o.rev
    audio.update(o.wind, o.swell)
  }
  applyBeats(clamp(pS / STORY_END, 0, 1), pS)
  if (veil.value) veil.value.style.opacity = Math.max(1 - rev, sm(.93, .975, pS))
}

function enter(withSound) {
  if (entered.value) return
  entered.value = true
  t0 = performance.now()
  if (withSound) audio.setSound(true)
  hudTimer = setTimeout(() => { hudVisible.value = true }, RM ? 0 : 4000)
}

watch(entered, v => document.body.classList.toggle('lock', !v), { immediate: true })
watch(noGL, v => document.body.classList.toggle('nogl', v), { immediate: true })

onMounted(() => {
  beatEls = [...story.value.$el.querySelectorAll('[data-a]')]
  scene = createFlagScene(canvas.value, { onFail: () => { noGL.value = true } })
  if (!scene) noGL.value = true
  raf = requestAnimationFrame(loop)
})

onBeforeUnmount(() => {
  cancelAnimationFrame(raf); clearTimeout(hudTimer)
  if (scene) scene.dispose()
  audio.dispose()
})
</script>

<template>
  <canvas id="gl" ref="canvas" aria-label="A giant Kurdish flag waving on a mountain summit above the clouds"></canvas>
  <FallbackFlag />
  <div id="veil" ref="veil"></div>
  <div id="flash" ref="flash"></div>
  <div id="track"></div>
  <div id="prog" ref="progress" aria-hidden="true"><i ref="progFill"></i></div>

  <StoryBeats ref="story" />

  <EntryGate :open="!entered" @enter="enter" />
  <HudControls
    v-model:wind="wind"
    :visible="hudVisible"
    :fade="hudFade"
    :sound-on="audio.soundOn.value"
    :sound-supported="audio.supported.value"
    :show-wind="!noGL"
    @toggle-sound="audio.toggle()"
  />
</template>
