import type { CollectionConfig } from 'payload'
import path from 'path'
import { fileURLToPath } from 'url'

import { activeOrAuthenticated, adminsAndEditors, authenticatedField } from '@/access'
import { deleteGeneratedThumbnail, generateDownloadThumbnail } from '@/hooks/download-thumbnail'
import { revalidateCollection, revalidateCollectionDelete } from '@/hooks/revalidate'
import { validateDownloadUpload } from '@/lib/uploads'

const filename = fileURLToPath(import.meta.url)
const dirname = path.dirname(filename)

export const Downloads: CollectionConfig = {
  slug: 'downloads',
  labels: {
    singular: 'Materiał do pobrania',
    plural: 'Materiały do pobrania',
  },
  admin: {
    useAsTitle: 'title',
    defaultColumns: ['title', 'filename', 'active', 'displayOrder'],
    group: 'Treści',
    description:
      'Pliki na podstronie „Do pobrania”. Na stronie widać tylko pozycje z zaznaczonym „Aktywny”. Miniatura PDF i zdjęcia powstaje przy zapisie. Własna miniatura ma pierwszeństwo.',
  },
  access: {
    create: adminsAndEditors,
    delete: adminsAndEditors,
    read: activeOrAuthenticated,
    update: adminsAndEditors,
  },
  hooks: {
    beforeOperation: [
      ({ operation, req }) => {
        if ((operation === 'create' || operation === 'update') && req.file) {
          const message = validateDownloadUpload({
            mimetype: req.file.mimetype,
            size: req.file.size,
            name: req.file.name,
            data: req.file.data,
          })
          if (message) throw new Error(message)
        }
      },
    ],
    beforeValidate: [
      ({ data, req, operation }) => {
        if (operation !== 'create' || !data || (typeof data.title === 'string' && data.title.trim())) {
          return data
        }
        const fromFile = req.file?.name?.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').trim()
        if (fromFile) data.title = fromFile
        return data
      },
    ],
    afterChange: [
      generateDownloadThumbnail,
      revalidateCollection(['/do-pobrania'], ['downloads']),
    ],
    afterDelete: [
      deleteGeneratedThumbnail,
      revalidateCollectionDelete(['/do-pobrania'], ['downloads']),
    ],
  },
  upload: {
    staticDir: path.resolve(dirname, '../../downloads'),
    mimeTypes: [
      'application/pdf',
      'application/zip',
      'application/x-zip-compressed',
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/octet-stream',
      'audio/mpeg',
      'audio/mp3',
      'audio/wav',
      'audio/x-wav',
      'audio/wave',
      'audio/mp4',
      'audio/x-m4a',
      'image/jpeg',
      'image/png',
      'image/webp',
      // Guitar Pro 3–5 is plain text. Magic-byte validation still rejects other text files.
      'text/plain',
    ],
    crop: false,
    focalPoint: false,
  },
  fields: [
    {
      name: 'title',
      type: 'text',
      label: 'Tytuł',
      required: true,
    },
    {
      name: 'description',
      type: 'textarea',
      label: 'Opis',
      admin: {
        description: 'Krótko napisz, co jest w pliku. Opis pojawia się obok przycisku pobierania.',
      },
    },
    {
      name: 'active',
      type: 'checkbox',
      label: 'Aktywny',
      defaultValue: true,
      admin: {
        description: 'Aktywna — określa, czy element jest widoczny na stronie.',
      },
    },
    {
      name: 'displayOrder',
      type: 'number',
      label: 'Kolejność',
      defaultValue: 0,
      admin: {
        description: 'Mniejsza liczba oznacza wyższą pozycję na liście.',
        position: 'sidebar',
      },
    },
    {
      type: 'collapsible',
      label: 'Miniatura',
      admin: { initCollapsed: false },
      fields: [
        {
          name: 'manualThumbnail',
          type: 'upload',
          relationTo: 'media',
          label: 'Własna miniatura',
          admin: {
            description:
              'Ma pierwszeństwo na stronie. Usuń ją i zapisz, aby wrócić do miniatury automatycznej albo do ikony.',
          },
        },
        {
          name: 'generatedThumbnail',
          type: 'upload',
          relationTo: 'media',
          label: 'Miniatura automatyczna',
          admin: {
            readOnly: true,
            description:
              'Powstaje przy zapisie PDF-a lub zdjęcia i trafia do Media oraz Cloudflare R2. Nie zastępuje własnej miniatury.',
          },
        },
        {
          name: 'regenerateThumbnail',
          type: 'checkbox',
          label: 'Wygeneruj miniaturę ponownie',
          defaultValue: false,
          access: {
            read: authenticatedField,
          },
          admin: {
            description:
              'Zaznacz i zapisz, aby utworzyć miniaturę od nowa. Własna miniatura zostanie bez zmian. Pole samo się wyłączy po zapisie.',
          },
        },
        {
          name: 'thumbnailStatus',
          type: 'select',
          label: 'Status miniatury',
          defaultValue: 'pending',
          access: {
            read: authenticatedField,
          },
          options: [
            { label: 'Oczekuje', value: 'pending' },
            { label: 'Gotowa', value: 'ready' },
            { label: 'Ikona', value: 'icon' },
            { label: 'Pominięta', value: 'skipped' },
            { label: 'Błąd', value: 'error' },
          ],
          admin: {
            readOnly: true,
            position: 'sidebar',
          },
        },
        {
          name: 'thumbnailError',
          type: 'textarea',
          label: 'Komunikat miniatury',
          access: {
            read: authenticatedField,
          },
          admin: {
            readOnly: true,
            description: 'Wypełnia się tylko wtedy, gdy automatyczna miniatura się nie udała. Plik nadal można pobrać.',
          },
        },
      ],
    },
  ],
}
