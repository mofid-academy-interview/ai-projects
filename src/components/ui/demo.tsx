'use client'

import { Card } from './card'
import { Spotlight } from './spotlight'
import { SplineScene } from './splite'

export function SplineSceneBasic() {
  return (
    <Card className="ai-hero-scene relative overflow-hidden">
      <Spotlight />
      <SplineScene scene="https://prod.spline.design/kZDDjO5HuC9GJUM2/scene.splinecode" className="ai-canvas" />
    </Card>
  )
}
