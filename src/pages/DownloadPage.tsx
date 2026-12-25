import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Header } from '../components/Header';
import { fetchPublicSession } from '../lib/api';
import {
  copyToClipboard,
  formatDateLongID,
  formatDisplayUrl,
  triggerDownload,
} from '../lib/format';
import type { PublicSessionActive } from '../types';

export function DownloadPage() {
  const { code } = useParams();
  const [session, setSession] = useState<PublicSessionActive | null>(null);
  const [state, setState] = useState<'loading' | 'active' | 'inactive' | 'not_found'>('loading');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!code) {
      setState('not_found');
      return;
    }
    let cancelled = false;
    setState('loading');
    fetchPublicSession(code)
      .then((res) => {
        if (cancelled) return;
        if (res.status === 'active') {
          setSession(res);
          setState('active');
        } else if (res.status === 'inactive') {
          setState('inactive');
        } else {
          setState('not_found');
        }
      })
      .catch(() => {
        if (!cancelled) setState('not_found');
      });
    return () => {
      cancelled = true;
    };
  }, [code]);

  const handleCopy = async () => {
    if (!session) return;
    const fullUrl = `${window.location.origin}${session.linkPath}`;
    const ok = await copyToClipboard(fullUrl);
    if (ok) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    }
  };

  if (state === 'loading') {
    return (
      <div className="min-h-screen bg-bauhaus-bg">
        <Header variant="steps" activeStep={3} />
        <main className="mx-auto max-w-[1380px] px-4 py-12 sm:px-8">
          <div className="h-96 animate-pulse border-2 border-bauhaus-ink bg-bauhaus-surface" />
        </main>
      </div>
    );
  }

  if (state === 'inactive' || state === 'not_found' || !session) {
    return (
      <div className="min-h-screen bg-bauhaus-bg">
        <Header variant="share" />
        <main className="mx-auto flex max-w-xl flex-col items-center px-4 py-20 text-center">
          <div className="flex items-center gap-4" aria-hidden="true">
            <span className="h-28 w-28 rounded-full bg-bauhaus-red sm:h-36 sm:w-36" />
            <span className="h-28 w-28 bg-bauhaus-blue sm:h-36 sm:w-36" />
          </div>
          <h1 className="mt-8 text-4xl font-extrabold text-bauhaus-ink sm:text-5xl">
            {state === 'inactive' ? 'Link ini sudah tidak aktif' : 'Link tidak ditemukan'}
          </h1>
          <p className="mt-4 max-w-md text-base text-bauhaus-ink/85 sm:text-lg">
            {state === 'inactive'
              ? 'Masa aktif 14 hari sudah lewat. Minta pemilik photobox memperpanjangnya kalau kamu masih butuh foto ini.'
              : 'Pastikan alamat link yang kamu buka sudah benar atau mulai sesi foto baru.'}
          </p>
          <Link
            to="/"
            className="bauhaus-btn mt-7 bg-bauhaus-ink px-7 py-3.5 text-sm text-white hover:bg-black sm:text-base"
          >
            Buat foto baru
          </Link>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-bauhaus-bg">
      <Header variant="steps" activeStep={3} />

      <main className="mx-auto w-full max-w-[1380px] px-4 py-8 sm:px-8 sm:py-10">
        <div className="grid grid-cols-1 items-start gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(340px,480px)] lg:gap-14">
          {/* Composite preview */}
          <div className="flex justify-center">
            <div className="w-full max-w-[400px] border-2 border-bauhaus-ink bg-white">
              <img
                src={session.compositeUrl}
                alt={`Hasil foto gabungan ${session.templateName}`}
                className="block h-auto w-full"
              />
            </div>
          </div>

          {/* Download & share link controls (Screen 6) */}
          <div className="flex flex-col pt-1">
            <h1 className="text-4xl font-extrabold tracking-tight text-bauhaus-ink sm:text-5xl">
              Fotomu sudah jadi
            </h1>

            <button
              type="button"
              onClick={() =>
                triggerDownload(session.compositeDownloadUrl, `photobox-${session.code}.png`)
              }
              className="bauhaus-btn mt-6 w-full bg-bauhaus-red px-6 py-4 text-base text-white hover:bg-red-800 sm:text-lg"
            >
              Unduh gabungan PNG
            </button>

            <div className="mt-6">
              <p className="text-base font-bold text-bauhaus-ink">Foto satuan</p>
              <div className="mt-3 flex flex-wrap gap-3">
                {session.photos.map((photo) => (
                  <button
                    key={photo.index}
                    type="button"
                    onClick={() =>
                      triggerDownload(
                        photo.downloadUrl,
                        `photobox-${session.code}-foto-${photo.index}.png`,
                      )
                    }
                    className="bauhaus-btn bg-bauhaus-white px-5 py-2.5 text-sm text-bauhaus-ink hover:bg-bauhaus-surface sm:text-base"
                  >
                    Foto {photo.index}
                  </button>
                ))}
              </div>
            </div>

            {/* Yellow shareable link box */}
            <div className="mt-7 border-2 border-bauhaus-ink bg-bauhaus-yellow p-5 sm:p-6">
              <p className="text-base font-bold text-bauhaus-ink">
                Link foto, aktif sampai {formatDateLongID(session.expiresAt)}
              </p>
              <p className="mt-3 break-all text-base font-medium text-bauhaus-ink sm:text-lg">
                {formatDisplayUrl(session.linkPath)}
              </p>
              <button
                type="button"
                onClick={() => void handleCopy()}
                className="bauhaus-btn mt-4 w-full bg-bauhaus-ink px-6 py-3.5 text-base text-white hover:bg-black"
              >
                {copied ? 'Link tersalin!' : 'Salin link'}
              </button>
              <p className="mt-3 text-sm text-bauhaus-ink">
                Siapa pun yang punya link ini bisa melihat fotomu.
              </p>
            </div>

            <div className="mt-5 flex flex-wrap gap-3">
              <Link
                to={session.linkPath}
                className="bauhaus-btn flex-1 bg-bauhaus-white px-5 py-3 text-center text-sm text-bauhaus-ink hover:bg-bauhaus-surface"
              >
                Buka halaman link
              </Link>
              <Link
                to="/"
                className="bauhaus-btn flex-1 bg-bauhaus-white px-5 py-3 text-center text-sm text-bauhaus-ink hover:bg-bauhaus-surface"
              >
                Buat foto baru
              </Link>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
