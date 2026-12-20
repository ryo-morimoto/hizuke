import React, { useEffect, useMemo, useRef, useState, useId } from 'react'
import { Autocomplete } from '@base-ui/react/autocomplete'
import { Dialog } from '@base-ui/react/dialog'
import { DayPicker } from 'react-day-picker'
import { ja } from 'react-day-picker/locale/ja'
import 'react-day-picker/style.css'
import { suggest, TODAY } from './suggest.js'

function isImeComposingKey(e) {
  if (e.isComposing) return true
  // Safari は変換確定の Enter を isComposing:false, keyCode:229 で送る。
  // iOS/Android の keyCode 229 は文字・空白の入力にも付くので、この 5 キーだけ止める。
  return (
    e.keyCode === 229 &&
    (e.key === 'Enter' || e.key === 'Tab' || e.key === 'Escape' || e.key === 'ArrowUp' || e.key === 'ArrowDown')
  )
}

function weekStartFor(locale) {
  const info = new Intl.Locale(locale).getWeekInfo?.()
  const firstDay = info?.firstDay ?? 7
  return firstDay === 7 ? 0 : firstDay
}

function toISO(date) {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function DateInput({ scene = 'table-cell', inputId = 'date-input', onHostEnter, onHostKey, label = '日付' }) {
  const id = useId()
  const hintId = `${id}-hint`
  const errorId = `${id}-error`
  const calendarId = `${id}-calendar`
  const [input, setInput] = useState('')
  const [committed, setCommitted] = useState('')
  const [open, setOpen] = useState(false)
  const [highlighted, setHighlighted] = useState(null)
  const [error, setError] = useState('')
  const [announce, setAnnounce] = useState('')
  const [calendarOpen, setCalendarOpen] = useState(false)
  const [calendarFocus, setCalendarFocus] = useState(TODAY)
  const inputBeforeEdit = useRef('')
  const inputRef = useRef(null)
  const savedAria = useRef(null)
  const ignoreBlur = useRef(false)
  const sug = useMemo(() => suggest(input), [input])
  const candidates = sug.candidates
  const activeItem = highlighted ?? (open && sug.selected >= 0 ? candidates[sug.selected] : null)

  const patchAriaForCalendar = () => {
    const el = inputRef.current
    if (!el || savedAria.current) return
    savedAria.current = {
      haspopup: el.getAttribute('aria-haspopup'),
      controls: el.getAttribute('aria-controls'),
      expanded: el.getAttribute('aria-expanded'),
    }
    el.setAttribute('aria-haspopup', 'dialog')
    el.setAttribute('aria-controls', calendarId)
    el.setAttribute('aria-expanded', 'true')
  }

  const restoreAria = () => {
    const el = inputRef.current
    if (!el || !savedAria.current) return
    const saved = savedAria.current
    for (const [name, value] of [
      ['aria-haspopup', saved.haspopup],
      ['aria-controls', saved.controls],
      ['aria-expanded', saved.expanded],
    ]) {
      if (value == null) el.removeAttribute(name)
      else el.setAttribute(name, value)
    }
    savedAria.current = null
  }

  useEffect(() => {
    if (!calendarOpen) {
      restoreAria()
      return
    }
    patchAriaForCalendar()
    const raf = requestAnimationFrame(() => {
      const el = inputRef.current
      if (!el) return
      el.setAttribute('aria-haspopup', 'dialog')
      el.setAttribute('aria-controls', calendarId)
      el.setAttribute('aria-expanded', 'true')
    })
    return () => cancelAnimationFrame(raf)
  }, [calendarOpen, calendarId])

  useEffect(() => {
    if (!calendarOpen) return
    const raf = requestAnimationFrame(() => {
      const root = document.getElementById(calendarId)
      const target =
        root?.querySelector(`[data-day="${calendarFocus}"] button`) ??
        root?.querySelector('[data-day] button') ??
        root?.querySelector('button')
      target?.focus()
    })
    return () => cancelAnimationFrame(raf)
  }, [calendarOpen, calendarFocus, calendarId])

  const openCalendar = (dateString) => {
    ignoreBlur.current = true
    setCalendarFocus(dateString ?? committed ?? TODAY)
    setOpen(false)
    setError('')
    setAnnounce('')
    setCalendarOpen(true)
  }

  const handleCalendarOpenChange = (nextOpen) => {
    setCalendarOpen(nextOpen)
    if (!nextOpen) {
      restoreAria()
      requestAnimationFrame(() => {
        inputRef.current?.focus()
        inputBeforeEdit.current = inputRef.current?.value ?? ''
        ignoreBlur.current = false
      })
    }
  }

  const commitCandidate = (c) => {
    if (!c) return false
    if (c.id === 'calendar') {
      openCalendar(committed || null)
      return true
    }
    if (!c.date) return false
    setInput(c.label)
    setCommitted(c.date)
    setError('')
    setAnnounce('')
    setOpen(false)
    return true
  }

  const commitDate = (date) => {
    const iso = toISO(date)
    setInput(iso)
    setCommitted(iso)
    setError('')
    setAnnounce('')
    handleCalendarOpenChange(false)
  }

  const handleBlur = (e) => {
    if (ignoreBlur.current || calendarOpen) return
    if (e.relatedTarget?.closest?.('[data-base-ui-portal]')) return
    if (sug.status === 'decided' && sug.selected >= 0) {
      const c = candidates[sug.selected]
      if (c?.date) {
        setInput(c.label)
        setCommitted(c.date)
        setError('')
      }
    } else if (input !== '') {
      setError('red-text')
    }
    if (open) setOpen(false)
  }

  const handleKeyDown = (e) => {
    const key = e.key
    if (isImeComposingKey(e)) {
      if (['Enter', 'Tab', 'Escape', 'ArrowUp', 'ArrowDown'].includes(key)) {
        e.preventDefault()
        e.stopPropagation()
      }
      return
    }
    if (key === 'ArrowDown' && e.altKey) {
      e.preventDefault()
      e.stopPropagation()
      setOpen(true)
      return
    }
    if (key === 'ArrowUp' && e.altKey) {
      e.preventDefault()
      e.stopPropagation()
      setOpen(false)
      return
    }
    if (key === 'Escape' && open) {
      e.preventDefault()
      e.stopPropagation()
      setInput(inputBeforeEdit.current)
      setError('')
      setAnnounce('')
      setHighlighted(null)
      setOpen(false)
      return
    }
    if (key === ' ' && input === '' && !open) {
      e.preventDefault()
      e.stopPropagation()
      setOpen(true)
      return
    }
    if (e.altKey && /^[1-9]$/.test(key)) {
      e.preventDefault()
      e.stopPropagation()
      commitCandidate(candidates[Number(key) - 1])
      return
    }
    if ((key === 'ArrowDown' || key === 'ArrowUp') && !open) {
      e.preventDefault()
      e.stopPropagation()
      setOpen(true)
      return
    }
    if (key === 'Enter' && open) {
      e.preventDefault()
      e.stopPropagation()
      if (activeItem) {
        const committedNow = commitCandidate(activeItem)
        if (scene === 'table-cell' && committedNow && activeItem.date) {
          onHostEnter?.()
          onHostKey?.('Enter')
        } else if (scene === 'table-cell' && !activeItem.date) {
          setError('red-text')
          setOpen(false)
          onHostEnter?.()
          onHostKey?.('Enter')
        }
      } else if (scene === 'table-cell') {
        setError('red-text')
        setOpen(false)
        onHostEnter?.()
        onHostKey?.('Enter')
      } else {
        setError('red-text')
        setAnnounce('↓ で選んで Enter')
      }
      return
    }
  }

  const start = calendarFocus
  const [year, month, day] = start.split('-').map(Number)
  const monthStart = new Date(year, month - 1, 1)
  const selectedDate = committed ? new Date(`${committed}T00:00:00`) : undefined

  return (
    <div>
      <label htmlFor={inputId}>{label}</label>
      <div className="field">
        <Autocomplete.Root
          items={candidates}
          filter={null}
          mode="none"
          value={input}
          onValueChange={(v) => setInput(v)}
          open={open}
          onOpenChange={(nextOpen) => {
            setOpen(nextOpen)
            if (!nextOpen) setHighlighted(null)
          }}
          autoHighlight={sug.selected >= 0 ? 'always' : false}
          loopFocus={false}
          onItemHighlighted={(value) => setHighlighted(value ?? null)}
        >
          <Autocomplete.Input
            ref={inputRef}
            id={inputId}
            aria-describedby={`${hintId} ${errorId}`}
            onFocus={() => {
              inputBeforeEdit.current = input
              if (scene === 'form-field') setOpen(true)
            }}
            onBlur={handleBlur}
            onKeyDownCapture={handleKeyDown}
          />
          <Autocomplete.Portal>
            <Autocomplete.Positioner>
              <Autocomplete.Popup>
                <Autocomplete.List className="listbox" aria-label="日付の候補">
                  {(item) => (
                    <Autocomplete.Item
                      key={item.id}
                      value={item}
                      className="option"
                      onClick={() => {
                        const committedNow = commitCandidate(item)
                        if (scene === 'table-cell' && committedNow && item.date) {
                          onHostEnter?.()
                          onHostKey?.('Enter')
                        }
                      }}
                    >
                      {item.label}
                    </Autocomplete.Item>
                  )}
                </Autocomplete.List>
              </Autocomplete.Popup>
            </Autocomplete.Positioner>
          </Autocomplete.Portal>
        </Autocomplete.Root>
      </div>
      <p className="hint" id={hintId}>
        例: 明日・4日遅れ
      </p>
      <p className="error" id={errorId} role="alert" aria-live="assertive">
        {error === 'red-text' ? '日付として読めません。候補から選ぶか、書き直してください。' : ''}
      </p>
      <p className="status" role="status" aria-live="polite">
        {announce || (committed ? `決定: ${committed}` : '')}
      </p>
      <Dialog.Root open={calendarOpen} onOpenChange={handleCalendarOpenChange} modal={false}>
        <Dialog.Portal>
          <Dialog.Backdrop className="backdrop" />
          <Dialog.Popup id={calendarId} className="calendar-dialog" initialFocus={false} finalFocus={inputRef}>
            <Dialog.Title>カレンダー</Dialog.Title>
            <DayPicker
              mode="single"
              locale={ja}
              weekStartsOn={weekStartFor('ja-JP')}
              defaultMonth={monthStart}
              selected={selectedDate}
              onSelect={(date) => {
                if (date) commitDate(date)
              }}
            />
            <Dialog.Close>閉じる</Dialog.Close>
          </Dialog.Popup>
        </Dialog.Portal>
      </Dialog.Root>
    </div>
  )
}
