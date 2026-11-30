import { AI_SUMMARIES } from '../../data/mockPapers'
import type { Paper } from '../../types'
import {
  summaryFieldsSchema,
  type SummaryFields,
  type SummaryResponse,
} from '../schemas/summary'

export type ProviderName = 'mock' | 'openai' | 'anthropic' | 'gemini'

export interface SummaryProvider {
  readonly name: ProviderName
  summarize(paper: Paper): Promise<SummaryResponse>
}

const REQUEST_TIMEOUT_MS = 8_000

/** Generic, deterministic copy used when a paper has no curated summary. */
function genericSummary(paper: Paper): SummaryFields {
  const abstractExcerpt = paper.abstract?.trim().slice(0, 240)
  const year = Number.isFinite(paper.year) ? String(paper.year) : 'n.d.'
  const subjectWords = paper.title
    .split(/[^A-Za-z0-9À-ɏ]+/)
    .filter((word) => word.length > 4)
    .slice(0, 4)

  return {
    background: `Ringkasan otomatis untuk "${paper.title}" (${paper.journal}, ${year}). ${
      abstractExcerpt ? `Abstrak: ${abstractExcerpt}${paper.abstract.length > 240 ? '…' : ''}` : ''
    }`.trim(),
    method: 'Analisis dilakukan terhadap abstrak, metadata bibliografik, dan kategori topik yang tersedia pada sumber agregasi.',
    results: `Gambaran awal penelitian ini disusun dari informasi yang dipublikasikan pada ${paper.journal} dan dapat diverifikasi melalui DOI ${paper.doi || 'yang tersedia'}.`,
    keywords: subjectWords.length > 0 ? subjectWords : ['Ringkasan', 'Academic Insights', 'Machine Generated'],
  }
}

/** Always works: curated summaries by paper id, otherwise derived copy. */
export class MockSummaryProvider implements SummaryProvider {
  readonly name: ProviderName = 'mock'

  async summarize(paper: Paper): Promise<SummaryResponse> {
    const fields: SummaryFields = AI_SUMMARIES[paper.id] ?? genericSummary(paper)
    return { ...fields, provider: this.name }
  }
}

/** A configured provider that cannot run still returns the curated/derived mock. */
class WarningMockProvider implements SummaryProvider {
  readonly name: ProviderName = 'mock'
  private readonly mock = new MockSummaryProvider()

  constructor(private readonly warning: string) {}

  async summarize(paper: Paper): Promise<SummaryResponse> {
    return { ...(await this.mock.summarize(paper)), provider: 'mock', warning: this.warning }
  }
}

async function fallback(paper: Paper, warning: string): Promise<SummaryResponse> {
  return new WarningMockProvider(warning).summarize(paper)
}

/** Turn a possible fenced / prose-wrapped LLM response into parsed fields. */
function parseModelJson(text: string): SummaryFields {
  const cleaned = text
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '')

  const start = cleaned.indexOf('{')
  const end = cleaned.lastIndexOf('}')
  const candidate = start >= 0 && end > start ? cleaned.slice(start, end + 1) : cleaned

  const parsed = summaryFieldsSchema.safeParse(JSON.parse(candidate))
  if (!parsed.success) throw new Error('unexpected response shape')
  return parsed.data
}

function buildPrompt(paper: Paper): string {
  return [
    'You are a research assistant. Summarize the paper below in Indonesian.',
    'Return ONLY a JSON object with exactly these keys:',
    '{"background":"...","method":"...","results":"...","keywords":["..."]}',
    '',
    `Title: ${paper.title}`,
    `Authors: ${paper.authors.join(', ')}`,
    `Journal: ${paper.journal} (${paper.year})`,
    `Category: ${paper.category}`,
    `DOI: ${paper.doi}`,
    `Abstract: ${paper.abstract}`,
  ].join('\n')
}

/** Shared fetch/timeout/fallback behavior for the hosted providers. */
abstract class HttpSummaryProvider implements SummaryProvider {
  abstract readonly name: Exclude<ProviderName, 'mock'>

  protected abstract readonly model: string
  protected abstract readonly apiKey: string

  protected abstract request(prompt: string, signal: AbortSignal): Promise<string>

  async summarize(paper: Paper): Promise<SummaryResponse> {
    try {
      const controller = new AbortController()
      const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)
      let text: string
      try {
        text = await this.request(buildPrompt(paper), controller.signal)
      } finally {
        clearTimeout(timeout)
      }

      return { ...parseModelJson(text), provider: this.name }
    } catch (error) {
      const reason =
        error instanceof Error && error.name === 'AbortError'
          ? `timed out after ${REQUEST_TIMEOUT_MS / 1000}s`
          : 'request failed'
      console.warn(`[jurnal-rak/summary] ${this.name} provider ${reason}; falling back to mock.`, error)
      return fallback(paper, `${this.name} provider ${reason}; using mock summary.`)
    }
  }
}

export class OpenAISummaryProvider extends HttpSummaryProvider {
  readonly name = 'openai' as const
  protected readonly model: string
  protected readonly apiKey: string

  constructor(apiKey: string, model: string = process.env.OPENAI_MODEL ?? 'gpt-4o-mini') {
    super()
    this.apiKey = apiKey
    this.model = model
  }

  protected async request(prompt: string, signal: AbortSignal): Promise<string> {
    const response = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      signal,
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify({
        model: this.model,
        messages: [
          { role: 'system', content: 'You return concise JSON only. No markdown.' },
          { role: 'user', content: prompt },
        ],
        temperature: 0.2,
        response_format: { type: 'json_object' },
      }),
    })
    if (!response.ok) throw new Error(`HTTP ${response.status}`)

    const body = (await response.json()) as {
      choices?: Array<{ message?: { content?: string } }>
    }
    const content = body.choices?.[0]?.message?.content
    if (typeof content !== 'string') throw new Error('unexpected response shape')
    return content
  }
}

export class AnthropicSummaryProvider extends HttpSummaryProvider {
  readonly name = 'anthropic' as const
  protected readonly model: string
  protected readonly apiKey: string

  constructor(apiKey: string, model: string = process.env.ANTHROPIC_MODEL ?? 'claude-3-5-haiku-latest') {
    super()
    this.apiKey = apiKey
    this.model = model
  }

  protected async request(prompt: string, signal: AbortSignal): Promise<string> {
    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      signal,
      headers: {
        'content-type': 'application/json',
        'x-api-key': this.apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: this.model,
        max_tokens: 1024,
        messages: [{ role: 'user', content: prompt }],
      }),
    })
    if (!response.ok) throw new Error(`HTTP ${response.status}`)

    const body = (await response.json()) as {
      content?: Array<{ type?: string; text?: string }>
    }
    const text = (body.content ?? [])
      .filter((block) => block.type === 'text' && typeof block.text === 'string')
      .map((block) => block.text as string)
      .join('')
    if (!text) throw new Error('unexpected response shape')
    return text
  }
}

export class GeminiSummaryProvider extends HttpSummaryProvider {
  readonly name = 'gemini' as const
  protected readonly model: string
  protected readonly apiKey: string

  constructor(apiKey: string, model: string = process.env.GEMINI_MODEL ?? 'gemini-2.0-flash') {
    super()
    this.apiKey = apiKey
    this.model = model
  }

  protected async request(prompt: string, signal: AbortSignal): Promise<string> {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      this.model,
    )}:generateContent?key=${encodeURIComponent(this.apiKey)}`

    const response = await fetch(url, {
      method: 'POST',
      signal,
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { responseMimeType: 'application/json', temperature: 0.2 },
      }),
    })
    if (!response.ok) throw new Error(`HTTP ${response.status}`)

    const body = (await response.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>
    }
    const text = (body.candidates?.[0]?.content?.parts ?? [])
      .map((part) => part.text)
      .filter((part): part is string => typeof part === 'string')
      .join('')
    if (!text) throw new Error('unexpected response shape')
    return text
  }
}

/**
 * Selection happens per request (never at import time), so `next build` works
 * with no env vars. Unknown/empty AI_PROVIDER means the deterministic mock.
 */
export function getSummaryProvider(): SummaryProvider {
  switch ((process.env.AI_PROVIDER ?? '').trim().toLowerCase()) {
    case 'openai': {
      const key = process.env.OPENAI_API_KEY
      return key
        ? new OpenAISummaryProvider(key)
        : new WarningMockProvider('OPENAI_API_KEY is not set; using mock summary.')
    }
    case 'anthropic': {
      const key = process.env.ANTHROPIC_API_KEY
      return key
        ? new AnthropicSummaryProvider(key)
        : new WarningMockProvider('ANTHROPIC_API_KEY is not set; using mock summary.')
    }
    case 'gemini': {
      const key = process.env.GEMINI_API_KEY
      return key
        ? new GeminiSummaryProvider(key)
        : new WarningMockProvider('GEMINI_API_KEY is not set; using mock summary.')
    }
    default:
      return new MockSummaryProvider()
  }
}
