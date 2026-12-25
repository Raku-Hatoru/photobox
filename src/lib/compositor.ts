import { FabricImage, Rect, StaticCanvas } from 'fabric';
import type { DraftSlotPhoto, PhotoTransform, Template } from '../types';

export const DEFAULT_TRANSFORM: PhotoTransform = {
  zoom: 1,
  offsetX: 0,
  offsetY: 0,
};

/**
 * Scale that fills the target slot completely (cover fit) with zero empty margins.
 */
export function getCoverScale(
  natWidth: number,
  natHeight: number,
  slotWidth: number,
  slotHeight: number,
): number {
  if (natWidth <= 0 || natHeight <= 0 || slotWidth <= 0 || slotHeight <= 0) return 1;
  return Math.max(slotWidth / natWidth, slotHeight / natHeight);
}

/**
 * Converts a normalized PhotoTransform into exact pixel placement in any scaled slot box.
 * Guaranteed identical math across Atur posisi, Pilih slot preview, and full-res export.
 */
export function computeImagePlacement(
  natWidth: number,
  natHeight: number,
  slotWidth: number,
  slotHeight: number,
  transform: PhotoTransform,
) {
  const baseScale = getCoverScale(natWidth, natHeight, slotWidth, slotHeight);
  const scale = baseScale * transform.zoom;
  const centerX = slotWidth / 2 + transform.offsetX * slotWidth;
  const centerY = slotHeight / 2 + transform.offsetY * slotHeight;
  return { scale, centerX, centerY };
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Gagal memuat gambar: ${src}`));
    img.src = src;
  });
}

function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Gagal membuat file PNG dari kanvas.'));
      },
      'image/png',
    );
  });
}

/**
 * Composites all captured slot photos into the template background at TRUE background resolution
 * completely client-side using Fabric.js StaticCanvas (PRD 6.4 & 8.2). No watermark, no filters.
 */
export async function composeTemplatePng(
  template: Template,
  photosBySlotId: Record<string, DraftSlotPhoto>,
): Promise<Blob> {
  const el = document.createElement('canvas');
  el.width = template.width;
  el.height = template.height;

  const staticCanvas = new StaticCanvas(el, {
    width: template.width,
    height: template.height,
    enableRetinaScaling: false,
    renderOnAddRemove: false,
  });

  const objectUrls: string[] = [];

  try {
    // 1. Background image fills exact output pixels
    const bgImgEl = await loadImageElement(template.backgroundUrl);
    const bgFabric = new FabricImage(bgImgEl, {
      left: 0,
      top: 0,
      originX: 'left',
      originY: 'top',
      scaleX: template.width / bgImgEl.naturalWidth,
      scaleY: template.height / bgImgEl.naturalHeight,
      selectable: false,
      evented: false,
    });
    staticCanvas.add(bgFabric);

    // 2. Each slot photo clipped cleanly inside its template rectangle
    for (const slot of template.slots) {
      const slotPhoto = photosBySlotId[slot.id];
      if (!slotPhoto) continue;

      const slotBg = new Rect({
        left: slot.x,
        top: slot.y,
        width: slot.width,
        height: slot.height,
        originX: 'left',
        originY: 'top',
        fill: '#e4e4df',
        selectable: false,
        evented: false,
      });
      staticCanvas.add(slotBg);

      const url = URL.createObjectURL(slotPhoto.blob);
      objectUrls.push(url);
      const imgEl = await loadImageElement(url);

      const { scale, centerX, centerY } = computeImagePlacement(
        imgEl.naturalWidth || slotPhoto.natWidth,
        imgEl.naturalHeight || slotPhoto.natHeight,
        slot.width,
        slot.height,
        slotPhoto.transform,
      );

      const clipRect = new Rect({
        left: slot.x,
        top: slot.y,
        width: slot.width,
        height: slot.height,
        originX: 'left',
        originY: 'top',
        absolutePositioned: true,
      });

      const fabricImg = new FabricImage(imgEl, {
        left: slot.x + centerX,
        top: slot.y + centerY,
        originX: 'center',
        originY: 'center',
        scaleX: scale,
        scaleY: scale,
        clipPath: clipRect,
        selectable: false,
        evented: false,
      });

      staticCanvas.add(fabricImg);
    }

    staticCanvas.renderAll();
    const outputCanvas = staticCanvas.toCanvasElement(1);
    return await canvasToPngBlob(outputCanvas);
  } finally {
    objectUrls.forEach((u) => URL.revokeObjectURL(u));
    await staticCanvas.dispose();
  }
}
