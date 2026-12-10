import type { Payload, PayloadRequest } from 'payload'

type PayloadLike = Pick<Payload, 'find' | 'findByID' | 'delete'>

/**
 * Deletes only an automatic thumbnail that belongs to this download and is
 * not referenced by another download or voucher. Any other media file stays.
 */
export async function deleteAutoThumbnailIfUnused(
  payload: PayloadLike,
  mediaId: number,
  downloadId: number,
  req?: PayloadRequest,
): Promise<void> {
  const media = await payload
    .findByID({
      collection: 'media',
      id: mediaId,
      overrideAccess: true,
      disableErrors: true,
      req,
    })
    .catch(() => null)

  const filename = media && typeof media === 'object' && 'filename' in media ? String(media.filename || '') : ''
  if (!filename.startsWith(`auto-miniatura-${downloadId}`)) return

  const [downloads, vouchers] = await Promise.all([
    payload.find({
      collection: 'downloads',
      depth: 0,
      limit: 1,
      overrideAccess: true,
      req,
      where: {
        and: [
          { id: { not_equals: downloadId } },
          {
            or: [
              { manualThumbnail: { equals: mediaId } },
              { generatedThumbnail: { equals: mediaId } },
            ],
          },
        ],
      },
    }),
    payload.find({
      collection: 'vouchers',
      depth: 0,
      limit: 1,
      overrideAccess: true,
      req,
      where: { image: { equals: mediaId } },
    }),
  ])

  if (downloads.docs.length > 0 || vouchers.docs.length > 0) return

  const sameDownload = await payload.find({
    collection: 'downloads',
    depth: 0,
    limit: 1,
    overrideAccess: true,
    req,
    where: {
      and: [{ id: { equals: downloadId } }, { manualThumbnail: { equals: mediaId } }],
    },
  })
  if (sameDownload.docs.length > 0) return

  await payload.delete({
    collection: 'media',
    id: mediaId,
    overrideAccess: true,
    req,
    context: { disableRevalidate: true },
  })
}
