import { ref } from 'vue'
import { clamp } from '../lib/util'
import songUrl from '../assets/song.m4a'

/**
 * The song + a soft procedural wind bed (Web Audio).
 * Everything is created lazily on the first user gesture (browser autoplay rules).
 */
export function useAudio() {
  const soundOn = ref(false)
  const supported = ref(true)
  let ctx = null, song = null, fade = 0

  function build() {
    const AC = window.AudioContext || window.webkitAudioContext
    if (!AC) { supported.value = false; return false }
    const ac = new AC(), master = ac.createGain(); master.gain.value = 0; master.connect(ac.destination)

    const nb = ac.createBuffer(1, ac.sampleRate * 4, ac.sampleRate), d = nb.getChannelData(0); let l = 0
    for (let i = 0; i < d.length; i++) { l = (l + .02 * (Math.random() * 2 - 1)) / 1.02; d[i] = l * 3.5 }
    const ns = ac.createBufferSource(); ns.buffer = nb; ns.loop = true
    const filter = ac.createBiquadFilter(); filter.type = 'bandpass'; filter.Q.value = .7
    const windGain = ac.createGain()
    ns.connect(filter); filter.connect(windGain); windGain.connect(master); ns.start()

    const pad = ac.createGain(); pad.gain.value = .03; pad.connect(master)
    ;[73.42, 110, 146.83, 174.61, 220].forEach((fr, i) => {
      const o = ac.createOscillator(), lf = ac.createOscillator(), lg = ac.createGain(), g = ac.createGain()
      o.type = i % 2 ? 'triangle' : 'sine'; o.frequency.value = fr; o.detune.value = (i - 2) * 5
      lf.frequency.value = .05 + i * .03; lg.gain.value = .5; g.gain.value = .5
      lf.connect(lg); lg.connect(g.gain); o.connect(g); g.connect(pad); o.start(); lf.start()
    })
    ctx = { ac, master, filter, windGain }

    song = new Audio(songUrl)
    song.loop = true; song.preload = 'auto'; song.volume = 0; song.setAttribute('playsinline', '')
    return true
  }

  function setSound(on) {
    if (!ctx && !build()) return
    soundOn.value = on
    ctx.ac.resume()
    ctx.master.gain.setTargetAtTime(on ? .35 : 0, ctx.ac.currentTime, .8)
    clearInterval(fade)
    const target = on ? 1 : 0
    if (on) { const pr = song.play(); if (pr && pr.catch) pr.catch(() => {}) }
    fade = setInterval(() => {
      song.volume = clamp(song.volume + (target - song.volume) * .12 + (target ? .004 : -.004), 0, 1)
      if (Math.abs(song.volume - target) < .02) { song.volume = target; clearInterval(fade); if (!target) song.pause() }
    }, 60)
  }

  const toggle = () => setSound(!soundOn.value)

  /** wind reacts to the scene every frame */
  function update(wind, swell) {
    if (!ctx) return
    const t = ctx.ac.currentTime
    ctx.filter.frequency.setTargetAtTime(250 + wind * 600, t, .2)
    ctx.windGain.gain.setTargetAtTime(.1 + wind * .3 + swell, t, .2)
  }

  function dispose() {
    clearInterval(fade)
    if (song) { song.pause(); song.src = '' }
    if (ctx) ctx.ac.close()
    ctx = null; song = null
  }

  return { soundOn, supported, setSound, toggle, update, dispose }
}
