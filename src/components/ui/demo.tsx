'use client'

import { useState } from 'react'
import { Card } from './card'
import { Spotlight } from './spotlight'
import { SplineScene } from './splite'

const assetBase = new URL('./assets/spline/', document.baseURI)

export function SplineSceneBasic() {
  const [ready, setReady] = useState(false)
  return (
    <Card className={`ai-hero-scene relative overflow-hidden${ready ? ' spline-ready' : ''}`}>
      <Spotlight />
      <SplineScene
        scene={new URL('scene.splinecode', assetBase).href}
        wasmPath={assetBase.href}
        className="ai-canvas"
        onReady={() => setReady(true)}
      />
    </Card>
  )
}
