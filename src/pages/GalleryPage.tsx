import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Header } from '../components/Header';
import { TemplatePreview } from '../components/TemplatePreview';
import { fetchPublicTags, fetchPublicTemplates } from '../lib/api';
import { clearSessionDraft, loadSessionDraft } from '../lib/draftStore';
import type { SessionDraft, Tag, Template } from '../types';

export function GalleryPage() {
  const navigate = useNavigate();
  const [tags, setTags] = useState<Tag[]>([]);
  const [templates, setTemplates] = useState<Template[]>([]);
  const [activeTag, setActiveTag] = useState<string>('semua');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [draft, setDraft] = useState<SessionDraft | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void loadSessionDraft().then((saved) => {
      if (saved && Object.keys(saved.photos || {}).length > 0) {
        setDraft(saved);
      }
    });
  }, []);

  useEffect(() => {
    void fetchPublicTags()
      .then((list) => setTags(list))
      .catch(() => {
        // non-blocking
      });
  }, []);

  const loadTemplates = useCallback(async (tag: string, q: string) => {
    setLoading(true);
    setError(null);
    try {
      const list = await fetchPublicTemplates({ tag, q });
      setTemplates(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat daftar template.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadTemplates(activeTag, searchQuery);
    }, 120);
    return () => window.clearTimeout(timer);
  }, [activeTag, searchQuery, loadTemplates]);

  const handleDiscardDraft = async () => {
    await clearSessionDraft();
    setDraft(null);
  };

  const filledCount = draft ? Object.keys(draft.photos || {}).length : 0;

  return (
    <div className="min-h-screen bg-bauhaus-bg">
      <Header variant="steps" activeStep={1} />

      <main className="mx-auto w-full max-w-[1380px] px-4 py-7 sm:px-8 sm:py-9">
        {/* Resumable unfinished session banner (Screen 1) */}
        {draft && filledCount > 0 && (
          <div className="mb-7 flex flex-wrap items-center justify-between gap-4 border-2 border-bauhaus-ink bg-bauhaus-yellow px-5 py-4">
            <p className="text-sm font-bold text-bauhaus-ink sm:text-base">
              Sesi {draft.templateName} belum selesai, {filledCount} dari{' '}
              {draft.templateSlotCount} foto terisi.
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => navigate(`/sesi/${draft.templateId}?resume=1`)}
                className="bauhaus-btn bg-bauhaus-ink px-5 py-2 text-sm text-white hover:bg-black"
              >
                Lanjutkan sesi
              </button>
              <button
                type="button"
                onClick={handleDiscardDraft}
                className="bauhaus-btn bg-bauhaus-white px-5 py-2 text-sm text-bauhaus-ink hover:bg-bauhaus-surface"
              >
                Buang
              </button>
            </div>
          </div>
        )}

        <h1 className="text-4xl font-extrabold tracking-tight text-bauhaus-ink sm:text-5xl">
          Pilih template fotomu
        </h1>

        {/* Filter tags + search */}
        <div className="mt-6 flex flex-wrap items-end gap-3 sm:gap-4">
          <div className="flex flex-wrap items-center gap-2.5 sm:gap-3" role="group" aria-label="Filter tag template">
            <button
              type="button"
              onClick={() => setActiveTag('semua')}
              className={`bauhaus-btn px-5 py-2.5 text-sm sm:text-base ${
                activeTag === 'semua'
                  ? 'bg-bauhaus-ink text-white'
                  : 'bg-bauhaus-white text-bauhaus-ink hover:bg-bauhaus-surface'
              }`}
            >
              Semua
            </button>
            {tags.map((tag) => {
              const selected = activeTag === tag.slug;
              return (
                <button
                  key={tag.id}
                  type="button"
                  onClick={() => setActiveTag(tag.slug)}
                  className={`bauhaus-btn px-5 py-2.5 text-sm sm:text-base ${
                    selected
                      ? 'bg-bauhaus-ink text-white'
                      : 'bg-bauhaus-white text-bauhaus-ink hover:bg-bauhaus-surface'
                  }`}
                >
                  {tag.name}
                </button>
              );
            })}
          </div>

          <div className="flex w-full flex-col sm:w-auto sm:min-w-[240px]">
            <label htmlFor="search-template" className="mb-1.5 text-sm font-bold text-bauhaus-ink">
              Cari template
            </label>
            <input
              id="search-template"
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Nama atau tag"
              className="border-2 border-bauhaus-ink bg-bauhaus-white px-4 py-2.5 text-sm text-bauhaus-ink placeholder:text-bauhaus-ink/50 sm:text-base"
            />
          </div>
        </div>

        {error && (
          <div className="mt-8 border-2 border-bauhaus-ink bg-bauhaus-red p-4 font-bold text-white">
            {error}
          </div>
        )}

        {/* Template cards grid */}
        {loading ? (
          <div className="mt-8 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {[1, 2, 3, 4].map((i) => (
              <div
                key={i}
                className="h-80 animate-pulse border-2 border-bauhaus-ink bg-bauhaus-surface"
              />
            ))}
          </div>
        ) : templates.length === 0 ? (
          <div className="mt-8 border-2 border-bauhaus-ink bg-bauhaus-white p-8 text-center">
            <p className="text-lg font-bold text-bauhaus-ink">
              Tidak ada template yang cocok dengan pencarianmu.
            </p>
            <button
              type="button"
              onClick={() => {
                setActiveTag('semua');
                setSearchQuery('');
              }}
              className="bauhaus-btn mt-4 bg-bauhaus-ink px-5 py-2.5 text-sm text-white"
            >
              Tampilkan semua template
            </button>
          </div>
        ) : (
          <div className="mt-8 grid grid-cols-1 items-start gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {templates.map((template) => (
              <article
                key={template.id}
                className="flex flex-col border-2 border-bauhaus-ink bg-bauhaus-white"
              >
                <Link to={`/sesi/${template.id}`} className="block p-0">
                  <TemplatePreview template={template} mode="gallery" />
                </Link>
                <div className="flex items-center justify-between gap-3 border-t-2 border-bauhaus-ink bg-bauhaus-white px-4 py-3.5">
                  <div className="min-w-0">
                    <h2 className="truncate text-base font-bold text-bauhaus-ink sm:text-lg">
                      {template.name}
                    </h2>
                    <p className="text-sm text-bauhaus-ink/80">{template.slots.length} foto</p>
                  </div>
                  <Link
                    to={`/sesi/${template.id}`}
                    className="bauhaus-btn shrink-0 bg-bauhaus-white px-4 py-2 text-sm text-bauhaus-ink hover:bg-bauhaus-ink hover:text-white"
                  >
                    Pakai
                  </Link>
                </div>
              </article>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
