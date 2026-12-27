/** Fades colour changes, such as hover. Off for people who prefer reduced motion. */
export const COLOUR_TRANSITION = 'duration-150 motion-safe:transition-colors'

export const FOCUS_OUTLINE =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900'

export const TEXT_LINK = 'font-medium text-slate-900 underline'

export const NAME_LINK = `rounded font-medium hover:underline ${FOCUS_OUTLINE}`

export const TEXT_BOX =
  'w-full min-w-0 rounded-md border border-slate-400 bg-white px-3 text-base placeholder:text-slate-600 sm:text-sm'

export const TEXT_INPUT = `h-11 sm:h-10 ${TEXT_BOX}`

export const MUTED_TEXT = 'text-sm text-slate-600'

export const FILE_INPUT =
  'block min-w-0 max-w-full text-sm text-slate-700 file:mr-3 file:cursor-pointer file:rounded-md file:border-0 file:bg-slate-100 file:px-3 file:py-2 file:text-sm file:font-medium file:text-slate-800 max-sm:file:min-h-11 hover:file:bg-slate-200'
