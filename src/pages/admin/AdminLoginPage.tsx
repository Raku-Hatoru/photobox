import { useState, type FormEvent } from 'react';
import { Logo } from '../../components/Logo';
import { loginAdmin } from '../../lib/api';

interface AdminLoginPageProps {
  basePath: string;
  onLoginSuccess: () => void;
}

export function AdminLoginPage({ basePath, onLoginSuccess }: AdminLoginPageProps) {
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!password.trim()) {
      setError('Kata sandi wajib diisi.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await loginAdmin(password);
      onLoginSuccess();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Kata sandi salah.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="grid min-h-screen grid-cols-1 lg:grid-cols-2">
      {/* Left Bauhaus geometric blue panel (Screen 9) */}
      <div className="flex min-h-[260px] items-center justify-center bg-bauhaus-blue p-10 lg:min-h-screen">
        <div className="flex items-center gap-0" aria-hidden="true">
          <span className="h-36 w-36 rounded-full bg-bauhaus-yellow sm:h-52 sm:w-52 lg:h-64 lg:w-64" />
          <span className="h-28 w-28 bg-white sm:h-36 sm:w-36 lg:h-44 lg:w-44" />
        </div>
      </div>

      {/* Right login form panel */}
      <div className="flex items-center justify-center bg-bauhaus-bg px-6 py-12 sm:px-12 lg:px-16">
        <div className="w-full max-w-[480px]">
          <Logo size="md" />
          <h1 className="mt-5 text-4xl font-extrabold tracking-tight text-bauhaus-ink sm:text-5xl">
            Masuk sebagai admin
          </h1>

          <form onSubmit={(e) => void handleSubmit(e)} className="mt-8 space-y-5">
            <div>
              <label htmlFor="admin-password" className="mb-2 block text-base font-bold text-bauhaus-ink">
                Kata sandi
              </label>
              <input
                id="admin-password"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Kata sandi admin"
                className="w-full border-2 border-bauhaus-ink bg-bauhaus-white px-4 py-3.5 text-base text-bauhaus-ink placeholder:text-bauhaus-ink/50"
              />
            </div>

            {error && (
              <div className="border-2 border-bauhaus-ink bg-bauhaus-red px-4 py-3 text-sm font-bold text-white">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="bauhaus-btn w-full bg-bauhaus-red px-6 py-4 text-base text-white hover:bg-red-800 sm:text-lg"
            >
              {submitting ? 'Memeriksa...' : 'Masuk'}
            </button>
          </form>

          <p className="mt-5 text-sm text-bauhaus-ink/85 sm:text-base">
            Alamat halaman ini: {basePath}. Jangan dibagikan.
          </p>
        </div>
      </div>
    </div>
  );
}
