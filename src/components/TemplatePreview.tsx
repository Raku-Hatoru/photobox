import { useEffect, useState } from 'react';
import { computeImagePlacement } from '../lib/compositor';
import type { DraftSlotPhoto, Template } from '../types';

interface TemplatePreviewProps {
  template: Template;
  mode: 'gallery' | 'slots';
  photos?: Record<string, DraftSlotPhoto>;
  selectedSlotId?: string | null;
  onSelectSlot?: (slotId: string) => void;
  showTitleFooter?: boolean;
  className?: string;
}

/**
 * Proportional DOM renderer of the template background and its exact pixel slot coordinates.
 * Used in Gallery (placeholder "Contoh"), Pilih slot (interactive selection + live photo crops),
 * and Admin thumbnails.
 */
export function TemplatePreview({
  template,
  mode,
  photos,
  selectedSlotId,
  onSelectSlot,
  showTitleFooter = false,
  className = '',
}: TemplatePreviewProps) {
  const aspectRatio = `${template.width} / ${template.height}`;

  // Create and revoke object URLs inside the same effect so React StrictMode
  // double-mounts never leave dead/revoked blob URLs in the DOM.
  const [photoUrls, setPhotoUrls] = useState<Record<string, string>>({});

  useEffect(() => {
    const nextMap: Record<string, string> = {};
    if (photos) {
      for (const [slotId, item] of Object.entries(photos)) {
        if (item?.blob instanceof Blob) {
          nextMap[slotId] = URL.createObjectURL(item.blob);
        }
      }
    }
    setPhotoUrls(nextMap);

    return () => {
      Object.values(nextMap).forEach((url) => URL.revokeObjectURL(url));
    };
  }, [photos]);

  const isPlainSolidSeed = [
    'seed-strip-klasik.png',
    'seed-pesta-ulang-tahun.png',
    'seed-wedding-biru.png',
    'seed-polaroid.png',
  ].includes(template.backgroundFilename);
  const titleColor =
    template.backgroundFilename.includes('polaroid') ||
    template.backgroundFilename.includes('wedding') ||
    template.backgroundFilename.includes('ulang')
      ? 'text-white'
      : 'text-bauhaus-ink';

  return (
    <div
      className={`relative w-full overflow-hidden bg-bauhaus-surface ${className}`}
      style={{ aspectRatio }}
    >
      <img
        src={template.backgroundUrl}
        alt={template.name}
        className="absolute inset-0 h-full w-full object-cover select-none"
        draggable={false}
      />

      {template.slots.map((slot, idx) => {
        const leftPct = (slot.x / template.width) * 100;
        const topPct = (slot.y / template.height) * 100;
        const widthPct = (slot.width / template.width) * 100;
        const heightPct = (slot.height / template.height) * 100;

        const slotPhoto = photos?.[slot.id];
        const slotUrl = photoUrls[slot.id];
        const isSelected = selectedSlotId === slot.id;

        const interactive = mode === 'slots' && Boolean(onSelectSlot);

        // Exact image sizing inside the slot rectangle matching Fabric.js compositor math
        let imgStyle: React.CSSProperties | undefined;
        if (slotPhoto && slotUrl) {
          const placement = computeImagePlacement(
            slotPhoto.natWidth,
            slotPhoto.natHeight,
            slot.width,
            slot.height,
            slotPhoto.transform,
          );
          const renderedW = slotPhoto.natWidth * placement.scale;
          const renderedH = slotPhoto.natHeight * placement.scale;
          imgStyle = {
            width: `${(renderedW / slot.width) * 100}%`,
            height: `${(renderedH / slot.height) * 100}%`,
            left: `${(placement.centerX / slot.width) * 100}%`,
            top: `${(placement.centerY / slot.height) * 100}%`,
            transform: 'translate(-50%, -50%)',
          };
        }

        const TagEl = interactive ? 'button' : 'div';

        return (
          <TagEl
            key={slot.id}
            {...(interactive
              ? {
                  type: 'button' as const,
                  onClick: () => onSelectSlot?.(slot.id),
                  'aria-label': slotPhoto
                    ? `Pilih Foto ${idx + 1} (sudah terisi)`
                    : `Pilih Foto ${idx + 1} (kosong)`,
                  'aria-pressed': isSelected,
                }
              : {})}
            className={`absolute overflow-hidden bg-bauhaus-surface text-left ${
              interactive ? 'cursor-pointer focus-visible:outline-bauhaus-blue' : ''
            } ${
              isSelected
                ? 'ring-4 ring-inset ring-bauhaus-red z-10'
                : interactive
                  ? 'hover:ring-4 hover:ring-inset hover:ring-bauhaus-ink/50'
                  : ''
            }`}
            style={{
              left: `${leftPct}%`,
              top: `${topPct}%`,
              width: `${widthPct}%`,
              height: `${heightPct}%`,
            }}
          >
            {slotPhoto && slotUrl && imgStyle ? (
              <>
                <img
                  src={slotUrl}
                  alt={`Foto ${idx + 1}`}
                  className="pointer-events-none absolute block max-h-none max-w-none select-none"
                  style={imgStyle}
                  draggable={false}
                />
                {mode === 'slots' && (
                  <span className="absolute bottom-1.5 right-1.5 bg-bauhaus-ink/85 px-2 py-0.5 text-[11px] font-bold text-white sm:text-xs">
                    Foto {idx + 1}
                  </span>
                )}
              </>
            ) : (
              <div className="flex h-full w-full flex-col items-center justify-center gap-1.5 px-1">
                <span
                  className={`rounded-full bg-white shrink-0 ${
                    mode === 'gallery' ? 'h-[30%] max-h-12 aspect-square' : 'h-[26%] max-h-14 aspect-square'
                  }`}
                />
                <span
                  className={`font-bold text-bauhaus-ink leading-tight text-center ${
                    mode === 'gallery' ? 'text-[11px] sm:text-sm' : 'text-xs sm:text-base'
                  }`}
                >
                  {mode === 'gallery' ? 'Contoh' : `Foto ${idx + 1} kosong`}
                </span>
              </div>
            )}
          </TagEl>
        );
      })}

      {showTitleFooter && isPlainSolidSeed && (
        <div className="pointer-events-none absolute bottom-[3%] left-0 right-0 text-center">
          <span className={`text-sm font-bold sm:text-base ${titleColor}`}>{template.name}</span>
        </div>
      )}
    </div>
  );
}
