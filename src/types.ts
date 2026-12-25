export interface Tag {
  id: number;
  name: string;
  slug: string;
  createdAt?: string;
  templateCount?: number;
}

export interface TemplateSlot {
  id: string;
  label: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Template {
  id: number;
  name: string;
  backgroundFilename: string;
  backgroundUrl: string;
  width: number;
  height: number;
  slots: TemplateSlot[];
  status: 'draft' | 'active';
  tags: Tag[];
  createdAt: string;
  updatedAt: string;
}

export interface PhotoTransform {
  /** Multiplier relative to cover-fit scale (1 = exact cover fill). NO artificial min/max clamp. */
  zoom: number;
  /** Center horizontal offset normalized by slot width (0 = centered). */
  offsetX: number;
  /** Center vertical offset normalized by slot height (0 = centered). */
  offsetY: number;
}

export interface DraftSlotPhoto {
  slotId: string;
  blob: Blob;
  natWidth: number;
  natHeight: number;
  transform: PhotoTransform;
  capturedAt: string;
}

export interface SessionDraft {
  id: 'active';
  templateId: number;
  templateName: string;
  templateSlotCount: number;
  countdownSeconds: number; // 0 = mati, 3, 5, 10
  photos: Record<string, DraftSlotPhoto>;
  updatedAt: string;
}

export interface SessionPhotoItem {
  index: number;
  label: string;
  url: string;
  downloadUrl: string;
}

export interface PublicSessionActive {
  status: 'active';
  code: string;
  templateName: string;
  photoCount: number;
  createdAt: string;
  expiresAt: string;
  daysLeft: number;
  linkPath: string;
  compositeUrl: string;
  compositeDownloadUrl: string;
  photos: SessionPhotoItem[];
}

export interface AdminSession {
  code: string;
  templateId: number | null;
  templateName: string;
  photoCount: number;
  isActive: boolean;
  createdAt: string;
  expiresAt: string;
  daysLeft: number;
  linkPath: string;
  compositeUrl: string;
  compositeDownloadUrl: string;
  photos: SessionPhotoItem[];
}
