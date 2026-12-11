import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App';
import { AuthProvider } from './context/AuthContext';
import { ThemeProvider } from '@shared/context/ThemeContext';
import '@shared/styles.css';
// ชั้นทับดีไซน์สไตล์ Apple — ต้องมาหลัง styles.css เสมอ
// ลบบรรทัดนี้บรรทัดเดียวเพื่อย้อนกลับเป็นหน้าตาเดิมทั้งหมด
import './apple-theme.css';
// ชั้นทับธีม Luxe Spa — ต้องมาหลัง apple-theme.css เสมอ
// ลบบรรทัดนี้บรรทัดเดียวเพื่อกลับไปเป็นธีม Apple
import './luxe-theme.css';

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <BrowserRouter>
      <ThemeProvider>
        <AuthProvider>
          <App />
        </AuthProvider>
      </ThemeProvider>
    </BrowserRouter>
  </React.StrictMode>
);
