import { useEffect, useState } from 'react'
import { motion, useSpring, useTransform } from 'framer-motion'

export function Spotlight({ surface, size = 380 }: { surface: HTMLElement; size?: number }) {
  const [hover, setHover] = useState(false)
  const x = useSpring(0, { stiffness: 440, damping: 42 })
  const y = useSpring(0, { stiffness: 440, damping: 42 })
  const left = useTransform(x, value => value - size / 2)
  const top = useTransform(y, value => value - size / 2)
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const position = (event: PointerEvent, enter = false) => {
      if (event.pointerType === 'touch') return
      const bounds = surface.getBoundingClientRect()
      const offsetX = event.clientX - bounds.left
      const offsetY = event.clientY - bounds.top
      if (enter) {
        x.jump(offsetX)
        y.jump(offsetY)
      } else {
        x.set(offsetX)
        y.set(offsetY)
      }
      setHover(true)
    }
    const enter = (event: PointerEvent) => position(event, true)
    const move = (event: PointerEvent) => position(event)
    const leave = () => setHover(false)
    surface.addEventListener('pointerenter', enter)
    surface.addEventListener('pointermove', move, { capture: true, passive: true })
    surface.addEventListener('pointerleave', leave)
    return () => {
      surface.removeEventListener('pointerenter', enter)
      surface.removeEventListener('pointermove', move, true)
      surface.removeEventListener('pointerleave', leave)
    }
  }, [surface, x, y])
  return <motion.div className={`ai-spotlight${hover ? ' visible-light' : ''}`} style={{ width: size, height: size, left, top }} />
}
