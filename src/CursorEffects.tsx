import { useEffect, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import type { CursorEffect } from './types'

type ShootingStarPalette = { primary: string; secondary: string; highlight: string }

const palettes: Record<CursorEffect, ShootingStarPalette> = {
  'lime-geometric': { primary: '#93E143', secondary: '#F6F8F1', highlight: '#293124' },
  'golden-sparks': { primary: '#FFD36C', secondary: '#F5A623', highlight: '#FFF3C4' },
  'crescent-stars': { primary: '#D7B55A', secondary: '#49A67F', highlight: '#FFF1B7' },
  'kolam-spark': { primary: '#E6A629', secondary: '#C85E35', highlight: '#FFF2D2' },
  'color-powder': { primary: '#F246A5', secondary: '#37BFD0', highlight: '#FFD84B' },
  'floral-petals': { primary: '#E7B842', secondary: '#72A444', highlight: '#FFF3CF' },
  'floral-glow': { primary: '#E4B72F', secondary: '#84B83E', highlight: '#FFF5D0' },
  'snow-starlight': { primary: '#F8F5E8', secondary: '#2F7650', highlight: '#E7D39B' },
  'hearts-petals': { primary: '#E77292', secondary: '#8D2945', highlight: '#F2D4BF' },
  'golden-rings': { primary: '#E6D2A8', secondary: '#C9A65B', highlight: '#FFF8E8' },
  'friendship-confetti': { primary: '#EB765B', secondary: '#61A9C8', highlight: '#F0C94E' },
  'tricolor-light': { primary: '#FF9933', secondary: '#138808', highlight: '#F8F7EF' },
  'tricolor-ribbon': { primary: '#FF9933', secondary: '#138808', highlight: '#F8F7EF' },
  'luna-celebration': { primary: '#93E143', secondary: '#D8B15B', highlight: '#F7F5E9' },
  'theme-sparkle': { primary: '#E0C36A', secondary: '#93E143', highlight: '#FFFFFF' },
}

const starPath = 'M12 0.8C12.8 7.3 16.7 11.2 23.2 12C16.7 12.8 12.8 16.7 12 23.2C11.2 16.7 7.3 12.8 0.8 12C7.3 11.2 11.2 7.3 12 0.8Z'

export default function CursorEffects({ effect, enabled }: { effect: CursorEffect; enabled: boolean }) {
  const tileRef = useRef<HTMLDivElement>(null)
  const clickRef = useRef<HTMLSpanElement>(null)
  const [motionAllowed, setMotionAllowed] = useState(() => !window.matchMedia('(prefers-reduced-motion: reduce)').matches && window.matchMedia('(hover: hover) and (pointer: fine)').matches)
  const palette = palettes[effect] || palettes['theme-sparkle']
  const gradientId = `shooting-star-${effect}`

  useEffect(() => {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
    const pointer = window.matchMedia('(hover: hover) and (pointer: fine)')
    const update = () => setMotionAllowed(!reduced.matches && pointer.matches)
    update(); reduced.addEventListener('change', update); pointer.addEventListener('change', update)
    return () => { reduced.removeEventListener('change', update); pointer.removeEventListener('change', update) }
  }, [])

  useEffect(() => {
    const tile = tileRef.current
    const clickMark = clickRef.current
    if (!tile || !clickMark || !enabled || !motionAllowed) return
    const target = { x: 0, y: 0 }
    const current = { x: 0, y: 0 }
    let angle = 0
    let frame = 0
    let fadeTimer = 0
    let positioned = false

    const render = () => {
      current.x += (target.x - current.x) * .42
      current.y += (target.y - current.y) * .42
      tile.style.transform = `translate3d(${current.x - 39}px, ${current.y - 10}px, 0) rotate(${angle}deg)`
      if (Math.abs(target.x - current.x) + Math.abs(target.y - current.y) > .18) frame = requestAnimationFrame(render)
      else frame = 0
    }
    const move = (event: PointerEvent) => {
      if (event.pointerType && event.pointerType !== 'mouse') return
      const dx = event.clientX - target.x
      const dy = event.clientY - target.y
      if (positioned && Math.hypot(dx, dy) > 1.5) angle = Math.atan2(dy, dx) * 180 / Math.PI
      target.x = event.clientX; target.y = event.clientY
      if (!positioned) { current.x = target.x; current.y = target.y; positioned = true }
      tile.dataset.active = 'true'
      window.clearTimeout(fadeTimer)
      fadeTimer = window.setTimeout(() => { tile.dataset.active = 'false' }, 150)
      if (!frame) frame = requestAnimationFrame(render)
    }
    const click = (event: PointerEvent) => {
      if (event.pointerType && event.pointerType !== 'mouse') return
      clickMark.style.left = `${event.clientX}px`
      clickMark.style.top = `${event.clientY}px`
      clickMark.getAnimations().forEach((animation) => animation.cancel())
      clickMark.animate([
        { opacity: .76, transform: 'translate(-50%, -50%) scale(.72) rotate(-12deg)' },
        { opacity: 0, transform: 'translate(-50%, -50%) scale(1.28) rotate(10deg)' },
      ], { duration: 280, easing: 'cubic-bezier(.16,1,.3,1)' })
    }
    const visibility = () => {
      if (!document.hidden) return
      tile.dataset.active = 'false'
      if (frame) cancelAnimationFrame(frame)
      frame = 0
    }
    window.addEventListener('pointermove', move, { passive: true })
    window.addEventListener('pointerdown', click, { passive: true })
    document.addEventListener('visibilitychange', visibility)
    return () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerdown', click)
      document.removeEventListener('visibilitychange', visibility)
      window.clearTimeout(fadeTimer)
      if (frame) cancelAnimationFrame(frame)
      tile.dataset.active = 'false'
    }
  }, [effect, enabled, motionAllowed])

  if (!enabled || !motionAllowed) return null
  const style = { '--cursor-primary': palette.primary, '--cursor-secondary': palette.secondary, '--cursor-highlight': palette.highlight } as CSSProperties
  return <div className="festival-cursor-effect shooting-star-layer" data-cursor-effect={effect} style={style} aria-hidden="true">
    <div ref={tileRef} className="shooting-star-tile" data-active="false"><span className="shooting-star-tail"><i /></span><svg className="shooting-star-head" viewBox="0 0 24 24"><defs><linearGradient id={gradientId} x1="2" y1="20" x2="21" y2="3"><stop stopColor={palette.secondary} /><stop offset=".54" stopColor={palette.primary} /><stop offset="1" stopColor={palette.highlight} /></linearGradient></defs><path d={starPath} fill={`url(#${gradientId})`} /></svg></div>
    <span ref={clickRef} className="shooting-star-click"><svg viewBox="0 0 24 24"><path d={starPath} /></svg></span>
  </div>
}
