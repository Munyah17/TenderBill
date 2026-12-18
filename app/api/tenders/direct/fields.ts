import 'server-only'

import { ApiError, email, requiredText, text } from '@/lib/workspace-api'

const isoTimestamp = (value: unknown, key: string) => {
  const stamp = new Date(text(value, key))
  if (Number.isNaN(stamp.getTime())) throw new ApiError(400, `${key} must be an ISO timestamp`)
  return stamp.toISOString()
}

const stringList = (value: unknown, key: string) => {
  if (!Array.isArray(value)) throw new ApiError(400, `${key} must be a list`)
  return value.map((entry) => requiredText(entry, key))
}

const contactEmail = (value: unknown, key: string) => {
  const result = text(value, key)
  return result ? email(result, key) : ''
}

// Editable fields shared by POST (create) and PATCH (edit while pending).
export const directFields = {
  title: text,
  reference: text,
  procuring_entity: text,
  description: text,
  category_names: stringList,
  closing_ts: (value: unknown, key: string) => (value === null || value === '' ? null : isoTimestamp(value, key)),
  closing_date: text,
  delivery_location: text,
  contact_email: contactEmail,
  contact_phone: text,
}
