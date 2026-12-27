import { useEffect, useId, useRef, useState } from 'react'

export function useHeaderDisclosure() {
  const [open, setOpen] = useState(false)
  const panelId = useId()
  const container = useRef<HTMLDivElement>(null)
  const toggle = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!open) return

    function closeOutside(event: Event) {
      if (event.target instanceof Node && !container.current?.contains(event.target)) {
        setOpen(false)
      }
    }

    function handleKey(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setOpen(false)
        toggle.current?.focus()
      }
    }

    // Match Tailwind's xl breakpoint so the menu stays closed after rotating back.
    const desktop = window.matchMedia('(min-width: 80rem)')
    const close = () => setOpen(false)
    desktop.addEventListener('change', close)
    document.addEventListener('pointerdown', closeOutside)
    document.addEventListener('focusin', closeOutside)
    document.addEventListener('keydown', handleKey)
    return () => {
      desktop.removeEventListener('change', close)
      document.removeEventListener('pointerdown', closeOutside)
      document.removeEventListener('focusin', closeOutside)
      document.removeEventListener('keydown', handleKey)
    }
  }, [open])
  return { open, setOpen, panelId, container, toggle }
}
