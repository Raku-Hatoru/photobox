import { useCallback, useEffect, useState } from 'react';
import { Navigate, Route, Routes, useNavigate, useParams } from 'react-router-dom';
import { checkAdminGate, logoutAdmin } from '../../lib/api';
import { NotFoundPage } from '../NotFoundPage';
import { AdminLoginPage } from './AdminLoginPage';
import { AdminSessionsPage } from './AdminSessionsPage';
import { AdminTemplateEditorPage } from './AdminTemplateEditorPage';
import { AdminTemplatesPage } from './AdminTemplatesPage';

/**
 * Secret path gate for Admin area (PRD 7.1).
 * Any unknown slug (including /admin or /login) renders the exact same NotFoundPage
 * so the login URL is never disclosed in the frontend bundle.
 */
export function AdminGatePage() {
  const { adminSlug } = useParams();
  const navigate = useNavigate();

  const [status, setStatus] = useState<'checking' | 'not_found' | 'ready'>('checking');
  const [basePath, setBasePath] = useState<string>('');
  const [authenticated, setAuthenticated] = useState<boolean>(false);

  useEffect(() => {
    if (!adminSlug) {
      setStatus('not_found');
      return;
    }
    let cancelled = false;
    setStatus('checking');
    checkAdminGate(adminSlug)
      .then((res) => {
        if (cancelled) return;
        if (!res || !res.ok) {
          setStatus('not_found');
          return;
        }
        setBasePath(res.basePath);
        setAuthenticated(res.authenticated);
        setStatus('ready');
      })
      .catch(() => {
        if (!cancelled) setStatus('not_found');
      });
    return () => {
      cancelled = true;
    };
  }, [adminSlug]);

  const handleLogout = useCallback(async () => {
    try {
      await logoutAdmin();
    } catch {
      // clear state regardless
    }
    setAuthenticated(false);
    navigate(basePath || '/', { replace: true });
  }, [basePath, navigate]);

  if (status === 'checking') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-bauhaus-bg">
        <p className="text-base font-bold text-bauhaus-ink">Memuat...</p>
      </div>
    );
  }

  if (status === 'not_found') {
    return <NotFoundPage />;
  }

  if (!authenticated) {
    return (
      <AdminLoginPage
        basePath={basePath}
        onLoginSuccess={() => {
          setAuthenticated(true);
          navigate(`${basePath}/sesi`, { replace: true });
        }}
      />
    );
  }

  return (
    <Routes>
      <Route index element={<Navigate to="sesi" replace />} />
      <Route
        path="sesi"
        element={<AdminSessionsPage basePath={basePath} onLogout={() => void handleLogout()} />}
      />
      <Route
        path="template"
        element={<AdminTemplatesPage basePath={basePath} onLogout={() => void handleLogout()} />}
      />
      <Route
        path="template/baru"
        element={
          <AdminTemplateEditorPage basePath={basePath} onLogout={() => void handleLogout()} />
        }
      />
      <Route
        path="template/:id"
        element={
          <AdminTemplateEditorPage basePath={basePath} onLogout={() => void handleLogout()} />
        }
      />
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}
