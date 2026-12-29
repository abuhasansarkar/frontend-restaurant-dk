'use client';

import { api, type Schemas } from '@/lib/api/client';
import { ApiError } from '@/lib/api/errors';

export type Media = Schemas['Media'];
export const ACCEPTED_IMAGES = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'] as const;
type ImageType = (typeof ACCEPTED_IMAGES)[number];
export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export type UploadStage = 'uploading' | 'processing';
type Slot = Schemas['UploadSlot'];
type OnStage = (stage: UploadStage) => void;

function check(file: File) {
  if (!(ACCEPTED_IMAGES as readonly string[]).includes(file.type)) throw new UploadError('UNSUPPORTED_FORMAT');
  if (file.size > MAX_IMAGE_BYTES) throw new UploadError('FILE_TOO_LARGE');
}

/** POSTs the file straight to storage with the fields the API signed. */
async function store(slot: { url: string; fields: Record<string, string> }, file: File) {
  const form = new FormData();
  for (const [k, v] of Object.entries(slot.fields)) form.append(k, v);
  form.append('file', file);
  const put = await fetch(slot.url, { method: 'POST', body: form });
  if (!put.ok) throw new UploadError('UPLOAD_FAILED');
}

/**
 * Upload an image the way the API asks: presign → POST the file straight to storage → complete →
 * poll until processed. Resolves with the ready media; rejects with an ApiError-like code.
 */
async function upload(
  file: File,
  calls: {
    presign: (body: { contentType: ImageType; size: number }) => Promise<Slot>;
    complete: (mediaId: string) => Promise<unknown>;
    get: (mediaId: string) => Promise<Media>;
  },
  onStage?: OnStage,
): Promise<Media> {
  check(file);
  onStage?.('uploading');
  const slot = await calls.presign({ contentType: file.type as ImageType, size: file.size });
  await store(slot.upload, file);

  onStage?.('processing');
  await calls.complete(slot.media.id);
  for (let i = 0; i < 60; i++) {
    const media = await calls.get(slot.media.id);
    if (media.status === 'ready') return media;
    if (media.status === 'failed') throw new UploadError(media.failureReason ?? 'PROCESSING_ERROR');
    await sleep(i < 10 ? 500 : 1500);
  }
  throw new UploadError('PROCESSING_TIMEOUT');
}

/** A restaurant's own image (owner or manager of that restaurant). */
export function uploadImage(rid: string, purpose: 'logo' | 'cover' | 'menu_item' | 'combo', file: File, onStage?: OnStage): Promise<Media> {
  const path = (mediaId: string) => ({ params: { path: { restaurantId: rid, mediaId } } });
  return upload(
    file,
    {
      presign: async (body) =>
        (
          await api.POST('/api/v1/merchant/restaurants/{restaurantId}/uploads/presign', {
            params: { path: { restaurantId: rid } },
            body: { purpose, ...body },
          })
        ).data!,
      complete: (id) => api.POST('/api/v1/merchant/restaurants/{restaurantId}/uploads/{mediaId}/complete', path(id)),
      get: async (id) => (await api.GET('/api/v1/merchant/restaurants/{restaurantId}/uploads/{mediaId}', path(id))).data as unknown as Media,
    },
    onStage,
  );
}

/** An image of the platform itself (super admins only). */
export function uploadPlatformImage(purpose: 'banner' | 'cuisine' | 'platform', file: File, onStage?: OnStage): Promise<Media> {
  const path = (mediaId: string) => ({ params: { path: { mediaId } } });
  return upload(
    file,
    {
      presign: async (body) => (await api.POST('/api/v1/admin/uploads/presign', { body: { purpose, ...body } })).data!,
      complete: (id) => api.POST('/api/v1/admin/uploads/{mediaId}/complete', path(id)),
      get: async (id) => (await api.GET('/api/v1/admin/uploads/{mediaId}', path(id))).data as unknown as Media,
    },
    onStage,
  );
}

/**
 * F32: a photo for a problem report about an order. Resolves with its id once the file is stored;
 * the picture is processed in the background (only support opens it).
 */
export async function uploadComplaintPhoto(orderId: string, file: File): Promise<string> {
  check(file);
  const { data } = await api.POST('/api/v1/orders/{orderId}/complaints/photos', {
    params: { path: { orderId } },
    body: { contentType: file.type as ImageType, size: file.size },
  });
  await store(data!.upload, file);
  await api.POST('/api/v1/orders/{orderId}/complaints/photos/{photoId}/complete', { params: { path: { orderId, photoId: data!.id } } });
  return data!.id;
}

export class UploadError extends Error {
  constructor(public code: string) {
    super(code);
  }
}

/** The code of an upload failure, from either the API or the storage step. */
export function uploadErrorCode(err: unknown): string {
  if (err instanceof UploadError) return err.code;
  if (err instanceof ApiError) return err.code;
  return 'UPLOAD_FAILED';
}
