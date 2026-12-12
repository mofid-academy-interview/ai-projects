import { Component, lazy, Suspense, type ReactNode } from 'react'
const Spline = lazy(() => import('@splinetool/react-spline'))

class SceneBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  render() { return this.state.failed ? null : this.props.children }
}

export function SplineScene({ scene, className }: { scene: string; className?: string }) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return null
  return <SceneBoundary><Suspense fallback={<div className="scene-loading" role="status">در حال بارگذاری صحنهٔ سه‌بعدی…</div>}><Spline scene={scene} className={className} /></Suspense></SceneBoundary>
}
