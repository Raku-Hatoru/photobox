import { Link } from 'react-router-dom';
import { Header } from '../components/Header';

export function NotFoundPage() {
  return (
    <div className="min-h-screen bg-bauhaus-bg">
      <Header variant="share" />
      <main className="mx-auto flex max-w-xl flex-col items-center px-4 py-20 text-center">
        <div className="flex items-center gap-4" aria-hidden="true">
          <span className="h-24 w-24 rounded-full bg-bauhaus-yellow border-2 border-bauhaus-ink sm:h-32 sm:w-32" />
          <span className="h-24 w-24 bg-bauhaus-ink sm:h-32 sm:w-32" />
        </div>
        <h1 className="mt-8 text-4xl font-extrabold text-bauhaus-ink sm:text-5xl">
          Halaman tidak ditemukan
        </h1>
        <p className="mt-4 text-base text-bauhaus-ink/80 sm:text-lg">
          Alamat yang kamu buka tidak tersedia.
        </p>
        <Link
          to="/"
          className="bauhaus-btn mt-7 bg-bauhaus-ink px-7 py-3.5 text-sm text-white hover:bg-black sm:text-base"
        >
          Kembali ke galeri
        </Link>
      </main>
    </div>
  );
}
