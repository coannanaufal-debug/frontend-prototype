// Scopus has no usable keyless official API in this prototype. We deliberately
// do not invent a live call: the adapter reports a down status with an explicit
// warning so the UI can explain the missing source to the user.

import type { Adapter, AdapterResult } from './types'

export const fetchScopus: Adapter = async (): Promise<AdapterResult> => ({
  papers: [],
  status: 'down',
  warning: 'Scopus memerlukan API key/akses institusi; sumber tidak tersedia',
})
