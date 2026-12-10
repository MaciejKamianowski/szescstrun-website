import type { Access, FieldAccess, Where } from 'payload'

import type { User } from '@/payload-types'

export const isAdmin = (user?: User | null): boolean => user?.role === 'admin'

export const isEditor = (user?: User | null): boolean =>
  user?.role === 'editor' || user?.role === 'admin'

export const authenticated: Access = ({ req: { user } }) => Boolean(user)

export const authenticatedField: FieldAccess = ({ req: { user } }) => Boolean(user)

/** Publiczny odczyt tylko opublikowanych i aktywnych voucherów. */
export const publishedActiveOrAuthenticated: Access = ({ req: { user } }) => {
  if (user) return true

  const where: Where = {
    and: [{ _status: { equals: 'published' } }, { isActive: { equals: true } }],
  }
  return where
}

export const admins: Access = ({ req: { user } }) => isAdmin(user as User | null)

export const adminsAndEditors: Access = ({ req: { user } }) => isEditor(user as User | null)

export const anyone: Access = () => true

export const adminsField: FieldAccess = ({ req: { user } }) => isAdmin(user as User | null)

export const publishedOrAuthenticated: Access = ({ req: { user } }) => {
  if (user) return true

  return {
    _status: {
      equals: 'published',
    },
  }
}

/** Publiczny odczyt tylko aktywnych rekordów; zalogowani widzą wszystkie. */
export const activeOrAuthenticated: Access = ({ req: { user } }) => {
  if (user) return true

  return {
    active: {
      equals: true,
    },
  }
}

/** Publiczny odczyt tylko zatwierdzonych opinii; zalogowani widzą wszystkie. */
export const approvedOrAuthenticated: Access = ({ req: { user } }) => {
  if (user) return true

  return {
    approved: {
      equals: true,
    },
  }
}
