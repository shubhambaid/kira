import { defineConfig } from 'astro/config';

export default defineConfig({
  site: 'https://kira.alethic-labs.com',
  output: 'static',
  compressHTML: true,
  devToolbar: {
    enabled: false,
  },
  build: {
    inlineStylesheets: 'always',
  },
});
