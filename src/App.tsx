import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { AdminGatePage } from './pages/admin/AdminGatePage';
import { DownloadPage } from './pages/DownloadPage';
import { GalleryPage } from './pages/GalleryPage';
import { NotFoundPage } from './pages/NotFoundPage';
import { SessionFlowPage } from './pages/SessionFlowPage';
import { ShareLinkPage } from './pages/ShareLinkPage';

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<GalleryPage />} />
        <Route path="/sesi/:templateId" element={<SessionFlowPage />} />
        <Route path="/unduh/:code" element={<DownloadPage />} />
        <Route path="/s/:code" element={<ShareLinkPage />} />
        <Route path="/:adminSlug/*" element={<AdminGatePage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </BrowserRouter>
  );
}
