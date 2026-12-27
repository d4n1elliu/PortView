import { useEffect, useRef, useState } from 'react'

import { messageFrom } from '../../api/client'
import Alert from '../../components/ui/Alert'
import Button from '../../components/ui/Button'
import { dismissWelcome } from '../dashboard/api'

interface Props {
  label: string
  onDismiss: () => void
  primary?: boolean
}

function DismissWelcome({ label, onDismiss, primary }: Props) {
  const request = useRef<AbortController | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => () => request.current?.abort(), [])

  async function dismiss() {
    if (request.current) return
    const controller = new AbortController()
    request.current = controller
    setSaving(true)
    setError('')
    try {
      await dismissWelcome(controller.signal)
      if (!controller.signal.aborted) onDismiss()
    } catch (error) {
      if (controller.signal.aborted) return
      request.current = null
      setSaving(false)
      setError(messageFrom(error, 'Could not save your preference. Please try again.'))
    }
  }

  return (
    <>
      <Button
        className="min-h-10"
        variant={primary ? 'primary' : 'secondary'}
        onClick={dismiss}
        disabled={saving}
      >
        {saving ? 'Saving…' : label}
      </Button>
      {error && <Alert variant="error">{error}</Alert>}
    </>
  )
}

export default DismissWelcome
