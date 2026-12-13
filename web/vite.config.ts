import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// BASE_PATH задаётся при сборке для GitHub Pages (сайт живёт в /dreamworld/).
// Для своего домена или Vercel оставь пустым.
export default defineConfig({
  base: process.env.BASE_PATH || '/',
  plugins: [react()],
})
