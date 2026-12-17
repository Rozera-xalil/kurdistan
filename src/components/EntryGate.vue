<script setup>
import { onMounted, ref } from 'vue'
defineProps({ open: Boolean })
const emit = defineEmits(['enter'])
const withSound = ref(null)
onMounted(() => withSound.value && withSound.value.focus())
</script>

<template>
  <div id="gate" :class="{ off: !open }" role="dialog" aria-label="Enter">
    <div class="dot"></div>
    <div class="btns">
      <button ref="withSound" type="button" @click="emit('enter', true)">ENTER WITH SOUND</button>
      <button type="button" @click="emit('enter', false)">ENTER SILENTLY</button>
    </div>
  </div>
</template>
