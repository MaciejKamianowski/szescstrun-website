import { getPayload } from 'payload'

import config from '@payload-config'
import {
  buildVoucherEmailDetails,
  buildVoucherInquirySubject,
  publicVoucherWhere,
  VOUCHER_SLUG_PATTERN,
  type VoucherInquirySource,
} from '@/lib/vouchers'

export async function lookupPublicVoucher(slug: string): Promise<VoucherInquirySource | null> {
  if (!VOUCHER_SLUG_PATTERN.test(slug) || slug.length > 120) return null

  const payload = await getPayload({ config })
  const result = await payload.find({
    collection: 'vouchers',
    where: publicVoucherWhere({ slug: { equals: slug } }),
    limit: 1,
    depth: 0,
    overrideAccess: false,
  })

  const voucher = result.docs[0]
  if (!voucher?.title || !voucher.slug) return null

  return {
    title: voucher.title,
    slug: voucher.slug,
    price: voucher.price,
    lessonCount: voucher.lessonCount,
    lessonDurationMinutes: voucher.lessonDurationMinutes,
    validityDescription: voucher.validityDescription,
  }
}

export { buildVoucherEmailDetails, buildVoucherInquirySubject }
