export const COLOUR_TRANSITION = 'motion-safe:duration-150 motion-safe:transition-colors'

export const SUMMARY_BACKGROUND = 'bg-linear-to-br from-slate-950 via-slate-900 to-blue-950'

export const BUTTON_BASE =
  'inline-flex max-w-full items-center justify-center gap-2 rounded-lg align-middle text-sm font-medium disabled:cursor-not-allowed [&>svg]:shrink-0'

export const SECONDARY_BUTTON =
  'border border-slate-300 bg-white text-slate-900 hover:bg-slate-50 active:bg-slate-100 disabled:text-slate-500 disabled:hover:bg-white ' +
  COLOUR_TRANSITION

const HEADER_ACTION = BUTTON_BASE + ' min-h-10 py-2 text-center max-sm:min-h-11'

export const HEADER_LINK = `${HEADER_ACTION} px-3 ${SECONDARY_BUTTON}`

export const HEADER_SHORTCUT = `${HEADER_ACTION} px-2 ${SECONDARY_BUTTON}`

export const FOCUS_OUTLINE =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700'

export const ACTION_BUTTON = `${BUTTON_BASE} min-h-8 px-3 py-1 text-center wrap-anywhere max-sm:min-h-11 ${SECONDARY_BUTTON}`

export const INVERSE_ACTION_BUTTON = `${BUTTON_BASE} min-h-8 border border-white/40 bg-white/10 px-3 py-1 text-white hover:bg-white/20 focus-visible:outline-white max-sm:min-h-11`

export const NAME_LINK =
  'inline-flex min-h-7 max-w-full items-center rounded-md border border-blue-200 bg-blue-50 px-2 py-0.5 align-middle font-medium wrap-anywhere text-blue-900 hover:bg-blue-100'

export const TEXT_BOX =
  'w-full min-w-0 rounded-lg border border-slate-400 bg-white px-3 text-base text-slate-900 placeholder:text-slate-600 disabled:bg-slate-50 disabled:text-slate-600 sm:text-sm'

export const TEXT_INPUT = `h-11 sm:h-10 ${TEXT_BOX}`

export const MUTED_TEXT = 'text-sm text-slate-600'

export const FILE_INPUT =
  'block min-w-0 max-w-full text-sm text-slate-700 file:mr-3 file:cursor-pointer file:rounded-md file:border-0 file:bg-slate-100 file:px-3 file:py-2 file:text-sm file:font-medium file:text-slate-800 max-sm:file:min-h-11 hover:file:bg-slate-200'
