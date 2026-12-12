'use client'

import { Card } from './card'
import { Spotlight } from './spotlight'
import { SplineScene } from './splite'

export function SplineSceneBasic() {
  return (
    <Card className="ai-hero relative overflow-hidden">
      <Spotlight />
      <div className="ai-hero-copy">
        <h1>پروژه‌های هوش مصنوعی</h1>
        <a className="button secondary" href="#project-list">مشاهدهٔ پروژه‌ها</a>
      </div>
      <div className="ai-hero-scene">
        <SplineScene scene="https://prod.spline.design/kZDDjO5HuC9GJUM2/scene.splinecode" className="ai-canvas" />
      </div>
    </Card>
  )
}
