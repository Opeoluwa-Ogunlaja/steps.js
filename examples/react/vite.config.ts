import basicSsl from '@vitejs/plugin-basic-ssl'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  // Phones only share their sensors with HTTPS pages, so the dev server makes its own certificate.
  plugins: [react(), basicSsl()],
  // @opeoluwa-ogunlaja/steps is linked from the folder above, which has its own copy of React.
  resolve: { dedupe: ['react', 'react-dom'] }
})
