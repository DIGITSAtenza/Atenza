function isElement(target: EventTarget | null): target is Element {
  return !!target && 'closest' in target && 'matches' in target
}

// Track edited controls without copying field contents, including passwords, into storage.
export function observeDrafts() {
  const changed = new Set<Element>()
  function edit(event: Event) {
    const field = event.target
    if (!isElement(field) || !field.closest('main, dialog') ||
        field.closest('.campus-org-switch') || !field.matches('input:not([type="search"]), textarea, select, [contenteditable="true"]')) { return }
    changed.add(field)
  }
  function reset(event: Event) {
    const form = event.target
    if (isElement(form) && form.tagName === 'FORM') {
      for (const field of changed) { if (form.contains(field)) { changed.delete(field) } }
    }
  }
  document.addEventListener('input', edit, true)
  document.addEventListener('change', edit, true)
  document.addEventListener('reset', reset, true)
  return {
    dirty: () => {
      for (const field of changed) { if (!field.isConnected) { changed.delete(field) } }
      return changed.size > 0
    },
    clear: () => changed.clear(),
    close() {
      document.removeEventListener('input', edit, true)
      document.removeEventListener('change', edit, true)
      document.removeEventListener('reset', reset, true)
      changed.clear()
    },
  }
}
