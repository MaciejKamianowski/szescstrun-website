import { File, FileArchive, FileAudio, FileMusic, FileText, ImageIcon } from 'lucide-react'

import type { DownloadFileKind } from '@/lib/file-kind'

const icons = {
  pdf: FileText,
  image: ImageIcon,
  audio: FileAudio,
  'guitar-pro': FileMusic,
  archive: FileArchive,
  document: FileText,
  other: File,
} as const

export function FileTypeIcon({ kind }: { kind: DownloadFileKind }) {
  const Icon = icons[kind]
  return <Icon className="h-8 w-8" aria-hidden />
}
