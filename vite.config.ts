import { defineConfig, type Plugin } from 'vite';
import preact from '@preact/preset-vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

/** Alte WebViews: klassisches Skript am Ende des Body statt type="module" im Kopf. */
const classicScript = (): Plugin => ({
  name: 'classic-script',
  enforce: 'post',
  generateBundle: {
    order: 'post',
    handler(_, bundle) {
      const page = bundle['index.html'];
      if (page?.type !== 'asset') throw new Error('index.html fehlt');
      let code = '';
      const html = String(page.source).replace(/<script type="module"[^>]*>([\s\S]*?)<\/script>/, (_all, js: string) => ((code = js), ''));
      if (!code) throw new Error('Skript nicht gefunden');
      // Ohne Zeichen jenseits von Latin-1 speichert der Browser den Text mit einem statt zwei Bytes pro Zeichen
      code = code.replace(/[^\x00-\xff]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`);
      page.source = html.replace('</body>', () => `<script>${code}</script>\n</body>`);
    },
  },
});

// Safari steht beim CSS dabei, damit -webkit-user-select und Co. erhalten bleiben.
// Alles landet in einer index.html: läuft als Webseite, in der Android-App und als lose Datei.
export default defineConfig({
  base: './',
  plugins: [preact(), viteSingleFile(), classicScript()],
  build: { target: 'chrome57', cssTarget: ['chrome57', 'safari15'], modulePreload: false, rollupOptions: { output: { format: 'iife' } } },
});
