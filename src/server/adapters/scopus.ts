// Scopus has no usable keyless official API in this prototype. We deliberately
// do not invent a live endpoint. Credentials are recognized when present so the
// source is "credential-ready", but full integration remains pending.

import type { Adapter, AdapterResult } from './types'

function hasCredentials(): boolean {
  return [
    process.env.SCOPUS_API_KEY,
    process.env.SCOPUS_TOKEN,
    process.env.SCOPUS_INSTITUTIONAL_TOKEN,
  ].some((value) => typeof value === 'string' && value.trim().length > 0)
}

export const fetchScopus: Adapter = async (): Promise<AdapterResult> => ({
  papers: [],
  status: 'down',
  warning: hasCredentials()
    ? 'Scopus: kredensial terdeteksi, tetapi integrasi penuh masih tertunda; sumber belum tersedia'
    : 'Scopus memerlukan API key/akses institusi; sumber tidak tersedia',
})
