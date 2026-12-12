import { createRoot } from 'react-dom/client'
import { LiquidNavbar, NimbusIcons } from './components/ui/liquid-glass-navbar'
import { SplineSceneBasic } from './components/ui/demo'

const nav = document.getElementById('liquid-nav')
if (nav) createRoot(nav).render(<LiquidNavbar tone="dark" sound={false} items={[
  {label:'خانه', href:'./', icon:NimbusIcons.home, fx:'glow'},
  {label:'پروژه‌ها', href:'./#project-list', icon:NimbusIcons.globe, fx:'spin'},
]} />)

const hero = document.getElementById('interactive-hero')
if (hero) createRoot(hero).render(<SplineSceneBasic />)
