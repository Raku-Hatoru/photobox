import { useCallback, useEffect, useRef, useState, type ChangeEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { AdminTemplateCanvas } from '../../components/AdminTemplateCanvas';
import { ConfirmModal } from '../../components/ConfirmModal';
import { Header } from '../../components/Header';
import {
  createAdminTemplate,
  deleteAdminTemplate,
  fetchAdminTags,
  fetchAdminTemplate,
  updateAdminTemplate,
  uploadTemplateBackground,
} from '../../lib/api';
import type { Tag, TemplateSlot } from '../../types';

interface AdminTemplateEditorPageProps {
  basePath: string;
  onLogout: () => void;
}

export function AdminTemplateEditorPage({ basePath, onLogout }: AdminTemplateEditorPageProps) {
  const { id } = useParams();
  const isNew = !id || id === 'baru';
  const navigate = useNavigate();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [loading, setLoading] = useState(!isNew);
  const [name, setName] = useState('');
  const [backgroundFilename, setBackgroundFilename] = useState('');
  const [backgroundUrl, setBackgroundUrl] = useState<string | null>(null);
  const [width, setWidth] = useState(1200);
  const [height, setHeight] = useState(2000);
  const [slots, setSlots] = useState<TemplateSlot[]>([
    { id: 'slot-1', label: 'Slot 1', x: 120, y: 120, width: 960, height: 540 },
  ]);
  const [selectedSlotId, setSelectedSlotId] = useState<string | null>('slot-1');
  const [draftFields, setDraftFields] = useState<Record<'x' | 'y' | 'width' | 'height', string>>({
    x: '120',
    y: '120',
    width: '960',
    height: '540',
  });
  const [allTags, setAllTags] = useState<Tag[]>([]);
  const [selectedTagIds, setSelectedTagIds] = useState<number[]>([]);

  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void fetchAdminTags()
      .then((list) => {
        if (!cancelled) setAllTags(list);
      })
      .catch(() => {
        // ignore
      });

    if (isNew) {
      setLoading(false);
      return () => {
        cancelled = true;
      };
    }

    const numericId = Number.parseInt(id || '', 10);
    if (!Number.isInteger(numericId) || numericId <= 0) {
      setError('ID template tidak valid.');
      setLoading(false);
      return () => {
        cancelled = true;
      };
    }

    setLoading(true);
    fetchAdminTemplate(numericId)
      .then((tpl) => {
        if (cancelled) return;
        setName(tpl.name);
        setBackgroundFilename(tpl.backgroundFilename);
        setBackgroundUrl(tpl.backgroundUrl);
        setWidth(tpl.width);
        setHeight(tpl.height);
        setSlots(tpl.slots);
        setSelectedSlotId(tpl.slots[0]?.id ?? null);
        setSelectedTagIds(tpl.tags.map((t) => t.id));
        setLoading(false);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : 'Gagal memuat template.');
        setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [id, isNew]);

  const handleDeleteSlot = useCallback(() => {
    if (!selectedSlotId) return;
    setSlots((prev) => {
      const remaining = prev
        .filter((s) => s.id !== selectedSlotId)
        .map((s, idx) => ({ ...s, label: `Slot ${idx + 1}` }));
      setSelectedSlotId(remaining[0]?.id ?? null);
      return remaining;
    });
  }, [selectedSlotId]);

  // Allow Delete/Backspace keyboard shortcut to remove selected slot when not typing in an input
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
      if ((e.key === 'Delete' || e.key === 'Backspace') && selectedSlotId) {
        e.preventDefault();
        handleDeleteSlot();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedSlotId, handleDeleteSlot]);

  const handleBackgroundChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setUploading(true);
    setError(null);
    setNotice(null);
    try {
      const uploaded = await uploadTemplateBackground(file);
      setBackgroundFilename(uploaded.filename);
      setBackgroundUrl(uploaded.url);
      setWidth(uploaded.width);
      setHeight(uploaded.height);

      // Clamp existing slots cleanly inside new background dimensions
      setSlots((prev) =>
        prev.map((s) => {
          const nw = Math.max(20, Math.min(uploaded.width, s.width));
          const nh = Math.max(20, Math.min(uploaded.height, s.height));
          const nx = Math.max(0, Math.min(uploaded.width - nw, s.x));
          const ny = Math.max(0, Math.min(uploaded.height - nh, s.y));
          return { ...s, x: nx, y: ny, width: nw, height: nh };
        }),
      );
      setNotice(`Background diunggah (${uploaded.width} x ${uploaded.height} px).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengunggah gambar background.');
    } finally {
      setUploading(false);
    }
  };

  const handleAddSlot = () => {
    const nextIdx = slots.length + 1;
    const defaultW = Math.round(width * 0.65);
    const defaultH = Math.round(Math.min(height * 0.28, defaultW * 0.65));
    const offset = ((nextIdx - 1) * 40) % Math.max(80, Math.round(height * 0.4));
    const newSlot: TemplateSlot = {
      id: `slot-${Date.now()}-${nextIdx}`,
      label: `Slot ${nextIdx}`,
      x: Math.max(0, Math.round((width - defaultW) / 2)),
      y: Math.max(0, Math.min(height - defaultH, 80 + offset)),
      width: Math.max(20, defaultW),
      height: Math.max(20, defaultH),
    };
    setSlots((prev) => [...prev, newSlot]);
    setSelectedSlotId(newSlot.id);
  };

  const updateSelectedSlotField = (field: 'x' | 'y' | 'width' | 'height', rawVal: string) => {
    setDraftFields((prev) => ({ ...prev, [field]: rawVal }));
    if (!selectedSlotId || rawVal.trim() === '') return;
    const num = Number.parseInt(rawVal, 10);
    if (Number.isNaN(num)) return;

    setSlots((prev) =>
      prev.map((slot) => {
        if (slot.id !== selectedSlotId) return slot;
        const next = { ...slot, [field]: num };
        const w = Math.max(20, Math.min(width, next.width));
        const h = Math.max(20, Math.min(height, next.height));
        const x = Math.max(0, Math.min(width - w, next.x));
        const y = Math.max(0, Math.min(height - h, next.y));
        return { ...slot, x, y, width: w, height: h };
      }),
    );
  };

  const syncDraftFieldsFromSlot = useCallback((slot: TemplateSlot | null) => {
    if (!slot) {
      setDraftFields({ x: '', y: '', width: '', height: '' });
      return;
    }
    setDraftFields({
      x: String(slot.x),
      y: String(slot.y),
      width: String(slot.width),
      height: String(slot.height),
    });
  }, []);

  const selectedSlotForSync = slots.find((s) => s.id === selectedSlotId) ?? null;
  useEffect(() => {
    syncDraftFieldsFromSlot(selectedSlotForSync);
  }, [
    selectedSlotId,
    selectedSlotForSync?.x,
    selectedSlotForSync?.y,
    selectedSlotForSync?.width,
    selectedSlotForSync?.height,
    syncDraftFieldsFromSlot,
  ]);

  const toggleTag = (tagId: number) => {
    setSelectedTagIds((prev) =>
      prev.includes(tagId) ? prev.filter((item) => item !== tagId) : [...prev, tagId],
    );
  };

  const handleSave = async (status: 'draft' | 'active') => {
    setError(null);
    setNotice(null);

    if (!name.trim()) {
      setError('Nama template wajib diisi.');
      return;
    }
    if (!backgroundFilename) {
      setError('Silakan unggah gambar background template terlebih dahulu.');
      return;
    }
    if (status === 'active' && slots.length === 0) {
      setError('Tambahkan minimal 1 slot foto sebelum mengaktifkan template.');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        name: name.trim(),
        backgroundFilename,
        slots: slots.map((s, idx) => ({ ...s, label: `Slot ${idx + 1}` })),
        tagIds: selectedTagIds,
        status,
      };
      if (isNew) {
        const created = await createAdminTemplate(payload);
        navigate(`${basePath}/template/${created.id}`, { replace: true });
        setNotice(
          status === 'active'
            ? 'Template berhasil dibuat dan diaktifkan.'
            : 'Template berhasil disimpan sebagai draft.',
        );
      } else {
        const updated = await updateAdminTemplate(Number(id), payload);
        setSlots(updated.slots);
        setNotice(
          status === 'active'
            ? 'Template diperbarui dan aktif di galeri.'
            : 'Template disimpan sebagai draft.',
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan template.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteTemplate = async () => {
    if (isNew || !id) return;
    setDeleting(true);
    setError(null);
    try {
      await deleteAdminTemplate(Number(id));
      navigate(`${basePath}/template`, { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menghapus template.');
      setDeleting(false);
    }
  };

  const selectedSlot = slots.find((s) => s.id === selectedSlotId) ?? null;

  return (
    <div className="min-h-screen bg-bauhaus-bg">
      <Header variant="admin" basePath={basePath} activeTab="template" onLogout={onLogout} />

      <main className="mx-auto w-full max-w-[1380px] px-4 py-7 sm:px-8 sm:py-9">
        {loading ? (
          <div className="h-[540px] animate-pulse border-2 border-bauhaus-ink bg-bauhaus-surface" />
        ) : (
          <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-[minmax(0,1.45fr)_minmax(320px,420px)] lg:gap-10">
            {/* Left: Fabric.js drag-and-drop canvas (Screen 12) */}
            <div>
              <AdminTemplateCanvas
                backgroundUrl={backgroundUrl}
                width={width}
                height={height}
                slots={slots}
                selectedSlotId={selectedSlotId}
                onSelectSlot={setSelectedSlotId}
                onChangeSlots={setSlots}
              />
            </div>

            {/* Right: Properties inspector */}
            <aside className="flex flex-col">
              <div className="flex items-center justify-between gap-3">
                <h1 className="text-3xl font-extrabold tracking-tight text-bauhaus-ink sm:text-4xl">
                  {isNew ? 'Buat template' : 'Edit template'}
                </h1>
                <Link
                  to={`${basePath}/template`}
                  className="text-sm font-bold underline underline-offset-4 hover:text-bauhaus-red"
                >
                  Kembali
                </Link>
              </div>

              {error && (
                <div className="mt-4 border-2 border-bauhaus-ink bg-bauhaus-red px-4 py-2.5 text-sm font-bold text-white">
                  {error}
                </div>
              )}

              {notice && (
                <div className="mt-4 border-2 border-bauhaus-ink bg-bauhaus-yellow px-4 py-2.5 text-sm font-bold text-bauhaus-ink">
                  {notice}
                </div>
              )}

              <div className="mt-5 space-y-4">
                <div>
                  <label htmlFor="tpl-name" className="mb-1.5 block text-sm font-bold text-bauhaus-ink">
                    Nama template
                  </label>
                  <input
                    id="tpl-name"
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Strip klasik"
                    className="w-full border-2 border-bauhaus-ink bg-bauhaus-white px-4 py-2.5 text-base text-bauhaus-ink placeholder:text-bauhaus-ink/45"
                  />
                </div>

                <div>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="hidden"
                    onChange={(e) => void handleBackgroundChange(e)}
                  />
                  <button
                    type="button"
                    disabled={uploading}
                    onClick={() => fileInputRef.current?.click()}
                    className="bauhaus-btn w-full bg-bauhaus-white px-5 py-3 text-sm text-bauhaus-ink hover:bg-bauhaus-surface sm:text-base"
                  >
                    {uploading ? 'Mengunggah background...' : 'Unggah background'}
                  </button>
                  <p className="mt-2 text-sm text-bauhaus-ink/85">
                    Ukuran output {width} x {height} px, mengikuti background.
                  </p>
                </div>

                <div className="flex flex-wrap gap-3 pt-1">
                  <button
                    type="button"
                    onClick={handleAddSlot}
                    className="bauhaus-btn bg-bauhaus-blue px-5 py-2.5 text-sm text-white hover:brightness-90 sm:text-base"
                  >
                    Tambah slot
                  </button>
                  <button
                    type="button"
                    disabled={!selectedSlot}
                    onClick={handleDeleteSlot}
                    className="bauhaus-btn bg-bauhaus-white px-5 py-2.5 text-sm text-bauhaus-ink hover:bg-bauhaus-surface sm:text-base"
                  >
                    Hapus slot
                  </button>
                </div>

                {/* Slot coordinate inputs (two-way synced with Fabric.js canvas) */}
                <div className="grid grid-cols-2 gap-3.5 pt-1">
                  <div>
                    <label htmlFor="slot-x" className="mb-1 block text-sm font-bold text-bauhaus-ink">
                      X
                    </label>
                    <input
                      id="slot-x"
                      type="number"
                      disabled={!selectedSlot}
                      value={selectedSlot ? draftFields.x : ''}
                      onChange={(e) => updateSelectedSlotField('x', e.target.value)}
                      onBlur={() => syncDraftFieldsFromSlot(selectedSlot)}
                      className="w-full border-2 border-bauhaus-ink bg-bauhaus-white px-3.5 py-2.5 text-base text-bauhaus-ink disabled:bg-bauhaus-surface"
                    />
                  </div>
                  <div>
                    <label htmlFor="slot-y" className="mb-1 block text-sm font-bold text-bauhaus-ink">
                      Y
                    </label>
                    <input
                      id="slot-y"
                      type="number"
                      disabled={!selectedSlot}
                      value={selectedSlot ? draftFields.y : ''}
                      onChange={(e) => updateSelectedSlotField('y', e.target.value)}
                      onBlur={() => syncDraftFieldsFromSlot(selectedSlot)}
                      className="w-full border-2 border-bauhaus-ink bg-bauhaus-white px-3.5 py-2.5 text-base text-bauhaus-ink disabled:bg-bauhaus-surface"
                    />
                  </div>
                  <div>
                    <label htmlFor="slot-w" className="mb-1 block text-sm font-bold text-bauhaus-ink">
                      Lebar
                    </label>
                    <input
                      id="slot-w"
                      type="number"
                      disabled={!selectedSlot}
                      value={selectedSlot ? draftFields.width : ''}
                      onChange={(e) => updateSelectedSlotField('width', e.target.value)}
                      onBlur={() => syncDraftFieldsFromSlot(selectedSlot)}
                      className="w-full border-2 border-bauhaus-ink bg-bauhaus-white px-3.5 py-2.5 text-base text-bauhaus-ink disabled:bg-bauhaus-surface"
                    />
                  </div>
                  <div>
                    <label htmlFor="slot-h" className="mb-1 block text-sm font-bold text-bauhaus-ink">
                      Tinggi
                    </label>
                    <input
                      id="slot-h"
                      type="number"
                      disabled={!selectedSlot}
                      value={selectedSlot ? draftFields.height : ''}
                      onChange={(e) => updateSelectedSlotField('height', e.target.value)}
                      onBlur={() => syncDraftFieldsFromSlot(selectedSlot)}
                      className="w-full border-2 border-bauhaus-ink bg-bauhaus-white px-3.5 py-2.5 text-base text-bauhaus-ink disabled:bg-bauhaus-surface"
                    />
                  </div>
                </div>

                {/* Tag selection */}
                <div>
                  <p className="mb-1.5 text-sm font-bold text-bauhaus-ink">Tag</p>
                  {allTags.length === 0 ? (
                    <p className="border-2 border-bauhaus-ink bg-bauhaus-white px-3.5 py-2.5 text-sm text-bauhaus-ink/60">
                      Belum ada tag. Tambahkan di halaman Template.
                    </p>
                  ) : (
                    <div className="flex flex-wrap gap-2 border-2 border-bauhaus-ink bg-bauhaus-white p-2.5">
                      {allTags.map((tag) => {
                        const active = selectedTagIds.includes(tag.id);
                        return (
                          <button
                            key={tag.id}
                            type="button"
                            onClick={() => toggleTag(tag.id)}
                            className={`border-2 border-bauhaus-ink px-3 py-1 text-sm font-bold transition-colors ${
                              active
                                ? 'bg-bauhaus-ink text-white'
                                : 'bg-bauhaus-bg text-bauhaus-ink hover:bg-bauhaus-surface'
                            }`}
                          >
                            {tag.name}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Action buttons (Screen 12) */}
                <div className="flex flex-wrap gap-3 pt-2">
                  <button
                    type="button"
                    disabled={saving || uploading}
                    onClick={() => void handleSave('draft')}
                    className="bauhaus-btn flex-1 bg-bauhaus-white px-5 py-3 text-sm text-bauhaus-ink hover:bg-bauhaus-surface sm:text-base"
                  >
                    Simpan draft
                  </button>
                  <button
                    type="button"
                    disabled={saving || uploading}
                    onClick={() => void handleSave('active')}
                    className="bauhaus-btn flex-1 bg-bauhaus-red px-5 py-3 text-sm text-white hover:bg-red-800 sm:text-base"
                  >
                    Aktifkan
                  </button>
                </div>

                {!isNew && (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteOpen(true)}
                    className="pt-1 text-left text-sm font-bold text-bauhaus-red underline underline-offset-4 hover:text-red-800"
                  >
                    Hapus template ini
                  </button>
                )}
              </div>
            </aside>
          </div>
        )}
      </main>

      <ConfirmModal
        open={confirmDeleteOpen}
        title="Hapus template?"
        description={`Template "${name}" akan dihapus dari galeri. Sesi foto lama yang pernah memakai template ini tetap aman dan tidak ikut terhapus.`}
        confirmLabel="Ya, hapus template"
        loading={deleting}
        onConfirm={() => void handleDeleteTemplate()}
        onCancel={() => setConfirmDeleteOpen(false)}
      />
    </div>
  );
}
