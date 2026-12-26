import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { CircleOff, Snowflake, Sparkle, Star } from 'lucide-react'
import ChristmasHat from './ChristmasHat'
import { Bell, Lantern } from './CharmArt'
import './charm.css'

const charms = {
  hat: { label: '圣诞帽', art: ChristmasHat, particle: Snowflake, effect: '飘雪' },
  lantern: { label: '红灯笼', art: Lantern, particle: Star, effect: '点灯' },
  bell: { label: '金铃铛', art: Bell, particle: Sparkle, effect: '摇铃' },
}
export type CharmId = keyof typeof charms | 'none'
type Props = { value: CharmId; onChange: (id: CharmId) => void }
const choices: CharmId[] = [...(Object.keys(charms) as (keyof typeof charms)[]), 'none']

export function readCharm(charm: unknown, old: unknown): CharmId {
  return choices.find((item) => item === charm) ?? (old === false ? 'none' : 'hat')
}

export function CharmPicker({ value, onChange }: Props) {
  return (
    <div className="charm-options" role="group" aria-label="选择挂饰">
      {choices.map((id) => {
        const { label, art: Art } = id === 'none' ? { label: '不挂', art: CircleOff } : charms[id]
        return (
          <button key={id} type="button" aria-pressed={value === id} onClick={() => onChange(id)}>
            <Art />
            {label}
          </button>
        )
      })}
    </div>
  )
}

export default function Charm({ value, onChange }: Props) {
  const [menu, setMenu] = useState(false)
  const [burst, setBurst] = useState(0)
  const trigger = useRef<HTMLButtonElement>(null)
  const anchor = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!menu) return
    function dismiss(e: PointerEvent) {
      if (!anchor.current?.contains(e.target as Node)) setMenu(false)
    }
    function escape(e: KeyboardEvent) {
      if (e.key !== 'Escape') return
      e.preventDefault()
      setMenu(false)
      trigger.current?.focus()
    }
    document.addEventListener('pointerdown', dismiss, true)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', dismiss, true)
      document.removeEventListener('keydown', escape)
    }
  }, [menu])

  if (value === 'none') return null
  const { label, art: Art, particle: Particle, effect } = charms[value]
  function play() {
    setMenu(false)
    setBurst((n) => n + 1)
  }
  function open() {
    setMenu(true)
    requestAnimationFrame(() =>
      anchor.current
        ?.querySelector<HTMLButtonElement>('button[aria-pressed=true]')
        ?.focus({ preventScroll: true }),
    )
  }
  return (
    <div
      className={'charm charm-' + value}
      ref={anchor}
      onBlur={(e) => {
        if (menu && !e.currentTarget.contains(e.relatedTarget)) setMenu(false)
      }}
    >
      <button
        ref={trigger}
        type="button"
        className="charm-trigger"
        aria-label={label}
        aria-expanded={menu}
        aria-haspopup="dialog"
        title={label + ' · 点击' + effect + '，右键更换挂饰'}
        onMouseDown={(e) => {
          if (e.button === 0) e.preventDefault()
        }}
        onClick={play}
        onContextMenu={(e) => {
          e.preventDefault()
          e.stopPropagation()
          open()
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' || e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) {
            e.preventDefault()
            open()
          }
        }}
      >
        <span
          key={value + burst}
          className={burst ? 'charm-art playing' : 'charm-art'}
          onAnimationEnd={(event) => {
            if (event.target === event.currentTarget) setBurst(0)
          }}
        >
          <Art />
          {burst > 0 && (
            <span className="charm-burst" aria-hidden="true">
              {Array.from({ length: 16 }, (_, i) => {
                const angle = (i * 137.5 * Math.PI) / 180
                const spread = 52 + (i % 5) * 16
                return (
                  <Particle
                    key={i}
                    style={
                      {
                        '--dx': Math.round(Math.sin(angle) * spread) + 'px',
                        '--dy': Math.round(Math.cos(angle) * spread) + 'px',
                        '--delay': (i % 5) * 55 + 'ms',
                        '--size': 8 + (i % 4) * 3 + 'px',
                      } as CSSProperties
                    }
                  />
                )
              })}
            </span>
          )}
        </span>
      </button>
      {menu && (
        <div className="charm-menu" role="dialog" aria-label="更换挂饰">
          <CharmPicker
            value={value}
            onChange={(id) => {
              setMenu(false)
              onChange(id)
              trigger.current?.focus({ preventScroll: true })
            }}
          />
        </div>
      )}
    </div>
  )
}
