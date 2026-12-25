import { X } from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Header } from '../../components/Header';
import {
  createAdminTag,
  deleteAdminTag,
  fetchAdminTags,
  fetchAdminTemplates,
} from '../../lib/api';
import type { Tag, Template } from '../../types';

interface AdminTemplatesPageProps {
  basePath: string;
  onLogout: () => void;
}

export function AdminTemplatesPage({ basePath, onLogout }: AdminTemplatesPageProps) {
  const [templates, setTemplates] = useState<Template[]>([]);
  const [tags, setTags] = useState<Tag[]>([]);
  const [newTagName, setNewTagName] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tagError, setTagError] = useState<string | null>(null);
  const [submittingTag, setSubmittingTag] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [tplList, tagList] = await Promise.all([fetchAdminTemplates(), fetchAdminTags()]);
      setTemplates(tplList);
      setTags(tagList);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat data template.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleAddTag = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = newTagName.trim();
    if (!trimmed) {
      setTagError('Nama tag wajib diisi.');
      return;
    }
    setSubmittingTag(true);
    setTagError(null);
    try {
      const created = await createAdminTag(trimmed);
      setTags((prev) => [...prev, created]);
      setNewTagName('');
    } catch (err) {
      setTagError(err instanceof Error ? err.message : 'Gagal menambahkan tag.');
    } finally {
      setSubmittingTag(false);
    }
  };

  const handleDeleteTag = async (tag: Tag) => {
    setTagError(null);
    try {
      await deleteAdminTag(tag.id);
      setTags((prev) => prev.filter((t) => t.id !== tag.id));
    } catch (err) {
      setTagError(err instanceof Error ? err.message : 'Gagal menghapus tag.');
    }
  };

  const isGraphicTemplate = (tpl: Template) =>
    !tpl.backgroundFilename.startsWith('seed-') ||
    tpl.backgroundFilename.includes('koran') ||
    tpl.backgroundFilename.includes('story');

  const getOverlayTextColor = (tpl: Template) => {
    const fn = tpl.backgroundFilename.toLowerCase();
    if (fn.includes('polaroid') || fn.includes('wedding') || fn.includes('ulang')) {
      return 'text-white';
    }
    return 'text-bauhaus-ink';
  };

  return (
    <div className="min-h-screen bg-bauhaus-bg">
      <Header variant="admin" basePath={basePath} activeTab="template" onLogout={onLogout} />

      <main className="mx-auto w-full max-w-[1380px] px-4 py-8 sm:px-8 sm:py-10">
        {error && (
          <div className="mb-6 border-2 border-bauhaus-ink bg-bauhaus-red px-4 py-3 text-sm font-bold text-white">
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 items-start gap-10 lg:grid-cols-[minmax(0,1.45fr)_minmax(280px,380px)] lg:gap-12">
          {/* Left column: Templates grid (Screen 11) */}
          <section>
            <div className="flex flex-wrap items-center justify-between gap-4">
              <h1 className="text-4xl font-extrabold tracking-tight text-bauhaus-ink sm:text-5xl">
                Template
              </h1>
              <Link
                to={`${basePath}/template/baru`}
                className="bauhaus-btn bg-bauhaus-red px-5 py-3 text-sm text-white hover:bg-red-800 sm:text-base"
              >
                Buat template
              </Link>
            </div>

            {loading ? (
              <div className="mt-6 grid grid-cols-1 gap-5 sm:grid-cols-2">
                {[1, 2, 3].map((i) => (
                  <div
                    key={i}
                    className="h-64 animate-pulse border-2 border-bauhaus-ink bg-bauhaus-surface"
                  />
                ))}
              </div>
            ) : templates.length === 0 ? (
              <div className="mt-6 border-2 border-bauhaus-ink bg-bauhaus-white p-8 text-center">
                <p className="text-base font-bold text-bauhaus-ink">
                  Belum ada template. Klik Buat template untuk mulai.
                </p>
              </div>
            ) : (
              <div className="mt-6 grid grid-cols-1 gap-5 sm:grid-cols-2">
                {templates.map((tpl) => {
                  const isWide = tpl.width > tpl.height;
                  return (
                    <article
                      key={tpl.id}
                      className={`flex flex-col border-2 border-bauhaus-ink bg-bauhaus-white ${
                        isWide ? 'sm:col-span-2' : ''
                      }`}
                    >
                      <div className="relative flex h-56 items-center justify-center overflow-hidden bg-bauhaus-surface">
                        <img
                          src={tpl.backgroundUrl}
                          alt={tpl.name}
                          className={`h-full w-full object-cover ${
                            isGraphicTemplate(tpl) ? 'object-top' : 'object-center'
                          }`}
                        />
                        {isGraphicTemplate(tpl) ? (
                          <div className="absolute bottom-3 left-3 border-2 border-bauhaus-ink bg-bauhaus-white px-3 py-1">
                            <span className="text-sm font-extrabold text-bauhaus-ink">
                              {tpl.name}
                            </span>
                          </div>
                        ) : (
                          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2.5 bg-black/5 px-4 text-center">
                            <span className="h-11 w-11 rounded-full bg-white" />
                            <span
                              className={`text-lg font-extrabold drop-shadow-sm ${getOverlayTextColor(tpl)}`}
                            >
                              {tpl.name}
                            </span>
                          </div>
                        )}
                      </div>
                      <div className="flex items-center justify-between gap-3 border-t-2 border-bauhaus-ink bg-bauhaus-white px-4 py-3.5">
                        <div className="flex items-center gap-2.5">
                          <span className="text-base font-bold text-bauhaus-ink">
                            {tpl.status === 'active' ? 'Aktif' : 'Draft'}
                          </span>
                          <span className="text-xs text-bauhaus-ink/70">
                            {tpl.slots.length} slot
                          </span>
                        </div>
                        <Link
                          to={`${basePath}/template/${tpl.id}`}
                          className="bauhaus-btn bg-bauhaus-white px-5 py-2 text-sm text-bauhaus-ink hover:bg-bauhaus-ink hover:text-white"
                        >
                          Edit
                        </Link>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>

          {/* Right column: Tags manager (Screen 11) */}
          <aside>
            <h2 className="text-3xl font-extrabold tracking-tight text-bauhaus-ink sm:text-4xl">
              Tag
            </h2>

            <div className="mt-5 flex flex-wrap gap-2.5">
              {tags.length === 0 ? (
                <p className="text-sm text-bauhaus-ink/70">Belum ada tag.</p>
              ) : (
                tags.map((tag) => (
                  <span
                    key={tag.id}
                    className="inline-flex items-center gap-1.5 border-2 border-bauhaus-ink bg-bauhaus-white px-3.5 py-2 text-sm font-bold text-bauhaus-ink"
                  >
                    <span>{tag.name}</span>
                    <button
                      type="button"
                      onClick={() => void handleDeleteTag(tag)}
                      title={`Hapus tag ${tag.name}`}
                      aria-label={`Hapus tag ${tag.name}`}
                      className="text-bauhaus-ink/60 hover:text-bauhaus-red"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </span>
                ))
              )}
            </div>

            <form onSubmit={(e) => void handleAddTag(e)} className="mt-6 space-y-3">
              <div>
                <label htmlFor="new-tag-input" className="mb-1.5 block text-sm font-bold text-bauhaus-ink">
                  Tag baru
                </label>
                <input
                  id="new-tag-input"
                  type="text"
                  value={newTagName}
                  onChange={(e) => setNewTagName(e.target.value)}
                  placeholder="Contoh: Natal"
                  className="w-full border-2 border-bauhaus-ink bg-bauhaus-white px-4 py-3 text-base text-bauhaus-ink placeholder:text-bauhaus-ink/50"
                />
              </div>

              {tagError && (
                <p className="text-sm font-bold text-bauhaus-red">{tagError}</p>
              )}

              <button
                type="submit"
                disabled={submittingTag}
                className="bauhaus-btn w-full bg-bauhaus-ink px-6 py-3.5 text-base text-white hover:bg-black"
              >
                {submittingTag ? 'Menambahkan...' : 'Tambah tag'}
              </button>
            </form>
          </aside>
        </div>
      </main>
    </div>
  );
}
