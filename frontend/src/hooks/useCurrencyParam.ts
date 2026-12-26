import { useSearchParams } from 'react-router'

export function useCurrencyParam(fallback: string) {
  const [params, setParams] = useSearchParams()
  const code = params.get('currency') ?? ''
  const currency = /^[A-Z]{3}$/.test(code) ? code : fallback
  function setCurrency(next: string) {
    const updated = new URLSearchParams(params)
    if (next) updated.set('currency', next)
    else updated.delete('currency')
    setParams(updated, { replace: true })
  }
  return [currency, setCurrency] as const
}
