'use client'

import { Component, lazy, Suspense, type ReactNode } from 'react'
const Spline = lazy(() => import('@splinetool/react-spline'))

class SceneBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  render() { return this.state.failed ? null : this.props.children }
}

type SplineSceneProps = {
  scene: string
  wasmPath?: string
  className?: string
  onReady?: () => void
}

export function SplineScene({ scene, wasmPath, className, onReady }: SplineSceneProps) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return null
  return (
    <SceneBoundary>
      <Suspense fallback={null}>
        <Spline scene={scene} wasmPath={wasmPath} className={className} onLoad={onReady} />
      </Suspense>
    </SceneBoundary>
  )
}
