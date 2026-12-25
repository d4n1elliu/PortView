/** Backend address. Override it with VITE_API_URL in frontend/.env. */
export const API_URL: string = import.meta.env.VITE_API_URL ?? 'http://localhost:8000'

export const APP_NAME = 'PortView'
export const APP_TAGLINE = 'Track holdings, analyse performance and explore research with AI.'
export const APP_DISCLAIMER = 'A fictional fund. No real client data.'

export const LOCALE = 'en-AU'
export const DEFAULT_CURRENCY = 'AUD'

export const PAGE_SIZE = 25

export const IMPORT_HISTORY_SIZE = 10

export const SECURITY_TRADES_LIMIT = 500

export const MIN_PASSWORD_LENGTH = 12

export const RESEARCH_FILE_TYPES = ['.pdf', '.md', '.txt']
export const RESEARCH_MAX_FILE_BYTES = 10 * 1024 * 1024
