import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import { QueryClientProvider } from '@tanstack/react-query';
import { Toaster } from 'sonner';
import { queryClient } from '@/lib/queryClient';
import { ThemeProvider, useTheme } from '@/context/ThemeContext';
import { WorkspaceProvider } from '@/context/WorkspaceContext';
import App from './App';
import './index.css';

function ThemedToaster() {
  const { resolved } = useTheme();
  return <Toaster theme={resolved === 'dark' ? 'dark' : 'light'} position="top-right" richColors closeButton toastOptions={{ style: { borderRadius: 16 } }} />;
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <BrowserRouter>
          <WorkspaceProvider>
            <App />
          </WorkspaceProvider>
        </BrowserRouter>
        <ThemedToaster />
      </ThemeProvider>
    </QueryClientProvider>
  </StrictMode>,
);

// Installable app: register the service worker in production builds only
// (in development it would cache Vite's modules and get in the way).
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  });
}
