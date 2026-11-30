// Google Scholar has no official public API. Results labelled "Google Scholar"
// in the UI actually come from OpenAlex (see aggregate.ts and normalize.ts);
// this stub keeps the contract's source status honest.

import type { Adapter, AdapterResult } from './types'

export const fetchGoogleScholar: Adapter = async (): Promise<AdapterResult> => ({
  papers: [],
  status: 'down',
  warning: 'Google Scholar memerlukan API key/akses institusi; sumber tidak tersedia',
})
