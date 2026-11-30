// Sinta exposes no usable keyless official API for this prototype. Keep the
// source visible in metadata/status while reporting it as down.

import type { Adapter, AdapterResult } from './types'

export const fetchSinta: Adapter = async (): Promise<AdapterResult> => ({
  papers: [],
  status: 'down',
  warning: 'Sinta memerlukan API key/akses institusi; sumber tidak tersedia',
})
