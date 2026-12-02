import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import {installVitePreviewErrorGuard} from './utils/viteErrorGuard';

installVitePreviewErrorGuard();

createRoot(document.getElementById('root')!).render(<App />);
