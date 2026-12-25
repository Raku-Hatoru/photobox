import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Header } from '../components/Header';
import { fetchPublicSession } from '../lib/api';
import { formatDateLongID, formatTimeID, triggerDownload } from '../lib/format';
import type { PublicSessionActive } from '../types';

export function ShareLinkPage() {
  const { code } = useParams();
  const [session, setSession] = useState<PublicSessionActive | null>(null);
  const [state, setState] = useState<'loading' | 'active' | 'inactive' | 'not_found'>('loading');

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

  if (state === 'loading') {
    return (
      <div className="min-h-screen bg-bauhaus-bg">
        <Header variant="share" />
        <main className="mx-auto max-w-[1380px] px-4 py-12 sm:px-8">
          <div className="h-96 animate-pulse border-2 border-bauhaus-ink bg-bauhaus-surface" />
        </main>
      </div>
    );
  }

  /* Screen 8: Link nonaktif */
  if (state === 'inactive' || state === 'not_found' || !session) {
    return (
      <div className="min-h-screen bg-bauhaus-bg">
        <Header variant="share" />
        <main className="mx-auto flex max-w-2xl flex-col items-center px-4 py-20 text-center sm:py-24">
          <div className="flex items-center gap-4" aria-hidden="true">
            <span className="h-28 w-28 rounded-full bg-bauhaus-red sm:h-40 sm:w-40" />
            <span className="h-28 w-28 bg-bauhaus-blue sm:h-40 sm:w-40" />
          </div>
          <h1 className="mt-8 text-4xl font-extrabold tracking-tight text-bauhaus-ink sm:text-5xl">
            {state === 'inactive' ? 'Link ini sudah tidak aktif' : 'Link tidak ditemukan'}
          </h1>
          <p className="mt-4 max-w-md text-base leading-relaxed text-bauhaus-ink/85 sm:text-lg">
            {state === 'inactive'
              ? 'Masa aktif 14 hari sudah lewat. Minta pemilik photobox memperpanjangnya kalau kamu masih butuh foto ini.'
              : 'Alamat link ini tidak ada atau sudah dihapus permanen oleh pemilik photobox.'}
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

  /* Screen 7: Halaman link aktif */
  return (
    <div className="min-h-screen bg-bauhaus-bg">
      <Header variant="share" daysLeft={session.daysLeft} />

      <main className="mx-auto w-full max-w-[1380px] px-4 py-8 sm:px-8 sm:py-10">
        <div className="grid grid-cols-1 items-start gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(340px,480px)] lg:gap-14">
          <div className="flex justify-center">
            <div className="w-full max-w-[400px] border-2 border-bauhaus-ink bg-white">
              <img
                src={session.compositeUrl}
                alt={`Hasil foto ${session.templateName}`}
                className="block h-auto w-full"
              />
            </div>
          </div>

          <div className="flex flex-col pt-1">
            <h1 className="text-4xl font-extrabold leading-tight tracking-tight text-bauhaus-ink sm:text-5xl">
              Foto {formatDateLongID(session.createdAt)}
            </h1>
            <p className="mt-4 text-base text-bauhaus-ink/85 sm:text-lg">
              Dibuat pukul {formatTimeID(session.createdAt)}. Unduh sebelum{' '}
              {formatDateLongID(session.expiresAt)}.
            </p>

            <div className="mt-6 flex flex-col gap-3.5">
              <button
                type="button"
                onClick={() =>
                  triggerDownload(session.compositeDownloadUrl, `photobox-${session.code}.png`)
                }
                className="bauhaus-btn w-full bg-bauhaus-red px-6 py-4 text-base text-white hover:bg-red-800 sm:text-lg"
              >
                Unduh gabungan PNG
              </button>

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
                  className="bauhaus-btn w-full bg-bauhaus-white px-6 py-3.5 text-base text-bauhaus-ink hover:bg-bauhaus-surface"
                >
                  Unduh foto {photo.index}
                </button>
              ))}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
