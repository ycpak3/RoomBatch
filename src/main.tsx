/** React 앱 진입점과 전역 스타일 연결 */
import React from 'react';
import { createRoot } from 'react-dom/client';
import Studio from './Studio';
import './style.css';
import './studio.css';
createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <Studio />
  </React.StrictMode>,
);
