import { useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router'

function tokenFrom(hash: string) {
  if (!hash) return undefined
  const token = new URLSearchParams(hash.slice(1)).get('token') ?? ''
  return /^[A-Za-z0-9_-]{43}$/.test(token) ? token : ''
}

export function useEmailLink() {
  const { hash, pathname } = useLocation()
  const navigate = useNavigate()
  const [token, setToken] = useState(() => tokenFrom(hash))

  useEffect(() => {
    if (hash) void navigate(pathname, { replace: true })
  }, [hash, navigate, pathname])

  // Remove the fragment and remount the form when a second link opens in this tab.
  if (hash) {
    const next = tokenFrom(hash)
    if (token !== next) setToken(next)
  }
  return { token, clearing: Boolean(hash), clearToken: () => setToken(undefined) }
}
