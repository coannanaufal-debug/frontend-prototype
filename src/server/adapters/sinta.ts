// Sinta exposes no usable keyless official API for this prototype. Keep the
// source visible in metadata/status while reporting it as down. Credentials
// are recognized when present; no live endpoint is invented.

import type { Adapter, AdapterResult } from './types'

function hasCredentials(): boolean {
  return [
    process.env.SINTA_API_KEY,
    process.env.SINTA_TOKEN,
    process.env.SINTA_INSTITUTIONAL_TOKEN,
  ].some((value) => typeof value === 'string' && value.trim().length > 0)
}

export const fetchSinta: Adapter = async (): Promise<AdapterResult> => ({
  papers: [],
  status: 'down',
  warning: hasCredentials()
    ? 'Sinta: kredensial terdeteksi, tetapi integrasi penuh masih tertunda; sumber belum tersedia'
    : 'Sinta memerlukan API key/akses institusi; sumber tidak tersedia',
})
