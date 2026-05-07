import { Routes, Route, Navigate, useParams } from 'react-router-dom';
import { useEffect } from 'react';
import { useThemeStore } from '@/lib/store/theme-store';
import { GLEAN_CALLBACK_PATH } from '@/lib/constants';
import { AuthProvider } from '@/lib/auth/AuthContext';
import AuthGuard from '@/components/AuthGuard';
import ErrorBoundary from '@/components/ErrorBoundary';
import ToastContainer from '@/components/ToastContainer';
import Header from '@/components/layout/Header';
// TODO: Re-enable once Glean WebSDK chat widget is working (currently renders but doesn't function)
// import GleanChatWidget from '@/components/layout/GleanChatWidget';
import Home from '@/routes/Home';
import SiteBuilder from '@/routes/SiteBuilder';
import SiteViewer from '@/routes/SiteViewer';
import Admin from '@/routes/Admin';
import AdminGuard from '@/components/AdminGuard';

/** Forces SiteViewer to fully unmount/remount when the :id param changes,
 *  resetting all refs and local state so the on-mount effect runs fresh. */
function KeyedSiteViewer() {
  const { id } = useParams<{ id: string }>();
  return <SiteViewer key={id} />;
}

export default function App() {
  const { theme } = useThemeStore();

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
  }, [theme]);

  return (
    <ErrorBoundary fallbackTitle="Glean Sites encountered an error">
      <AuthProvider>
        <AuthGuard>
          <div className="min-h-screen bg-surface-secondary">
            <Header />
            <main>
              <ErrorBoundary>
                <Routes>
                  <Route path="/" element={<Home />} />
                  <Route path="/sites" element={<Navigate to="/" replace />} />
                  <Route path="/sites/new" element={<SiteBuilder />} />
                  <Route path="/sites/:id/edit" element={<SiteBuilder />} />
                  <Route path="/sites/:id/view" element={<KeyedSiteViewer />} />
                  <Route path="/admin" element={<AdminGuard><Admin /></AdminGuard>} />
                  {/* Glean OAuth callback — handled by AuthContext, renders nothing */}
                  <Route path={GLEAN_CALLBACK_PATH} element={<div />} />
                  <Route path="*" element={<Navigate to="/" replace />} />
                </Routes>
              </ErrorBoundary>
            </main>
            {/* <GleanChatWidget /> */}
            <ToastContainer />
          </div>
        </AuthGuard>
      </AuthProvider>
    </ErrorBoundary>
  );
}
