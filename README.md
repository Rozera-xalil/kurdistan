# ڕۆژی ئاڵای کوردستان · 17-12 — The Rise of the Flag
Vue 3 + Vite + Three.js (r128) · by **Rozêra Xelîl**

## تشغيل محلي
```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # ينتج مجلد dist
```

## الرفع على Netlify
**طريقة 1 (الأسهل، سحب وإفلات):** شغّل `npm install && npm run build` ثم اسحب مجلد `dist` إلى https://app.netlify.com/drop

**طريقة 2 (GitHub):** ارفع المشروع على GitHub → Netlify → Add new site → Import from Git.
الإعدادات جاهزة في `netlify.toml` (Build command: `npm run build`, Publish directory: `dist`).

## هيكل المشروع
- `src/App.vue` — المنسّق: حلقة الإطارات، السكرول، الشاشة السوداء
- `src/lib/flagScene.js` — عالم WebGL كامل (سماء، جبال، غيوم، علم، كاميرا)
- `src/composables/useAudio.js` — الأغنية + صوت الريح
- `src/components/StoryBeats.vue` — كل النصوص والمشهد الأخير (17-12 + الاسم)
- `src/assets/song.m4a` — الأغنية
- `src/styles/main.css` — التصميم
