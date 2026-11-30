// src/components/AuthModal.tsx
import { useState } from 'react'
import type { FormEvent } from 'react'
import { signIn } from 'next-auth/react'
import { motion, useReducedMotion } from 'motion/react'

interface AuthModalProps {
  isOpen: boolean
  onClose: () => void
}

type AuthMode = 'signIn' | 'register'

function CloseIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M18 6 6 18M6 6l12 12" />
    </svg>
  )
}

export default function AuthModal({ isOpen, onClose }: AuthModalProps) {
  const reduce = useReducedMotion()
  const [mode, setMode] = useState<AuthMode>('signIn')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  if (!isOpen) return null

  const switchMode = (next: AuthMode) => {
    setMode(next)
    setError('')
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (busy) return

    const cleanEmail = email.trim()
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setError('Masukkan email yang valid.')
      return
    }
    if (password.length < 8) {
      setError('Kata sandi minimal 8 karakter.')
      return
    }

    setBusy(true)
    setError('')

    try {
      if (mode === 'register') {
        const response = await fetch('/api/register', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({ email: cleanEmail, password }),
        })

        if (response.status === 501) {
          setError('Pendaftaran belum tersedia. Coba lagi nanti.')
          return
        }
        if (response.status === 409) {
          setError('Email sudah terdaftar.')
          return
        }
        if (!response.ok) {
          setError('Pendaftaran gagal. Periksa data yang dimasukkan.')
          return
        }
      }

      const result = await signIn('credentials', {
        email: cleanEmail,
        password,
        redirect: false,
      })

      if (!result || result.error) {
        setError(mode === 'register' ? 'Akun dibuat, tetapi masuk gagal.' : 'Email atau kata sandi salah.')
        return
      }

      onClose()
    } catch {
      setError('Koneksi tidak tersedia. Coba lagi.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <motion.div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      initial={reduce ? false : { opacity: 0 }}
      animate={{ opacity: 1 }}
    >
      <motion.div
        className="absolute inset-0 bg-slate-900/30"
        onClick={onClose}
        initial={reduce ? false : { opacity: 0 }}
        animate={{ opacity: 1 }}
      />

      <motion.div
        className="relative z-10 w-full max-w-sm rounded-2xl bg-white p-6 shadow-xl"
        initial={reduce ? false : { opacity: 0, scale: 0.96, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ type: 'spring', stiffness: 320, damping: 26 }}
        role="dialog"
        aria-modal="true"
        aria-label="Masuk ke Jurnal Rak"
      >
        <div className="mb-4 flex items-center justify-between border-b border-slate-100 pb-3">
          <h3 className="font-semibold text-slate-900 text-base">
            {mode === 'signIn' ? 'Masuk' : 'Daftar Akun'}
          </h3>
          <button
            onClick={onClose}
            className="p-1.5 rounded-md text-slate-500 hover:bg-slate-100 transition"
            aria-label="Tutup masuk"
          >
            <CloseIcon />
          </button>
        </div>

        <div className="mb-4 flex gap-2 border-b border-slate-100 pb-2">
          {([['signIn', 'Masuk'], ['register', 'Daftar']] as const).map(([value, label]) => (
            <button
              key={value}
              type="button"
              onClick={() => switchMode(value)}
              className={`rounded-full px-3 py-1 text-xs font-medium uppercase tracking-wide transition ${
                mode === value ? 'bg-ink text-cream' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
              aria-pressed={mode === value}
            >
              {label}
            </button>
          ))}
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-slate-600">Email</span>
            <input
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              autoComplete="email"
              placeholder="nama@email.com"
              className="w-full rounded-md border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-accent/40"
            />
          </label>

          <label className="block">
            <span className="mb-1 block text-xs font-medium text-slate-600">Kata Sandi</span>
            <input
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoComplete={mode === 'signIn' ? 'current-password' : 'new-password'}
              placeholder="Minimal 8 karakter"
              className="w-full rounded-md border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-accent/40"
            />
          </label>

          {error && (
            <p className="text-xs text-red-600" role="alert">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-lg bg-primary px-4 py-2.5 text-sm font-medium text-white transition hover:bg-blue-900 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {busy ? 'Memproses…' : mode === 'signIn' ? 'Masuk' : 'Daftar'}
          </button>
        </form>
      </motion.div>
    </motion.div>
  )
}
