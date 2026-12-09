/** 개발 서버와 프로덕션 빌드 설정 */
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
export default defineConfig({
  plugins: [react()],
  // 빌드 결과의 줄바꿈과 읽기 쉬운 형식 유지
  build: { minify: false, cssMinify: false },
  cacheDir: '.cache/vite',
  server: {
    host: '127.0.0.1',
    port: 5211,
    strictPort: true,
  },
});
