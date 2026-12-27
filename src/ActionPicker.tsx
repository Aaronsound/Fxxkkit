import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Check, ChevronDown, Search } from 'lucide-react'
import { ToolIcon } from './ui'
import { categories, type Action, type Category } from './quickActions'
import { choices, searchActions, type Choice } from './actionSearch'

export default function ActionPicker({
  action,
  choose,
  compare,
  utility,
  onNotes,
}: {
  action: Action
  choose: (next: Action) => void
  compare: () => void
  utility: (id: 'diff' | 'jwt') => void
  onNotes: () => void
}) {
  const [open, setOpen] = useState(false)
  const [category, setCategory] = useState<Category>('全部')
  const [query, setQuery] = useState('')
  const [index, setIndex] = useState(0)
  const parent = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const search = useRef<HTMLInputElement>(null)
  const matches = useMemo(() => searchActions(query, category), [query, category])
  useLayoutEffect(() => {
    if (!open) return
    function position() {
      if (!trigger.current || !panel.current) return
      const rect = trigger.current.getBoundingClientRect()
      const below = window.innerHeight - rect.bottom
      const above = below < 430 && rect.top > below
      const space = (above ? rect.top : below) - 20
      Object.assign(panel.current.style, {
        top: above ? 'auto' : rect.bottom + 8 + 'px',
        bottom: above ? window.innerHeight - rect.top + 8 + 'px' : 'auto',
        left: Math.max(12, Math.min(rect.left, innerWidth - panel.current.offsetWidth - 12)) + 'px',
        height: Math.min(402, space) + 'px',
      })
    }
    position()
    window.addEventListener('resize', position)
    const stage = parent.current?.closest('.quick-mode')
    stage?.addEventListener('scroll', position)
    return () => {
      window.removeEventListener('resize', position)
      stage?.removeEventListener('scroll', position)
    }
  }, [open])
  useEffect(() => {
    if (!open) return
    function outside(event: PointerEvent) {
      if (!parent.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', outside)
    return () => document.removeEventListener('pointerdown', outside)
  }, [open])
  useEffect(() => {
    list.current?.querySelector('.highlight')?.scrollIntoView({ block: 'nearest' })
  }, [open, index, query, category])

  function select(next: Choice) {
    setOpen(false)
    if ('mode' in next) choose(next)
    else if (next.id === 'notes') onNotes()
    else if (next.id === 'diff' || next.id === 'jwt') utility(next.id)
    else compare()
  }

  return (
    <div
      ref={parent}
      className="quick-picker"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false)
      }}
      onKeyDown={(e) => {
        if (e.nativeEvent.isComposing || !open) return
        if (e.key === 'Escape') {
          e.preventDefault()
          setOpen(false)
          trigger.current?.focus()
        } else if (
          e.key === 'ArrowDown' ||
          e.key === 'ArrowUp' ||
          (!query && (e.key === 'ArrowRight' || e.key === 'ArrowLeft'))
        ) {
          e.preventDefault()
          if (!matches.length) return
          const columns = getComputedStyle(list.current!).gridTemplateColumns.split(' ').length
          const step = query ? (e.key === 'ArrowDown' ? 1 : -1) :
            e.key === 'ArrowDown'
              ? columns
              : e.key === 'ArrowUp'
                ? -columns
                : e.key === 'ArrowLeft'
                  ? -1
                  : 1
          setIndex((index + step % matches.length + matches.length) % matches.length)
        } else if (e.key === 'Enter' && matches[index] && e.target === search.current) {
          e.preventDefault()
          select(matches[index])
        }
      }}
    >
      <button
        className="quick-select"
        aria-label="选择操作"
        aria-expanded={open}
        ref={trigger}
        onClick={() => {
          setQuery('')
          setCategory('全部')
          setIndex(choices.findIndex(item => item === action || (action.id === 'sql' && item.id === 'sql')))
          setOpen(!open)
        }}
      >
        <ToolIcon id={action.id} size={17} />
        <span aria-live="polite">{action.label}</span>
        <ChevronDown size={14} />
      </button>
      {open && (
        <div className="quick-choices" ref={panel}>
          <label>
            <Search size={16} />
            <input
              ref={search}
              autoFocus
              aria-label="搜索操作"
              placeholder={'搜索 ' + choices.length + ' 项操作'}
              value={query}
              onChange={(e) => {
                setQuery(e.target.value)
                setCategory('全部')
                setIndex(0)
              }}
            />
            <kbd>Esc</kbd>
          </label>
          <div className="quick-categories" role="group" aria-label="操作分类">
            {categories.map((group) => (
              <button
                key={group}
                aria-pressed={category === group}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  setCategory(group)
                  setQuery('')
                  setIndex(0)
                  search.current?.focus()
                }}
              >
                {group}
                {group === '全部' && <small>{choices.length}</small>}
              </button>
            ))}
          </div>
          <div ref={list} role="listbox" aria-label="可用操作">
            {matches.map((item, i) => (
              <button
                key={item.label}
                role="option"
                tabIndex={-1}
                aria-selected={item === action || (!query && item.id === 'sql' && action.id === 'sql')}
                className={i === index ? 'highlight' : ''}
                onMouseDown={(e) => e.preventDefault()}
                onPointerMove={() => setIndex(i)}
                onClick={() => select(item)}
              >
                <ToolIcon id={item.id} size={16} />
                {item.label}
                {(item === action || (!query && item.id === 'sql' && action.id === 'sql')) && <Check size={15} />}
              </button>
            ))}
            {!matches.length && <p>没有匹配的操作</p>}
          </div>
        </div>
      )}
    </div>
  )
}
