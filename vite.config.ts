import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Single-page app (no server-side rendering) so it can be wrapped with Capacitor for iOS and Android.
export default defineConfig({
  plugins: [react()],
  server: { port: 5173 },
})
