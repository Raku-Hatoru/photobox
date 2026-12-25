import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { ConfirmModal, Modal } from '../../components/ConfirmModal';
import { Header } from '../../components/Header';
import {
  deleteAdminSession,
  extendAdminSession,
  fetchAdminSessions,
} from '../../lib/api';
import {
  formatDateLongID,
  formatDateTimeShortID,
  formatDaysLeft,
  triggerDownload,
} from '../../lib/format';
import type { AdminSession } from '../../types';

interface AdminSessionsPageProps {
  basePath: string;
  onLogout: () => void;
}

export function AdminSessionsPage({ basePath, onLogout }: AdminSessionsPageProps) {
  const [sessions, setSessions] = useState<AdminSession[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [appliedFilter, setAppliedFilter] = useState<{ from: string; to: string }>({
    from: '',
    to: '',
  });

  const [previewSession, setPreviewSession] = useState<AdminSession | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AdminSession | null>(null);
  const [busyCode, setBusyCode] = useState<string | null>(null);

  const loadSessions = useCallback(async (filter: { from: string; to: string }) => {
    setLoading(true);
    setError(null);
    try {
      const list = await fetchAdminSessions(filter);
      setSessions(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat daftar sesi.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSessions(appliedFilter);
  }, [appliedFilter, loadSessions]);

  const showNotice = (msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice((curr) => (curr === msg ? null : curr)), 3200);
  };

  const handleApplyFilter = (e: FormEvent) => {
    e.preventDefault();
    setAppliedFilter({ from: fromDate, to: toDate });
  };

  const handleExtend = async (session: AdminSession) => {
    setBusyCode(session.code);
    setError(null);
    try {
      const { session: updated, extendedDays } = await extendAdminSession(session.code, 14);
      setSessions((prev) => prev.map((item) => (item.code === updated.code ? updated : item)));
      if (previewSession?.code === updated.code) {
        setPreviewSession(updated);
      }
      showNotice(`Masa aktif sesi ${session.code} diperpanjang ${extendedDays} hari.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memperpanjang masa aktif sesi.');
    } finally {
      setBusyCode(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setBusyCode(deleteTarget.code);
    setError(null);
    try {
      await deleteAdminSession(deleteTarget.code);
      setSessions((prev) => prev.filter((item) => item.code !== deleteTarget.code));
      if (previewSession?.code === deleteTarget.code) {
        setPreviewSession(null);
      }
      showNotice(`Sesi ${deleteTarget.code} dan file fotonya sudah dihapus permanen.`);
      setDeleteTarget(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menghapus sesi.');
    } finally {
      setBusyCode(null);
    }
  };

  const hasActiveFilter = Boolean(appliedFilter.from || appliedFilter.to);

  return (
    <div className="min-h-screen bg-bauhaus-bg">
      <Header variant="admin" basePath={basePath} activeTab="sesi" onLogout={onLogout} />

      <main className="mx-auto w-full max-w-[1380px] px-4 py-8 sm:px-8 sm:py-10">
        <h1 className="text-4xl font-extrabold tracking-tight text-bauhaus-ink sm:text-5xl">
          Sesi foto
        </h1>

        {/* Date range filter (Screen 10) */}
        <form
          onSubmit={handleApplyFilter}
          className="mt-6 flex flex-wrap items-end gap-3.5 sm:gap-4"
        >
          <div className="flex flex-col">
            <label htmlFor="from-date" className="mb-1.5 text-sm font-bold text-bauhaus-ink">
              Dari tanggal
            </label>
            <input
              id="from-date"
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="border-2 border-bauhaus-ink bg-bauhaus-white px-4 py-2.5 text-sm text-bauhaus-ink sm:text-base"
            />
          </div>
          <div className="flex flex-col">
            <label htmlFor="to-date" className="mb-1.5 text-sm font-bold text-bauhaus-ink">
              Sampai tanggal
            </label>
            <input
              id="to-date"
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className="border-2 border-bauhaus-ink bg-bauhaus-white px-4 py-2.5 text-sm text-bauhaus-ink sm:text-base"
            />
          </div>
          <button
            type="submit"
            className="bauhaus-btn bg-bauhaus-ink px-6 py-2.5 text-sm text-white hover:bg-black sm:text-base"
          >
            Terapkan
          </button>
          {hasActiveFilter && (
            <button
              type="button"
              onClick={() => {
                setFromDate('');
                setToDate('');
                setAppliedFilter({ from: '', to: '' });
              }}
              className="bauhaus-btn bg-bauhaus-white px-5 py-2.5 text-sm text-bauhaus-ink hover:bg-bauhaus-surface sm:text-base"
            >
              Reset
            </button>
          )}
        </form>

        {notice && (
          <div className="mt-5 border-2 border-bauhaus-ink bg-bauhaus-yellow px-4 py-3 text-sm font-bold text-bauhaus-ink">
            {notice}
          </div>
        )}

        {error && (
          <div className="mt-5 border-2 border-bauhaus-ink bg-bauhaus-red px-4 py-3 text-sm font-bold text-white">
            {error}
          </div>
        )}

        {/* Sessions table (Screen 10) */}
        <div className="mt-6 overflow-x-auto border-2 border-bauhaus-ink bg-bauhaus-white">
          <table className="w-full min-w-[700px] border-collapse text-left">
            <thead>
              <tr className="bg-bauhaus-ink text-white">
                <th className="px-5 py-3.5 text-sm font-bold sm:text-base">Dibuat</th>
                <th className="px-5 py-3.5 text-sm font-bold sm:text-base">Template</th>
                <th className="px-5 py-3.5 text-sm font-bold sm:text-base">Sisa aktif</th>
                <th className="px-5 py-3.5 text-sm font-bold sm:text-base">Tindakan</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={4} className="px-5 py-10 text-center text-base text-bauhaus-ink/70">
                    Memuat daftar sesi...
                  </td>
                </tr>
              ) : sessions.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-5 py-10 text-center text-base font-medium text-bauhaus-ink/80">
                    {hasActiveFilter
                      ? 'Tidak ada sesi foto di rentang tanggal tersebut.'
                      : 'Belum ada sesi foto yang dibuat.'}
                  </td>
                </tr>
              ) : (
                sessions.map((session) => (
                  <tr
                    key={session.code}
                    className="border-t-2 border-bauhaus-ink bg-bauhaus-white"
                  >
                    <td className="px-5 py-4 text-sm text-bauhaus-ink sm:text-base">
                      {formatDateTimeShortID(session.createdAt)}
                    </td>
                    <td className="px-5 py-4 text-sm text-bauhaus-ink sm:text-base">
                      {session.templateName}
                    </td>
                    <td className="px-5 py-4 text-sm font-bold text-bauhaus-ink sm:text-base">
                      {formatDaysLeft(session.daysLeft, session.isActive)}
                    </td>
                    <td className="px-5 py-4">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <button
                          type="button"
                          onClick={() => setPreviewSession(session)}
                          className="bauhaus-btn bg-bauhaus-white px-4 py-2 text-sm text-bauhaus-ink hover:bg-bauhaus-surface"
                        >
                          Lihat
                        </button>
                        <button
                          type="button"
                          disabled={busyCode === session.code}
                          onClick={() => void handleExtend(session)}
                          className="bauhaus-btn bg-bauhaus-yellow px-4 py-2 text-sm text-bauhaus-ink hover:brightness-95"
                        >
                          Perpanjang
                        </button>
                        <button
                          type="button"
                          disabled={busyCode === session.code}
                          onClick={() => setDeleteTarget(session)}
                          className="bauhaus-btn bg-bauhaus-red px-4 py-2 text-sm text-white hover:bg-red-800"
                        >
                          Hapus
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </main>

      {/* Admin preview modal (works for BOTH active and inactive sessions!) */}
      <Modal
        open={Boolean(previewSession)}
        title={previewSession ? `Sesi ${previewSession.code}` : 'Detail sesi'}
        onClose={() => setPreviewSession(null)}
        maxWidthClass="max-w-3xl"
      >
        {previewSession && (
          <div className="grid grid-cols-1 gap-6 sm:grid-cols-[minmax(0,1fr)_minmax(220px,280px)]">
            <div className="border-2 border-bauhaus-ink bg-white">
              <img
                src={previewSession.compositeUrl}
                alt={`Hasil sesi ${previewSession.code}`}
                className="block h-auto w-full"
              />
            </div>
            <div className="flex flex-col gap-3">
              <div>
                <p className="text-xs font-bold uppercase text-bauhaus-ink/70">Template</p>
                <p className="text-base font-bold text-bauhaus-ink">{previewSession.templateName}</p>
              </div>
              <div>
                <p className="text-xs font-bold uppercase text-bauhaus-ink/70">Dibuat</p>
                <p className="text-sm text-bauhaus-ink">
                  {formatDateTimeShortID(previewSession.createdAt)}
                </p>
              </div>
              <div>
                <p className="text-xs font-bold uppercase text-bauhaus-ink/70">Status link</p>
                <p className="text-sm font-bold text-bauhaus-ink">
                  {previewSession.isActive
                    ? `Aktif (${previewSession.daysLeft} hari lagi, sampai ${formatDateLongID(previewSession.expiresAt)})`
                    : `Nonaktif (lewat sejak ${formatDateLongID(previewSession.expiresAt)})`}
                </p>
              </div>
              <div className="mt-2 flex flex-col gap-2.5">
                <button
                  type="button"
                  onClick={() =>
                    triggerDownload(
                      previewSession.compositeDownloadUrl,
                      `photobox-${previewSession.code}.png`,
                    )
                  }
                  className="bauhaus-btn bg-bauhaus-red px-4 py-2.5 text-sm text-white"
                >
                  Unduh gabungan PNG
                </button>
                {previewSession.photos.map((photo) => (
                  <button
                    key={photo.index}
                    type="button"
                    onClick={() =>
                      triggerDownload(
                        photo.downloadUrl,
                        `photobox-${previewSession.code}-foto-${photo.index}.png`,
                      )
                    }
                    className="bauhaus-btn bg-bauhaus-white px-4 py-2 text-sm text-bauhaus-ink hover:bg-bauhaus-surface"
                  >
                    Unduh foto {photo.index}
                  </button>
                ))}
                {previewSession.isActive && (
                  <Link
                    to={previewSession.linkPath}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="bauhaus-btn bg-bauhaus-ink px-4 py-2.5 text-center text-sm text-white"
                  >
                    Buka halaman link
                  </Link>
                )}
                <button
                  type="button"
                  onClick={() => void handleExtend(previewSession)}
                  disabled={busyCode === previewSession.code}
                  className="bauhaus-btn bg-bauhaus-yellow px-4 py-2.5 text-sm text-bauhaus-ink"
                >
                  Perpanjang 14 hari
                </button>
              </div>
            </div>
          </div>
        )}
      </Modal>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Hapus sesi foto?"
        description={
          deleteTarget
            ? `Sesi ${deleteTarget.code} (${deleteTarget.templateName}) beserta seluruh file fotonya di server akan dihapus permanen dan tidak bisa dikembalikan.`
            : ''
        }
        confirmLabel="Ya, hapus permanen"
        loading={Boolean(deleteTarget && busyCode === deleteTarget.code)}
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
