import type { CollectionConfig } from 'payload'

import { adminsAndEditors, publishedActiveOrAuthenticated } from '@/access'
import { revalidateCollection, revalidateCollectionDelete } from '@/hooks/revalidate'
import { slugify } from '@/lib/utils'
import {
  validateOptionalInteger,
  validateOptionalPrice,
  validateSortOrder,
} from '@/lib/vouchers'

export const Vouchers: CollectionConfig = {
  slug: 'vouchers',
  labels: {
    singular: 'Voucher prezentowy',
    plural: 'Vouchery prezentowe',
  },
  admin: {
    useAsTitle: 'title',
    defaultColumns: ['title', 'price', 'isActive', 'showOnHomepage', 'sortOrder', '_status'],
    group: 'Treści',
    description:
      'Oferta voucherów na lekcje. Na stronie widać tylko opublikowane i aktywne vouchery. To prezentacja oferty i kontakt — bez płatności.',
    preview: () => '/vouchery',
  },
  versions: {
    drafts: {
      autosave: {
        interval: 2000,
      },
    },
    maxPerDoc: 25,
  },
  access: {
    create: adminsAndEditors,
    delete: adminsAndEditors,
    read: publishedActiveOrAuthenticated,
    update: adminsAndEditors,
  },
  fields: [
    {
      name: 'title',
      type: 'text',
      label: 'Nazwa',
      required: true,
    },
    {
      name: 'slug',
      type: 'text',
      label: 'Adres',
      required: true,
      unique: true,
      index: true,
      admin: {
        position: 'sidebar',
        description: 'Identyfikator używany w linku kontaktowym. Tworzy się z nazwy i można go poprawić.',
      },
      hooks: {
        beforeValidate: [
          ({ value, data }) => {
            if (typeof value === 'string' && value.trim()) return slugify(value)
            if (typeof data?.title === 'string' && data.title.trim()) return slugify(data.title)
            return value
          },
        ],
      },
    },
    {
      name: 'description',
      type: 'textarea',
      label: 'Opis',
      required: true,
    },
    {
      name: 'image',
      type: 'upload',
      relationTo: 'media',
      label: 'Grafika',
      required: true,
      admin: {
        description: 'Zdjęcie lub grafika vouchera. Najpierw dodaj plik w Media.',
      },
    },
    {
      name: 'price',
      type: 'number',
      label: 'Cena (zł)',
      min: 0,
      admin: {
        description: 'Opcjonalna cena brutto w złotych, na przykład 400. Puste pole ukrywa cenę na stronie.',
        step: 0.01,
      },
      validate: (value: unknown) => validateOptionalPrice(value),
    },
    {
      name: 'lessonCount',
      type: 'number',
      label: 'Liczba lekcji',
      min: 1,
      admin: {
        description: 'Opcjonalnie. Puste pole ukrywa tę informację na stronie.',
      },
      validate: (value: unknown) => validateOptionalInteger(value, 'Liczba lekcji', 1, 500),
    },
    {
      name: 'lessonDurationMinutes',
      type: 'number',
      label: 'Czas jednej lekcji (minuty)',
      min: 1,
      admin: {
        description: 'Opcjonalnie. Puste pole ukrywa tę informację na stronie.',
      },
      validate: (value: unknown) => validateOptionalInteger(value, 'Czas lekcji', 1, 480),
    },
    {
      name: 'validityDescription',
      type: 'textarea',
      label: 'Ważność',
      admin: {
        description: 'Opcjonalna informacja, jak długo voucher jest ważny. Puste pole się nie wyświetla.',
      },
    },
    {
      name: 'terms',
      type: 'textarea',
      label: 'Warunki realizacji',
      admin: {
        description: 'Opcjonalne warunki. Puste pole się nie wyświetla.',
      },
    },
    {
      name: 'contactButtonLabel',
      type: 'text',
      label: 'Tekst przycisku',
      defaultValue: 'Zapytaj o voucher',
      admin: {
        description: 'Przycisk prowadzi do formularza kontaktowego z uzupełnionym tematem.',
      },
    },
    {
      name: 'showOnHomepage',
      type: 'checkbox',
      label: 'Pokaż na stronie głównej',
      defaultValue: false,
      admin: {
        position: 'sidebar',
        description:
          'Voucher pojawi się na stronie głównej tylko wtedy, gdy jest opublikowany, aktywny i to pole jest zaznaczone.',
      },
    },
    {
      name: 'sortOrder',
      type: 'number',
      label: 'Kolejność',
      defaultValue: 0,
      admin: {
        position: 'sidebar',
        description: 'Mniejsza liczba oznacza wyższą pozycję na liście.',
      },
      validate: (value: unknown) => validateSortOrder(value),
    },
    {
      name: 'isActive',
      type: 'checkbox',
      label: 'Aktywny',
      defaultValue: true,
      admin: {
        position: 'sidebar',
        description: 'Odznacz, aby tymczasowo ukryć voucher bez usuwania go.',
      },
    },
  ],
  hooks: {
    afterChange: [revalidateCollection(['/', '/vouchery'], ['vouchers'])],
    afterDelete: [revalidateCollectionDelete(['/', '/vouchery'], ['vouchers'])],
  },
}
