import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { installVitePreviewErrorGuard } from './utils/viteErrorGuard';
import { AppErrorBoundary } from './components/AppErrorBoundary';

installVitePreviewErrorGuard();

createRoot(document.getElementById('root')!).render(
  <AppErrorBoundary>
    <App />
  </AppErrorBoundary>,
);
