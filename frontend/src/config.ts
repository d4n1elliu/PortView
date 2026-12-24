// App-wide settings. Change a value here and it applies everywhere.

/** Backend address. Override it with VITE_API_URL in frontend/.env. */
export const API_URL: string = import.meta.env.VITE_API_URL ?? 'http://localhost:8000'

export const APP_NAME = 'PortView'
export const APP_TAGLINE = 'Track holdings, analyse performance and explore research with AI.'
export const APP_DISCLAIMER = 'A fictional fund. No real client data.'

/** Controls how dates and numbers are written, for example 16 Mar 2026. */
export const LOCALE = 'en-AU'
export const DEFAULT_CURRENCY = 'AUD'

/** Rows shown per page in tables. */
export const PAGE_SIZE = 25

export const IMPORT_HISTORY_SIZE = 10

export const SECURITY_TRADES_LIMIT = 500

export const MIN_PASSWORD_LENGTH = 12

export const RESEARCH_FILE_TYPES = ['.pdf', '.md', '.txt']
export const RESEARCH_MAX_FILE_BYTES = 10 * 1024 * 1024
