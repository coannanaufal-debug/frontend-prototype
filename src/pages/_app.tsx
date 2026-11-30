// src/pages/_app.tsx
import type { AppProps } from 'next/app'
import { MotionConfig } from 'motion/react'
import { SessionProvider } from 'next-auth/react'
import CustomCursor from '../components/animations/CustomCursor'
import ScrollProgress from '../components/animations/ScrollProgress'
import '../styles/globals.css'

export default function App({ Component, pageProps }: AppProps) {
  const { session, ...restPageProps } = pageProps

  return (
    <SessionProvider session={session}>
      <MotionConfig reducedMotion="user">
        <ScrollProgress />
        <CustomCursor />
        <Component {...restPageProps} />
      </MotionConfig>
    </SessionProvider>
  )
}
