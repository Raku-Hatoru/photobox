import { Canvas, FabricImage, Rect } from 'fabric';
import { RotateCcw } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { computeImagePlacement, DEFAULT_TRANSFORM, getCoverScale } from '../lib/compositor';
import type { PhotoTransform, TemplateSlot } from '../types';

interface SlotPositionEditorProps {
  imageBlob: Blob;
  natWidth: number;
  natHeight: number;
  slot: TemplateSlot;
  initialTransform?: PhotoTransform;
  onConfirm: (transform: PhotoTransform) => void;
  onRetake: () => void;
}

/**
 * Interactive Fabric.js canvas editor for "Atur posisi" (Screen 5).
 * Shares Fabric.js + coordinate math with Admin template editor & full-res compositor.
 * Zoom has NO enforced min/max clamp per PRD 6.3.
 */
export function SlotPositionEditor({
  imageBlob,
  natWidth,
  natHeight,
  slot,
  initialTransform,
  onConfirm,
  onRetake,
}: SlotPositionEditorProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasElRef = useRef<HTMLCanvasElement | null>(null);
  const fabricRef = useRef<Canvas | null>(null);
  const imgObjRef = useRef<FabricImage | null>(null);
  const transformRef = useRef<PhotoTransform>(initialTransform ?? { ...DEFAULT_TRANSFORM });
  const stageSizeRef = useRef<{ slotW: number; slotH: number; baseScale: number }>({
    slotW: 400,
    slotH: 300,
    baseScale: 1,
  });

  const [zoom, setZoom] = useState<number>(initialTransform?.zoom ?? 1);
  const [sliderMin, setSliderMin] = useState<number>(() =>
    Math.min(0.25, initialTransform?.zoom ?? 1),
  );
  const [sliderMax, setSliderMax] = useState<number>(() =>
    Math.max(3, initialTransform?.zoom ?? 1),
  );
  const [ready, setReady] = useState(false);

  const syncTransformFromFabric = useCallback(() => {
    const imgObj = imgObjRef.current;
    if (!imgObj) return;
    const { slotW, slotH, baseScale } = stageSizeRef.current;
    const currentScale = imgObj.scaleX || baseScale;
    const nextZoom = Math.max(0.01, currentScale / baseScale);
    const nextOffsetX = (imgObj.left - slotW / 2) / slotW;
    const nextOffsetY = (imgObj.top - slotH / 2) / slotH;

    transformRef.current = {
      zoom: nextZoom,
      offsetX: nextOffsetX,
      offsetY: nextOffsetY,
    };
    setZoom(nextZoom);
    // Dynamically widen slider range so user never hits an artificial cap
    setSliderMin((prev) => (nextZoom < prev ? Math.max(0.01, Number((nextZoom * 0.8).toFixed(2))) : prev));
    setSliderMax((prev) => (nextZoom > prev ? Number((nextZoom * 1.4).toFixed(2)) : prev));
  }, []);

  useEffect(() => {
    const container = containerRef.current;
    const canvasEl = canvasElRef.current;
    if (!container || !canvasEl) return;

    let disposed = false;
    const objectUrl = URL.createObjectURL(imageBlob);

    const maxW = Math.min(container.clientWidth - 48, 720);
    const maxH = 440;
    const slotRatio = slot.width / slot.height;
    let displayW = Math.max(200, maxW);
    let displayH = displayW / slotRatio;
    if (displayH > maxH) {
      displayH = maxH;
      displayW = displayH * slotRatio;
    }
    displayW = Math.round(displayW);
    displayH = Math.round(displayH);

    const canvas = new Canvas(canvasEl, {
      width: displayW,
      height: displayH,
      backgroundColor: '#e4e4df',
      selection: false,
      preserveObjectStacking: true,
    });
    fabricRef.current = canvas;

    const baseScale = getCoverScale(natWidth, natHeight, displayW, displayH);
    stageSizeRef.current = { slotW: displayW, slotH: displayH, baseScale };

    const init = async () => {
      try {
        const imgEl = await new Promise<HTMLImageElement>((resolve, reject) => {
          const el = new Image();
          el.onload = () => resolve(el);
          el.onerror = () => reject(new Error('Gagal memuat gambar pratinjau.'));
          el.src = objectUrl;
        });
        if (disposed) return;

        const img = new FabricImage(imgEl);
        const actualNatW = img.width || natWidth;
        const actualNatH = img.height || natHeight;
        const realBaseScale = getCoverScale(actualNatW, actualNatH, displayW, displayH);
        stageSizeRef.current = { slotW: displayW, slotH: displayH, baseScale: realBaseScale };

        const placement = computeImagePlacement(
          actualNatW,
          actualNatH,
          displayW,
          displayH,
          transformRef.current,
        );

        const clipRect = new Rect({
          left: 0,
          top: 0,
          width: displayW,
          height: displayH,
          originX: 'left',
          originY: 'top',
          absolutePositioned: true,
        });

        img.set({
          left: placement.centerX,
          top: placement.centerY,
          originX: 'center',
          originY: 'center',
          scaleX: placement.scale,
          scaleY: placement.scale,
          hasControls: false,
          hasBorders: false,
          lockRotation: true,
          lockSkewingX: true,
          lockSkewingY: true,
          hoverCursor: 'grab',
          moveCursor: 'grabbing',
          clipPath: clipRect,
        });

        canvas.add(img);
        canvas.setActiveObject(img);
        imgObjRef.current = img;

        canvas.on('object:moving', () => {
          syncTransformFromFabric();
        });

        // Mouse wheel zoom with NO min/max cap enforced
        canvas.on('mouse:wheel', (opt) => {
          const evt = opt.e;
          evt.preventDefault();
          evt.stopPropagation();
          const factor = evt.deltaY < 0 ? 1.08 : 0.925;
          const currentScale = img.scaleX || realBaseScale;
          const nextScale = Math.max(0.005, currentScale * factor);
          img.set({ scaleX: nextScale, scaleY: nextScale });
          img.setCoords();
          canvas.requestRenderAll();
          syncTransformFromFabric();
        });

        canvas.renderAll();
        setReady(true);
      } catch {
        // Ignore aborted load when component unmounts or StrictMode remounts cleanly
      }
    };

    void init();

    return () => {
      disposed = true;
      imgObjRef.current = null;
      fabricRef.current = null;
      void canvas.dispose();
      // Delay revoking blob URL slightly so in-flight image decode never throws aborted error
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
    };
  }, [imageBlob, natWidth, natHeight, slot.width, slot.height, syncTransformFromFabric]);

  const applyZoom = (nextZoom: number) => {
    const img = imgObjRef.current;
    const canvas = fabricRef.current;
    if (!img || !canvas) return;
    const safeZoom = Math.max(0.01, nextZoom);
    const { baseScale } = stageSizeRef.current;
    const nextScale = baseScale * safeZoom;
    img.set({ scaleX: nextScale, scaleY: nextScale });
    img.setCoords();
    canvas.requestRenderAll();
    transformRef.current = { ...transformRef.current, zoom: safeZoom };
    setZoom(safeZoom);
  };

  const handleReset = () => {
    const img = imgObjRef.current;
    const canvas = fabricRef.current;
    if (!img || !canvas) return;
    const { slotW, slotH, baseScale } = stageSizeRef.current;
    img.set({
      left: slotW / 2,
      top: slotH / 2,
      scaleX: baseScale,
      scaleY: baseScale,
    });
    img.setCoords();
    canvas.requestRenderAll();
    transformRef.current = { ...DEFAULT_TRANSFORM };
    setZoom(1);
    setSliderMin(0.25);
    setSliderMax(3);
  };

  const sliderProgress =
    sliderMax > sliderMin
      ? Math.max(0, Math.min(100, ((zoom - sliderMin) / (sliderMax - sliderMin)) * 100))
      : 50;

  return (
    <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-[minmax(0,1.45fr)_minmax(320px,1fr)] lg:gap-12">
      {/* Dark Bauhaus stage with dashed yellow slot frame + top-right reset button */}
      <div
        ref={containerRef}
        className="flex min-h-[420px] flex-col items-center justify-center border-2 border-bauhaus-ink bg-bauhaus-ink p-6 sm:min-h-[520px] sm:p-10"
      >
        <div className="relative inline-block border-4 border-dashed border-bauhaus-yellow bg-bauhaus-surface">
          <canvas ref={canvasElRef} aria-label="Area geser dan zoom foto" />

          {/* Reset button at top-right corner of the selected photo (PRD 6.3 & Screen 5) */}
          <button
            type="button"
            onClick={handleReset}
            title="Reset posisi foto"
            aria-label="Reset posisi foto"
            className="bauhaus-btn absolute right-3 top-3 z-20 flex h-11 w-11 items-center justify-center bg-bauhaus-white text-bauhaus-ink hover:bg-bauhaus-yellow"
          >
            <RotateCcw className="h-5 w-5" />
          </button>

          {!ready && (
            <div className="absolute inset-0 flex items-center justify-center bg-bauhaus-surface text-sm font-bold text-bauhaus-ink">
              Menyiapkan kanvas...
            </div>
          )}
        </div>
        <p className="mt-4 text-center text-sm font-medium text-white/90 sm:text-base">
          Seret untuk menggeser foto • Gulir mouse untuk zoom bebas
        </p>
      </div>

      {/* Controls panel */}
      <div className="flex flex-col pt-1">
        <h1 className="text-3xl font-extrabold tracking-tight text-bauhaus-ink sm:text-5xl">
          Pas di bingkai?
        </h1>

        <div className="mt-6">
          <div className="mb-2.5 flex items-center justify-between gap-3">
            <label htmlFor="zoom-slider" className="text-base font-bold text-bauhaus-ink">
              Zoom
            </label>
            <span className="text-sm font-bold text-bauhaus-ink/80">
              {Math.round(zoom * 100)}%
            </span>
          </div>
          <input
            id="zoom-slider"
            type="range"
            className="bauhaus-slider"
            min={sliderMin}
            max={sliderMax}
            step={0.01}
            value={Math.max(sliderMin, Math.min(sliderMax, zoom))}
            style={{
              background: `linear-gradient(to right, #17499d 0%, #17499d ${sliderProgress}%, #ffffff ${sliderProgress}%, #ffffff 100%)`,
            }}
            onChange={(e) => applyZoom(Number.parseFloat(e.target.value))}
          />
          <div className="mt-2.5 flex items-center justify-between text-xs text-bauhaus-ink/75">
            <span>Skala bebas tanpa batas min/max</span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  const next = Math.max(0.05, zoom - 0.15);
                  setSliderMin((p) => (next < p ? Math.max(0.01, Number((next * 0.8).toFixed(2))) : p));
                  applyZoom(next);
                }}
                className="border border-bauhaus-ink bg-white px-2 py-0.5 font-bold hover:bg-bauhaus-surface"
                aria-label="Perkecil foto"
              >
                −
              </button>
              <button
                type="button"
                onClick={() => {
                  const next = zoom + 0.25;
                  setSliderMax((p) => (next > p ? Number((next * 1.3).toFixed(2)) : p));
                  applyZoom(next);
                }}
                className="border border-bauhaus-ink bg-white px-2 py-0.5 font-bold hover:bg-bauhaus-surface"
                aria-label="Perbesar foto"
              >
                +
              </button>
            </div>
          </div>
        </div>

        <div className="mt-8 flex flex-col gap-3.5">
          <button
            type="button"
            onClick={() => onConfirm({ ...transformRef.current })}
            className="bauhaus-btn w-full bg-bauhaus-red px-6 py-4 text-base text-white hover:bg-red-800 sm:text-lg"
          >
            Pakai foto ini
          </button>
          <button
            type="button"
            onClick={onRetake}
            className="bauhaus-btn w-full bg-bauhaus-white px-6 py-4 text-base text-bauhaus-ink hover:bg-bauhaus-surface sm:text-lg"
          >
            Foto ulang
          </button>
        </div>
      </div>
    </div>
  );
}
