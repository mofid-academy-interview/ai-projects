import { useRef, useEffect, useState } from 'react'
import { motion, useSpring, useTransform } from 'framer-motion'
export function Spotlight({ size = 200 }: { size?: number }) {
  const ref = useRef<HTMLDivElement>(null)
  const [hover, setHover] = useState(false)
  const x = useSpring(0, { bounce: 0 }), y = useSpring(0, { bounce: 0 })
  const left = useTransform(x, value => value - size / 2)
  const top = useTransform(y, value => value - size / 2)
  useEffect(() => {
    const parent = ref.current?.parentElement
    if (!parent || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const move = (event: PointerEvent) => {
      const area = parent.getBoundingClientRect()
      x.set(event.clientX - area.left); y.set(event.clientY - area.top)
      setHover(true)
    }
    const leave = () => setHover(false)
    parent.addEventListener('pointermove', move)
    parent.addEventListener('pointerleave', leave)
    return () => { parent.removeEventListener('pointermove', move); parent.removeEventListener('pointerleave', leave) }
  }, [x, y])
  return <motion.div ref={ref} aria-hidden="true" className={`ai-spotlight ${hover ? 'visible-light' : ''}`} style={{ width: size, height: size, left, top }} />
}
