export const COLOUR_TRANSITION = 'motion-safe:duration-150 motion-safe:transition-colors'

export const SUMMARY_BACKGROUND = 'bg-linear-to-br from-slate-950 via-slate-900 to-blue-950'

const HEADER_ACTION =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-lg text-sm font-medium sm:min-h-10'

export const HEADER_LINK =
  HEADER_ACTION + ' border border-slate-300 bg-white px-3 hover:bg-slate-50'

export const HEADER_SHORTCUT = HEADER_ACTION + ' px-2 text-slate-700 hover:bg-slate-100'

export const FOCUS_OUTLINE =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700'

export const TEXT_LINK =
  'font-medium text-slate-900 underline underline-offset-4 hover:text-blue-800'

export const NAME_LINK = `rounded font-medium hover:underline ${FOCUS_OUTLINE}`

export const TEXT_BOX =
  'w-full min-w-0 rounded-lg border border-slate-400 bg-white px-3 text-base text-slate-900 placeholder:text-slate-600 disabled:bg-slate-50 disabled:text-slate-600 sm:text-sm'

export const TEXT_INPUT = `h-11 sm:h-10 ${TEXT_BOX}`

export const MUTED_TEXT = 'text-sm text-slate-600'

export const FILE_INPUT =
  'block min-w-0 max-w-full text-sm text-slate-700 file:mr-3 file:cursor-pointer file:rounded-md file:border-0 file:bg-slate-100 file:px-3 file:py-2 file:text-sm file:font-medium file:text-slate-800 max-sm:file:min-h-11 hover:file:bg-slate-200'
