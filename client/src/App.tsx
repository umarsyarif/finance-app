import { ThemeProvider, useTheme } from '@/contexts/theme.context';
import { AuthProvider } from '@/contexts/auth.context';
import { AppLockProvider } from '@/contexts/app-lock';
import { PWAPrompt } from '@/components/pwa-prompt';
import { Toaster } from 'sonner';
import Router from './Router';
import { BrowserRouter } from 'react-router-dom';

// The offset is in index.css. expand: a newer message must not cover the Undo of an older one
function Messages() {
  const { theme } = useTheme();
  const offset = { top: 'var(--toast-top)' };
  return <Toaster theme={theme as 'light' | 'dark' | 'system'} position="top-center" richColors expand offset={offset} mobileOffset={offset} />;
}

export default function App() {
  return (
    <ThemeProvider defaultTheme="system" storageKey="vite-ui-theme">
      <BrowserRouter>
        <AuthProvider>
          <AppLockProvider>
            <Router />
          </AppLockProvider>
          <PWAPrompt />
          <Messages />
        </AuthProvider>
      </BrowserRouter>
    </ThemeProvider>
  );
}
