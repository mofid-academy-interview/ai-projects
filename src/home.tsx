import { createRoot } from 'react-dom/client'
import { LiquidNavbar, NimbusIcons } from './components/ui/liquid-glass-navbar'
import { SplineSceneBasic } from './components/ui/demo'
import { Spotlight } from './components/ui/spotlight'

const nav = document.getElementById('liquid-nav')
const links = [
  {label:'خانه', href:'./', icon:NimbusIcons.home, fx:'glow'},
  {label:'پروژه‌ها', href:'./#project-list', icon:NimbusIcons.globe, fx:'spin'},
] as const
if (nav) {
  const navRoot = createRoot(nav)
  const renderNav = () => {
    const tone = document.documentElement.dataset.theme === 'light' ? 'light' : 'dark'
    navRoot.render(<LiquidNavbar tone={tone} sound={false} items={[...links]} />)
  }
  renderNav()
  new MutationObserver(renderNav).observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-theme'],
  })
}

const hero = document.getElementById('interactive-hero')
if (hero) createRoot(hero).render(<SplineSceneBasic />)

const spotlight = document.getElementById('hero-light')
const heroSurface = spotlight?.parentElement
if (spotlight && heroSurface) createRoot(spotlight).render(<Spotlight surface={heroSurface} />)
