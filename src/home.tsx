import { createRoot } from 'react-dom/client'
import { LiquidNavbar, NimbusIcons } from './components/ui/liquid-glass-navbar'
import { Card } from './components/ui/card'
import { Spotlight } from './components/ui/spotlight'
import { SplineScene } from './components/ui/splite'

const nav = document.getElementById('liquid-nav')
if (nav) createRoot(nav).render(<LiquidNavbar tone="light" sound={false} items={[
  {label:'خانه', href:'./', icon:NimbusIcons.home, fx:'glow'},
  {label:'پروژه‌ها', href:'./#project-list', icon:NimbusIcons.globe, fx:'spin'},
]} />)

const hero = document.getElementById('interactive-hero')
if (hero) createRoot(hero).render(
  <Card className="ai-hero relative overflow-hidden">
    <Spotlight />
    <div className="ai-hero-copy"><h1>پروژه‌های هوش مصنوعی</h1><a className="button secondary" href="#project-list">مشاهدهٔ پروژه‌ها</a></div>
    <div className="ai-hero-scene" aria-hidden="true">
      <SplineScene scene="https://prod.spline.design/kZDDjO5HuC9GJUM2/scene.splinecode" className="ai-canvas" />
    </div>
  </Card>
)
