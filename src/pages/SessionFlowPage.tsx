import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Header } from '../components/Header';
import { SlotPositionEditor } from '../components/SlotPositionEditor';
import { TemplatePreview } from '../components/TemplatePreview';
import { createPhotoSession, fetchPublicTemplate } from '../lib/api';
import { composeTemplatePng, DEFAULT_TRANSFORM } from '../lib/compositor';
import { clearSessionDraft, loadSessionDraft, saveSessionDraft } from '../lib/draftStore';
import type { DraftSlotPhoto, PhotoTransform, SessionDraft, Template } from '../types';

type FlowStep = 'select' | 'camera' | 'camera_error' | 'position';
type CameraErrorKind = 'insecure' | 'unsupported' | 'denied' | 'not_found' | 'in_use' | 'unknown';

const COUNTDOWN_OPTIONS = [
  { value: 0, label: 'Mati' },
  { value: 3, label: '3 detik' },
  { value: 5, label: '5 detik' },
  { value: 10, label: '10 detik' },
];

export function SessionFlowPage() {
  const { templateId } = useParams();
  const navigate = useNavigate();

  const [template, setTemplate] = useState<Template | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [step, setStep] = useState<FlowStep>('select');
  const [photos, setPhotos] = useState<Record<string, DraftSlotPhoto>>({});
  const [selectedSlotId, setSelectedSlotId] = useState<string | null>(null);
  const [countdownSeconds, setCountdownSeconds] = useState<number>(5);

  // Camera state
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const cameraAttemptIdRef = useRef<number>(0);
  const countdownTimerRef = useRef<number | null>(null);
  const captureFnRef = useRef<() => Promise<void>>(async () => {});
  const [cameraReady, setCameraReady] = useState(false);
  const [cameraErrorKind, setCameraErrorKind] = useState<CameraErrorKind>('denied');
  const [countdownLeft, setCountdownLeft] = useState<number | null>(null);
  const [flashActive, setFlashActive] = useState(false);

  // Pending photo being positioned in SlotPositionEditor
  const [pendingPhoto, setPendingPhoto] = useState<DraftSlotPhoto | null>(null);

  // Exporting state
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const exportInFlightRef = useRef(false);

  const stopCamera = useCallback(() => {
    cameraAttemptIdRef.current += 1;
    if (countdownTimerRef.current !== null) {
      window.clearInterval(countdownTimerRef.current);
      countdownTimerRef.current = null;
    }
    setCountdownLeft(null);
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraReady(false);
  }, []);

  // Cleanup camera on unmount
  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, [stopCamera]);

  // Load template + restore draft if matching this template (refresh resilience!)
  useEffect(() => {
    const id = Number.parseInt(templateId || '', 10);
    if (!Number.isInteger(id) || id <= 0) {
      setLoadError('Template tidak valid.');
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setLoadError(null);

    Promise.all([fetchPublicTemplate(id), loadSessionDraft()])
      .then(([tpl, draft]) => {
        if (cancelled) return;
        setTemplate(tpl);

        let restoredPhotos: Record<string, DraftSlotPhoto> = {};
        if (draft && draft.templateId === tpl.id) {
          // Only keep photos for slots that still exist on the template
          const validIds = new Set(tpl.slots.map((s) => s.id));
          for (const [sid, photo] of Object.entries(draft.photos || {})) {
            if (validIds.has(sid) && photo?.blob) {
              restoredPhotos[sid] = photo;
            }
          }
          setCountdownSeconds(
            [0, 3, 5, 10].includes(draft.countdownSeconds) ? draft.countdownSeconds : 5,
          );
        }

        setPhotos(restoredPhotos);
        const firstEmpty = tpl.slots.find((s) => !restoredPhotos[s.id]);
        setSelectedSlotId(firstEmpty?.id ?? tpl.slots[0]?.id ?? null);
        setLoading(false);
      })
      .catch((err) => {
        if (cancelled) return;
        setLoadError(err instanceof Error ? err.message : 'Template tidak ditemukan.');
        setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [templateId]);

  const persistDraft = useCallback(
    async (
      nextTpl: Template,
      nextPhotos: Record<string, DraftSlotPhoto>,
      nextCountdown: number,
    ) => {
      if (Object.keys(nextPhotos).length === 0) return;
      const draft: SessionDraft = {
        id: 'active',
        templateId: nextTpl.id,
        templateName: nextTpl.name,
        templateSlotCount: nextTpl.slots.length,
        countdownSeconds: nextCountdown,
        photos: nextPhotos,
        updatedAt: new Date().toISOString(),
      };
      await saveSessionDraft(draft);
    },
    [],
  );

  const startCamera = useCallback(async () => {
    stopCamera();
    const attemptId = cameraAttemptIdRef.current;
    setCameraReady(false);

    if (!window.isSecureContext && window.location.hostname !== 'localhost' && window.location.hostname !== '127.0.0.1') {
      setCameraErrorKind('insecure');
      setStep('camera_error');
      return;
    }

    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
      setCameraErrorKind('unsupported');
      setStep('camera_error');
      return;
    }

    setStep('camera');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: 'user',
          width: { ideal: 1920 },
          height: { ideal: 1080 },
        },
        audio: false,
      });

      // If user navigated away or clicked back while permission prompt was open, stop tracks immediately
      if (attemptId !== cameraAttemptIdRef.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }

      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      if (attemptId === cameraAttemptIdRef.current) {
        setCameraReady(true);
      }
    } catch (err) {
      if (attemptId !== cameraAttemptIdRef.current) {
        return;
      }
      const name = err && typeof err === 'object' && 'name' in err ? String(err.name) : '';
      if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
        setCameraErrorKind('not_found');
      } else if (name === 'NotReadableError' || name === 'TrackStartError') {
        setCameraErrorKind('in_use');
      } else if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        setCameraErrorKind('denied');
      } else {
        setCameraErrorKind('unknown');
      }
      setStep('camera_error');
    }
  }, [stopCamera]);

  // Attach stream if video element mounted right after step switch
  useEffect(() => {
    if (step === 'camera' && streamRef.current && videoRef.current && !videoRef.current.srcObject) {
      videoRef.current.srcObject = streamRef.current;
      void videoRef.current.play();
    }
  }, [step]);

  const captureFrameNow = useCallback(async () => {
    const video = videoRef.current;
    if (!video || !selectedSlotId || video.videoWidth <= 0 || video.videoHeight <= 0) {
      return;
    }

    setFlashActive(true);
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Mirror horizontally to match selfie webcam preview — no filter or watermark
    ctx.translate(canvas.width, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/png'),
    );

    window.setTimeout(() => setFlashActive(false), 180);
    if (!blob) return;

    const existing = photos[selectedSlotId];
    const nextPending: DraftSlotPhoto = {
      slotId: selectedSlotId,
      blob,
      natWidth: canvas.width,
      natHeight: canvas.height,
      transform: existing?.transform ? { ...existing.transform } : { ...DEFAULT_TRANSFORM },
      capturedAt: new Date().toISOString(),
    };

    // Reset zoom/offset on retake so user frames the new pose cleanly
    nextPending.transform = { ...DEFAULT_TRANSFORM };

    stopCamera();
    setPendingPhoto(nextPending);
    setStep('position');
  }, [photos, selectedSlotId, stopCamera]);

  captureFnRef.current = captureFrameNow;

  const handleStartCapture = () => {
    if (!cameraReady) return;
    if (countdownLeft !== null) {
      // Cancel ongoing countdown
      if (countdownTimerRef.current !== null) {
        window.clearInterval(countdownTimerRef.current);
        countdownTimerRef.current = null;
      }
      setCountdownLeft(null);
      return;
    }

    if (countdownSeconds <= 0) {
      void captureFnRef.current();
      return;
    }

    let remaining = countdownSeconds;
    setCountdownLeft(remaining);
    countdownTimerRef.current = window.setInterval(() => {
      remaining -= 1;
      if (remaining <= 0) {
        if (countdownTimerRef.current !== null) {
          window.clearInterval(countdownTimerRef.current);
          countdownTimerRef.current = null;
        }
        setCountdownLeft(null);
        void captureFnRef.current();
      } else {
        setCountdownLeft(remaining);
      }
    }, 1000);
  };

  const handleConfirmPosition = async (transform: PhotoTransform) => {
    if (!template || !pendingPhoto) return;
    const updatedPhoto: DraftSlotPhoto = { ...pendingPhoto, transform };
    const nextPhotos = { ...photos, [pendingPhoto.slotId]: updatedPhoto };
    setPhotos(nextPhotos);
    setPendingPhoto(null);

    await persistDraft(template, nextPhotos, countdownSeconds);

    // Move selection to the next empty slot automatically
    const nextEmpty = template.slots.find((s) => !nextPhotos[s.id]);
    setSelectedSlotId(nextEmpty?.id ?? pendingPhoto.slotId);
    setStep('select');
  };

  const handleOpenEditPosition = (slotId: string) => {
    const existing = photos[slotId];
    if (!existing) return;
    setSelectedSlotId(slotId);
    setPendingPhoto({ ...existing });
    setStep('position');
  };

  const handleChangeCountdown = async (seconds: number) => {
    setCountdownSeconds(seconds);
    if (template) {
      await persistDraft(template, photos, seconds);
    }
  };

  const handleFinalizeSession = async () => {
    if (!template || exportInFlightRef.current) return;
    const missing = template.slots.some((s) => !photos[s.id]);
    if (missing) {
      setExportError('Harap isi semua slot foto terlebih dahulu.');
      return;
    }

    exportInFlightRef.current = true;
    setExporting(true);
    setExportError(null);

    try {
      // Client-side compositing via Fabric.js at exact template resolution
      const compositeBlob = await composeTemplatePng(template, photos);
      const individualBlobs = template.slots.map((slot) => photos[slot.id].blob);
      const slotMeta = template.slots.map((slot, idx) => ({
        label: `Foto ${idx + 1}`,
        slotId: slot.id,
      }));

      // Auto-retry briefly if server detects same-second timestamp collision (409)
      let created = null;
      let lastErr: unknown = null;
      for (let attempt = 0; attempt < 3; attempt += 1) {
        try {
          created = await createPhotoSession({
            templateId: template.id,
            composite: compositeBlob,
            photos: individualBlobs,
            slotMeta,
          });
          break;
        } catch (err) {
          lastErr = err;
          const status = err && typeof err === 'object' && 'status' in err ? Number(err.status) : 0;
          if (status === 409 && attempt < 2) {
            await new Promise((resolve) => window.setTimeout(resolve, 1100));
            continue;
          }
          throw err;
        }
      }

      if (!created) {
        throw lastErr instanceof Error ? lastErr : new Error('Gagal membuat link sesi.');
      }

      await clearSessionDraft();
      navigate(`/unduh/${created.code}`, { replace: true });
    } catch (err) {
      setExportError(
        err instanceof Error
          ? err.message
          : 'Gagal menggabungkan atau mengunggah hasil foto. Silakan coba lagi.',
      );
      setExporting(false);
      exportInFlightRef.current = false;
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-bauhaus-bg">
        <Header variant="steps" activeStep={2} />
        <main className="mx-auto max-w-[1380px] px-4 py-12 sm:px-8">
          <div className="h-96 animate-pulse border-2 border-bauhaus-ink bg-bauhaus-surface" />
        </main>
      </div>
    );
  }

  if (loadError || !template) {
    return (
      <div className="min-h-screen bg-bauhaus-bg">
        <Header variant="steps" activeStep={1} />
        <main className="mx-auto max-w-[680px] px-4 py-16 text-center sm:px-8">
          <h1 className="text-3xl font-extrabold text-bauhaus-ink">
            Template tidak ditemukan
          </h1>
          <p className="mt-3 text-base text-bauhaus-ink/80">
            {loadError || 'Template mungkin sudah dihapus atau belum aktif.'}
          </p>
          <Link
            to="/"
            className="bauhaus-btn mt-6 inline-block bg-bauhaus-ink px-6 py-3 text-sm text-white"
          >
            Kembali ke galeri
          </Link>
        </main>
      </div>
    );
  }

  const selectedSlotIndex = Math.max(
    0,
    template.slots.findIndex((s) => s.id === selectedSlotId),
  );
  const selectedSlot = template.slots[selectedSlotIndex] ?? template.slots[0];
  const filledCount = template.slots.filter((s) => Boolean(photos[s.id])).length;
  const allFilled = filledCount === template.slots.length;
  const selectedIsFilled = Boolean(selectedSlot && photos[selectedSlot.id]);

  return (
    <div className="min-h-screen bg-bauhaus-bg">
      <Header variant="steps" activeStep={2} />

      <main className="mx-auto w-full max-w-[1380px] px-4 py-8 sm:px-8 sm:py-10">
        {/* Step 2A: Pilih slot (Screen 2) */}
        {step === 'select' && (
          <div className="grid grid-cols-1 items-start gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(340px,460px)] lg:gap-14">
            <div className="flex justify-center">
              <div className="w-full max-w-[400px] border-2 border-bauhaus-ink bg-white">
                <TemplatePreview
                  template={template}
                  mode="slots"
                  photos={photos}
                  selectedSlotId={selectedSlot?.id ?? null}
                  onSelectSlot={(sid) => setSelectedSlotId(sid)}
                  showTitleFooter
                />
              </div>
            </div>

            <div className="flex flex-col pt-2">
              <h1 className="text-4xl font-extrabold leading-tight tracking-tight text-bauhaus-ink sm:text-5xl">
                {allFilled ? 'Semua foto sudah siap' : 'Mau isi foto yang mana dulu?'}
              </h1>
              <p className="mt-4 text-base text-bauhaus-ink/85 sm:text-lg">
                {allFilled
                  ? 'Klik satu slot kalau mau mengatur posisi atau foto ulang. Kalau sudah pas, lanjut ke unduh.'
                  : 'Klik satu slot di template. Kamera menyala setelah kamu memilih.'}
              </p>

              {filledCount > 0 && (
                <p className="mt-3 text-sm font-bold text-bauhaus-ink">
                  Progres: {filledCount} dari {template.slots.length} foto terisi
                </p>
              )}

              {exportError && (
                <div className="mt-5 border-2 border-bauhaus-ink bg-bauhaus-red px-4 py-3 text-sm font-bold text-white">
                  {exportError}
                </div>
              )}

              <div className="mt-7 flex flex-col gap-3.5">
                {allFilled ? (
                  <>
                    <button
                      type="button"
                      onClick={handleFinalizeSession}
                      disabled={exporting}
                      className="bauhaus-btn w-full bg-bauhaus-red px-6 py-4 text-base text-white hover:bg-red-800 sm:text-lg"
                    >
                      {exporting ? 'Menggabungkan foto...' : 'Selesai & unduh'}
                    </button>
                    {selectedSlot && (
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <button
                          type="button"
                          onClick={() => handleOpenEditPosition(selectedSlot.id)}
                          disabled={exporting}
                          className="bauhaus-btn bg-bauhaus-white px-4 py-3 text-sm text-bauhaus-ink hover:bg-bauhaus-surface"
                        >
                          Atur foto {selectedSlotIndex + 1}
                        </button>
                        <button
                          type="button"
                          onClick={() => void startCamera()}
                          disabled={exporting}
                          className="bauhaus-btn bg-bauhaus-white px-4 py-3 text-sm text-bauhaus-ink hover:bg-bauhaus-surface"
                        >
                          Foto ulang {selectedSlotIndex + 1}
                        </button>
                      </div>
                    )}
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => void startCamera()}
                      className="bauhaus-btn w-full bg-bauhaus-red px-6 py-4 text-base text-white hover:bg-red-800 sm:text-lg"
                    >
                      {selectedIsFilled
                        ? `Foto ulang foto ${selectedSlotIndex + 1}`
                        : `Isi foto ${selectedSlotIndex + 1}`}
                    </button>
                    {selectedIsFilled && selectedSlot && (
                      <button
                        type="button"
                        onClick={() => handleOpenEditPosition(selectedSlot.id)}
                        className="bauhaus-btn w-full bg-bauhaus-yellow px-6 py-3.5 text-base text-bauhaus-ink hover:brightness-95"
                      >
                        Atur posisi foto {selectedSlotIndex + 1}
                      </button>
                    )}
                  </>
                )}

                <Link
                  to="/"
                  className="bauhaus-btn block w-full bg-bauhaus-white px-6 py-4 text-center text-base text-bauhaus-ink hover:bg-bauhaus-surface sm:text-lg"
                >
                  Ganti template
                </Link>
              </div>
            </div>
          </div>
        )}

        {/* Step 2B: Ambil foto (Screen 3) */}
        {step === 'camera' && (
          <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-[minmax(0,1.45fr)_minmax(320px,1fr)] lg:gap-12">
            <div className="relative flex aspect-[4/3] w-full items-center justify-center overflow-hidden border-2 border-bauhaus-ink bg-bauhaus-blue">
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className={`h-full w-full -scale-x-100 object-cover transition-opacity duration-200 ${
                  cameraReady ? 'opacity-100' : 'opacity-0'
                }`}
              />

              {!cameraReady && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 px-4 text-center text-white">
                  <div className="h-14 w-14 animate-pulse rounded-full bg-bauhaus-yellow" />
                  <p className="text-base font-bold sm:text-lg">Meminta izin akses kamera...</p>
                </div>
              )}

              {countdownLeft !== null && (
                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center bg-bauhaus-ink/20">
                  <div className="flex h-44 w-44 items-center justify-center rounded-full bg-bauhaus-red text-8xl font-extrabold leading-none text-white sm:h-56 sm:w-56 sm:text-[120px]">
                    {countdownLeft}
                  </div>
                </div>
              )}

              {flashActive && (
                <div className="pointer-events-none absolute inset-0 bg-white" />
              )}

              <span className="pointer-events-none absolute bottom-4 left-1/2 -translate-x-1/2 bg-bauhaus-ink/55 px-3 py-1 text-sm font-medium text-white">
                Preview webcam
              </span>
            </div>

            <div className="flex flex-col pt-1">
              <h1 className="text-4xl font-extrabold tracking-tight text-bauhaus-ink sm:text-5xl">
                Foto {selectedSlotIndex + 1} dari {template.slots.length}
              </h1>

              <p className="mt-6 text-base font-bold text-bauhaus-ink">Hitung mundur</p>
              <div className="mt-3 flex flex-wrap gap-2.5">
                {COUNTDOWN_OPTIONS.map((opt) => {
                  const active = countdownSeconds === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      disabled={countdownLeft !== null}
                      onClick={() => void handleChangeCountdown(opt.value)}
                      className={`bauhaus-btn px-4 py-2.5 text-sm sm:px-5 sm:text-base ${
                        active
                          ? 'bg-bauhaus-ink text-white'
                          : 'bg-bauhaus-white text-bauhaus-ink hover:bg-bauhaus-surface'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                disabled={!cameraReady}
                onClick={handleStartCapture}
                className={`bauhaus-btn mt-6 w-full px-6 py-4 text-base text-white sm:text-lg ${
                  countdownLeft !== null
                    ? 'bg-bauhaus-ink hover:bg-black'
                    : 'bg-bauhaus-red hover:bg-red-800'
                }`}
              >
                {countdownLeft !== null ? 'Batalkan hitung mundur' : 'Mulai foto'}
              </button>

              <p className="mt-4 text-sm text-bauhaus-ink/85 sm:text-base">
                Kalau hitung mundur mati, tombol ini langsung memotret.
              </p>

              <button
                type="button"
                onClick={() => {
                  stopCamera();
                  setStep('select');
                }}
                className="bauhaus-btn mt-5 w-full bg-bauhaus-white px-6 py-4 text-base text-bauhaus-ink hover:bg-bauhaus-surface sm:text-lg"
              >
                Kembali ke template
              </button>
            </div>
          </div>
        )}

        {/* Step 2C: Kamera ditolak / error (Screen 4) */}
        {step === 'camera_error' && (
          <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-[minmax(0,1.45fr)_minmax(320px,1fr)] lg:gap-12">
            <div className="flex aspect-[4/3] w-full flex-col items-center justify-center border-2 border-bauhaus-ink bg-bauhaus-yellow px-6 py-10 text-center">
              <div className="flex h-24 w-24 items-center justify-center rounded-full bg-white text-5xl font-extrabold text-bauhaus-ink sm:h-28 sm:w-28 sm:text-6xl">
                !
              </div>
              <h2 className="mt-6 text-3xl font-extrabold text-bauhaus-ink sm:text-4xl">
                Kamera belum bisa dipakai
              </h2>
              {cameraErrorKind === 'insecure' && (
                <p className="mt-3 max-w-md text-sm font-medium text-bauhaus-ink sm:text-base">
                  Akses kamera membutuhkan koneksi HTTPS (atau localhost).
                </p>
              )}
              {cameraErrorKind === 'not_found' && (
                <p className="mt-3 max-w-md text-sm font-medium text-bauhaus-ink sm:text-base">
                  Perangkat kamera tidak terdeteksi di komputer atau ponsel ini.
                </p>
              )}
              {cameraErrorKind === 'in_use' && (
                <p className="mt-3 max-w-md text-sm font-medium text-bauhaus-ink sm:text-base">
                  Kamera sedang dipakai oleh aplikasi atau tab lain.
                </p>
              )}
              {cameraErrorKind === 'unsupported' && (
                <p className="mt-3 max-w-md text-sm font-medium text-bauhaus-ink sm:text-base">
                  Browser ini belum mendukung akses kamera (MediaDevices API).
                </p>
              )}
            </div>

            <div className="flex flex-col pt-1">
              <h1 className="text-3xl font-extrabold tracking-tight text-bauhaus-ink sm:text-4xl">
                Cara membukanya
              </h1>
              <ol className="mt-5 space-y-3 text-base text-bauhaus-ink sm:text-lg">
                {cameraErrorKind === 'insecure' ? (
                  <>
                    <li>1. Pastikan situs dibuka lewat alamat <strong>https://</strong>.</li>
                    <li>2. Hubungi pemilik photobox jika sertifikat HTTPS belum aktif.</li>
                    <li>3. Muat ulang halaman. Foto yang sudah diambil tetap tersimpan.</li>
                  </>
                ) : cameraErrorKind === 'not_found' ? (
                  <>
                    <li>1. Pastikan webcam terhubung dengan benar ke perangkat.</li>
                    <li>2. Periksa pengaturan privasi sistem operasi.</li>
                    <li>3. Klik Coba lagi. Foto yang sudah diambil tetap tersimpan.</li>
                  </>
                ) : (
                  <>
                    <li>1. Klik ikon gembok di samping alamat situs.</li>
                    <li>2. Ubah izin kamera menjadi Izinkan.</li>
                    <li>3. Muat ulang halaman. Foto yang sudah diambil tetap tersimpan.</li>
                  </>
                )}
              </ol>

              <button
                type="button"
                onClick={() => void startCamera()}
                className="bauhaus-btn mt-7 w-full bg-bauhaus-ink px-6 py-4 text-base text-white hover:bg-black sm:text-lg"
              >
                Coba lagi
              </button>
              <button
                type="button"
                onClick={() => setStep('select')}
                className="bauhaus-btn mt-3 w-full bg-bauhaus-white px-6 py-3.5 text-base text-bauhaus-ink hover:bg-bauhaus-surface"
              >
                Kembali ke template
              </button>
            </div>
          </div>
        )}

        {/* Step 2D: Atur posisi (Screen 5 — Fabric.js) */}
        {step === 'position' && pendingPhoto && selectedSlot && (
          <SlotPositionEditor
            imageBlob={pendingPhoto.blob}
            natWidth={pendingPhoto.natWidth}
            natHeight={pendingPhoto.natHeight}
            slot={selectedSlot}
            initialTransform={pendingPhoto.transform}
            onConfirm={(transform) => void handleConfirmPosition(transform)}
            onRetake={() => {
              setPendingPhoto(null);
              void startCamera();
            }}
          />
        )}
      </main>
    </div>
  );
}
