<script setup>
import { computed } from 'vue'
const props = defineProps({
  visible: Boolean,
  fade: { type: Number, default: null },
  soundOn: Boolean,
  soundSupported: { type: Boolean, default: true },
  showWind: { type: Boolean, default: true },
  wind: { type: Number, default: .5 }
})
const emit = defineEmits(['update:wind', 'toggle-sound'])
const canFs = computed(() => typeof document !== 'undefined' && !!document.documentElement.requestFullscreen)
const fullscreen = () => document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()
</script>

<template>
  <div id="hud" :class="{ on: visible }" :style="fade === null ? null : { opacity: fade }" title="Pinch or Ctrl+scroll to zoom">
    <label v-if="showWind">WIND
      <input type="range" min="0" max="1" step=".01" :value="wind" aria-label="Wind intensity"
             @input="emit('update:wind', +$event.target.value)">
    </label>
    <button v-if="soundSupported" type="button" :aria-pressed="soundOn" @click="emit('toggle-sound')">
      {{ soundOn ? 'SOUND ON' : 'SOUND OFF' }}
    </button>
    <button v-if="canFs" type="button" @click="fullscreen">FULLSCREEN</button>
  </div>
</template>
