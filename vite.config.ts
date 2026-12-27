import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// Alles landet in einer index.html: läuft als Webseite, als installierte PWA und als lose Datei.
export default defineConfig({ base: './', plugins: [preact(), viteSingleFile()] });
