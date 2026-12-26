import { ThemeProvider } from '@/contexts/theme.context';
import { AuthProvider } from '@/contexts/auth.context';
import { AppLockProvider } from '@/contexts/app-lock';
import { PWAPrompt } from '@/components/pwa-prompt';
import { Toaster } from 'sonner';
import Router from './Router';
import { BrowserRouter } from 'react-router-dom';

export default function App() {
  return (
    <ThemeProvider defaultTheme="system" storageKey="vite-ui-theme">
      <BrowserRouter>
        <AuthProvider>
          <AppLockProvider>
            <Router />
          </AppLockProvider>
          <PWAPrompt />
          {/* The offset is in index.css */}
          <Toaster position="top-center" richColors offset={{ top: 'var(--toast-top)' }} mobileOffset={{ top: 'var(--toast-top)' }} />
        </AuthProvider>
      </BrowserRouter>
    </ThemeProvider>
  );
}
