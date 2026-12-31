const HTML_ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
}

export function escapeHtml(value: string): string {
  return String(value).replaceAll(/[&<>"']/g, (char) => HTML_ESCAPES[char] ?? char)
}

export function csvCell(value: unknown): string {
  const raw = String(value ?? '')
  const safe = /^(?:[\t\r\n]|[\s\uFEFF]*[=+@-])/.test(raw) ? `'${raw}` : raw
  return `"${safe.replaceAll('"', '""')}"`
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  try {
    anchor.click()
  } finally {
    URL.revokeObjectURL(url)
  }
}
