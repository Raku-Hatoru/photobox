import { Canvas, FabricImage, FabricText, Rect } from 'fabric';
import { useCallback, useEffect, useRef } from 'react';
import type { TemplateSlot } from '../types';

interface AdminTemplateCanvasProps {
  backgroundUrl: string | null;
  width: number;
  height: number;
  slots: TemplateSlot[];
  selectedSlotId: string | null;
  onSelectSlot: (slotId: string | null) => void;
  onChangeSlots: (slots: TemplateSlot[]) => void;
}

/**
 * Drag-and-drop Fabric.js template editor for Admin (Screen 12 & PRD 7.4/8.1).
 * Works strictly in TRUE background pixel coordinates scaled cleanly via Fabric viewport zoom
 * so X/Y/Lebar/Tinggi match the exported PNG output pixel-for-pixel.
 */
export function AdminTemplateCanvas({
  backgroundUrl,
  width,
  height,
  slots,
  selectedSlotId,
  onSelectSlot,
  onChangeSlots,
}: AdminTemplateCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasElRef = useRef<HTMLCanvasElement | null>(null);
  const fabricRef = useRef<Canvas | null>(null);
  const rectMapRef = useRef<Map<string, Rect>>(new Map());
  const labelMapRef = useRef<Map<string, FabricText>>(new Map());
  const slotsRef = useRef<TemplateSlot[]>(slots);
  const selectedSlotIdRef = useRef<string | null>(selectedSlotId);
  const onChangeSlotsRef = useRef(onChangeSlots);
  const onSelectSlotRef = useRef(onSelectSlot);
  const isInternalSyncRef = useRef(false);

  slotsRef.current = slots;
  selectedSlotIdRef.current = selectedSlotId;
  onChangeSlotsRef.current = onChangeSlots;
  onSelectSlotRef.current = onSelectSlot;

  const commitSlotFromRect = useCallback(
    (slotId: string, rect: Rect) => {
      const w = Math.max(20, Math.min(width, Math.round(rect.getScaledWidth())));
      const h = Math.max(20, Math.min(height, Math.round(rect.getScaledHeight())));
      const x = Math.max(0, Math.min(width - w, Math.round(rect.left || 0)));
      const y = Math.max(0, Math.min(height - h, Math.round(rect.top || 0)));

      // Bake scale back into width/height so rectangles stay razor-sharp
      rect.set({ left: x, top: y, width: w, height: h, scaleX: 1, scaleY: 1 });
      rect.setCoords();

      const labelObj = labelMapRef.current.get(slotId);
      if (labelObj) {
        labelObj.set({ left: x + w / 2, top: y + h / 2 });
        labelObj.setCoords();
      }

      isInternalSyncRef.current = true;
      const updated = slotsRef.current.map((s) =>
        s.id === slotId ? { ...s, x, y, width: w, height: h } : s,
      );
      onChangeSlotsRef.current(updated);
    },
    [width, height],
  );

  // Initialize Fabric canvas whenever background or output dimensions change
  useEffect(() => {
    const container = containerRef.current;
    const canvasEl = canvasElRef.current;
    if (!container || !canvasEl) return;

    let disposed = false;

    const maxW = Math.max(260, container.clientWidth - 48);
    const maxH = 560;
    const scale = Math.min(maxW / width, maxH / height, 1);
    const displayW = Math.max(180, Math.round(width * scale));
    const displayH = Math.max(180, Math.round(height * scale));

    const canvas = new Canvas(canvasEl, {
      width: displayW,
      height: displayH,
      backgroundColor: '#e4e4df',
      selection: false,
      preserveObjectStacking: true,
    });
    canvas.setZoom(scale);
    fabricRef.current = canvas;
    const rectMap = rectMapRef.current;
    const labelMap = labelMapRef.current;
    rectMap.clear();
    labelMap.clear();

    const mountBackgroundAndSlots = async () => {
      if (backgroundUrl) {
        try {
          const bgImg = await FabricImage.fromURL(backgroundUrl, { crossOrigin: 'anonymous' });
          if (disposed) return;
          bgImg.set({
            left: 0,
            top: 0,
            originX: 'left',
            originY: 'top',
            scaleX: width / (bgImg.width || width),
            scaleY: height / (bgImg.height || height),
            selectable: false,
            evented: false,
          });
          canvas.add(bgImg);
          canvas.sendObjectToBack(bgImg);
        } catch {
          // fallback solid surface if image fails
        }
      }

      if (disposed) return;

      // Sync initial slots right after background loads
      slotsRef.current.forEach((slot, idx) => {
        addSlotObjects(canvas, slot, idx, scale, rectMap, labelMap);
      });

      const initialSelected = selectedSlotIdRef.current;
      if (initialSelected) {
        const targetRect = rectMap.get(initialSelected);
        if (targetRect) {
          canvas.setActiveObject(targetRect);
          const lbl = labelMap.get(initialSelected);
          if (lbl) canvas.bringObjectToFront(lbl);
        }
      }

      canvas.on('selection:created', (e) => {
        const obj = e.selected?.[0] as (Rect & { data?: { slotId: string } }) | undefined;
        if (obj?.data?.slotId) onSelectSlotRef.current(obj.data.slotId);
      });
      canvas.on('selection:updated', (e) => {
        const obj = e.selected?.[0] as (Rect & { data?: { slotId: string } }) | undefined;
        if (obj?.data?.slotId) onSelectSlotRef.current(obj.data.slotId);
      });
      canvas.on('selection:cleared', () => {
        onSelectSlotRef.current(null);
      });

      canvas.on('object:moving', (e) => {
        const rect = e.target as Rect & { data?: { slotId: string } };
        if (!rect?.data?.slotId) return;
        const w = rect.getScaledWidth();
        const h = rect.getScaledHeight();
        rect.left = Math.max(0, Math.min(width - w, rect.left || 0));
        rect.top = Math.max(0, Math.min(height - h, rect.top || 0));
        const label = labelMap.get(rect.data.slotId);
        if (label) {
          label.set({ left: rect.left + w / 2, top: rect.top + h / 2 });
        }
      });

      canvas.on('object:scaling', (e) => {
        const rect = e.target as Rect & { data?: { slotId: string } };
        if (!rect?.data?.slotId) return;
        const label = labelMap.get(rect.data.slotId);
        if (label) {
          label.set({
            left: (rect.left || 0) + rect.getScaledWidth() / 2,
            top: (rect.top || 0) + rect.getScaledHeight() / 2,
          });
        }
      });

      canvas.on('object:modified', (e) => {
        const rect = e.target as Rect & { data?: { slotId: string } };
        if (!rect?.data?.slotId) return;
        commitSlotFromRect(rect.data.slotId, rect);
        canvas.requestRenderAll();
      });

      canvas.requestRenderAll();
    };

    void mountBackgroundAndSlots();

    return () => {
      disposed = true;
      rectMap.clear();
      labelMap.clear();
      fabricRef.current = null;
      void canvas.dispose();
    };
  }, [backgroundUrl, width, height, commitSlotFromRect]);

  function addSlotObjects(
    canvas: Canvas,
    slot: TemplateSlot,
    idx: number,
    zoomScale: number,
    rectMap: Map<string, Rect>,
    labelMap: Map<string, FabricText>,
  ) {
    const inv = 1 / Math.max(zoomScale, 0.1);
    const rect = new Rect({
      left: slot.x,
      top: slot.y,
      width: slot.width,
      height: slot.height,
      originX: 'left',
      originY: 'top',
      fill: '#e4e4df',
      stroke: '#c8261b',
      strokeWidth: 0,
      strokeUniform: true,
      lockRotation: true,
      lockSkewingX: true,
      lockSkewingY: true,
      hasRotatingPoint: false,
      transparentCorners: false,
      cornerColor: '#c8261b',
      cornerStrokeColor: '#c8261b',
      borderColor: '#c8261b',
      cornerSize: 12,
      borderScaleFactor: 3,
      padding: 0,
      uniformScaling: false,
    }) as Rect & { data?: { slotId: string } };

    rect.data = { slotId: slot.id };
    rect.setControlsVisibility({ mtr: false });

    const fontSize = Math.max(24, Math.min(48, Math.round(16 * inv)));
    const label = new FabricText(slot.label || `Slot ${idx + 1}`, {
      left: slot.x + slot.width / 2,
      top: slot.y + slot.height / 2,
      originX: 'center',
      originY: 'center',
      fontFamily: 'Jost, Futura, sans-serif',
      fontWeight: 'bold',
      fontSize,
      fill: '#151515',
      selectable: false,
      evented: false,
    });

    canvas.add(rect);
    canvas.add(label);
    rectMap.set(slot.id, rect);
    labelMap.set(slot.id, label);
  }

  // Sync slots additions, removals, and numeric input updates into Fabric canvas
  useEffect(() => {
    const canvas = fabricRef.current;
    if (!canvas) return;
    if (isInternalSyncRef.current) {
      isInternalSyncRef.current = false;
      // Still keep labels refreshed
      slots.forEach((slot, idx) => {
        const label = labelMapRef.current.get(slot.id);
        if (label) {
          label.set({
            text: slot.label || `Slot ${idx + 1}`,
            left: slot.x + slot.width / 2,
            top: slot.y + slot.height / 2,
          });
        }
      });
      canvas.requestRenderAll();
      return;
    }

    const rectMap = rectMapRef.current;
    const labelMap = labelMapRef.current;
    const activeIds = new Set(slots.map((s) => s.id));

    // Remove deleted slots
    for (const [id, rect] of Array.from(rectMap.entries())) {
      if (!activeIds.has(id)) {
        canvas.remove(rect);
        const label = labelMap.get(id);
        if (label) canvas.remove(label);
        rectMap.delete(id);
        labelMap.delete(id);
      }
    }

    const zoomScale = canvas.getZoom() || 0.3;

    slots.forEach((slot, idx) => {
      const existingRect = rectMap.get(slot.id);
      const existingLabel = labelMap.get(slot.id);

      if (!existingRect) {
        addSlotObjects(canvas, slot, idx, zoomScale, rectMap, labelMap);
      } else {
        existingRect.set({
          left: slot.x,
          top: slot.y,
          width: slot.width,
          height: slot.height,
          scaleX: 1,
          scaleY: 1,
          strokeWidth: 0,
        });
        existingRect.setCoords();
        if (existingLabel) {
          existingLabel.set({
            text: slot.label || `Slot ${idx + 1}`,
            left: slot.x + slot.width / 2,
            top: slot.y + slot.height / 2,
          });
          canvas.bringObjectToFront(existingLabel);
        }
      }
    });

    if (selectedSlotId) {
      const targetRect = rectMap.get(selectedSlotId);
      if (targetRect && canvas.getActiveObject() !== targetRect) {
        canvas.setActiveObject(targetRect);
      }
      if (targetRect) {
        const lbl = labelMap.get(selectedSlotId);
        if (lbl) canvas.bringObjectToFront(lbl);
      }
    } else if (canvas.getActiveObject()) {
      canvas.discardActiveObject();
    }

    canvas.requestRenderAll();
  }, [slots, selectedSlotId]);

  return (
    <div
      ref={containerRef}
      className="flex min-h-[440px] flex-col items-center justify-center border-2 border-bauhaus-ink bg-bauhaus-ink p-6 sm:min-h-[620px]"
    >
      <div className="bg-bauhaus-surface">
        <canvas ref={canvasElRef} aria-label="Kanvas editor template drag and drop" />
      </div>
      <p className="mt-3 text-center text-xs text-white/80 sm:text-sm">
        Seret kotak slot untuk memindahkan • Tarik sudut kotak merah untuk mengubah ukuran
      </p>
    </div>
  );
}
