import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
// Bật plugin React dùng cho máy chủ phát triển và bản build Vite.
export default defineConfig({
  plugins: [react()],
})
