import React, { useContext, useEffect, useMemo, useRef, useState, useId } from 'react'
import {
  ComboBox,
  ComboBoxStateContext,
  Label,
  Input,
  Popover,
  ListBox,
  ListBoxItem,
  Dialog,
  DialogTrigger,
  Button,
  Calendar,
  CalendarGrid,
  CalendarCell,
  CalendarHeading,
  Heading,
} from 'react-aria-components'
import { parseDate } from '@internationalized/date'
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
  const firstDay = info?.firstDay ?? 7 // Intl: 1=Mon..7=Sun
  return firstDay === 7 ? 0 : firstDay
}

function InputLayer({
  inputId,
  hintId,
  errorId,
  stateRef,
  inputRef,
  input,
  setInput,
  sug,
  candidates,
  commitCandidate,
  setError,
  setAnnounce,
  setHostEnter,
  scene,
  inputBeforeEdit,
  onBlur,
  lastCloseAt,
}) {
  const state = useContext(ComboBoxStateContext)
  const prevInput = useRef(input)
  useEffect(() => {
    stateRef.current = state
  }, [state, stateRef])

  useEffect(() => {
    if (!state) return
    const selectedId = sug.selected >= 0 ? candidates[sug.selected]?.id : null
    const raf = requestAnimationFrame(() => {
      if (selectedId) {
        state.selectionManager.setFocusedKey(selectedId)
      } else if (prevInput.current !== input || !state.isOpen) {
        state.selectionManager.setFocusedKey(null)
      }
      prevInput.current = input
    })
    return () => cancelAnimationFrame(raf)
  }, [input, state])

  return (
    <Input
      id={inputId}
      ref={inputRef}
      aria-describedby={`${hintId} ${errorId}`}
      aria-invalid={undefined}
      onFocus={() => {
        inputBeforeEdit.current = input
        if (scene === 'form-field' && performance.now() - lastCloseAt.current > 150) state?.setOpen(true)
      }}
      onBlur={onBlur}
      onKeyDownCapture={(e) => {
        const key = e.key
        if (isImeComposingKey(e)) {
          if (['Enter', 'Tab', 'Escape', 'ArrowUp', 'ArrowDown'].includes(key)) {
            e.preventDefault()
            e.stopPropagation()
          }
          return
        }
        if (!state) return
        const focusedKey = state.selectionManager.focusedKey
        const curIdx = candidates.findIndex((c) => c.id === focusedKey)

        if (key === 'ArrowDown' && e.altKey) {
          e.preventDefault()
          e.stopPropagation()
          state.setOpen(true)
          return
        }
        if (key === 'ArrowUp' && e.altKey) {
          e.preventDefault()
          e.stopPropagation()
          lastCloseAt.current = performance.now()
          state.setOpen(false)
          return
        }
        if (key === 'Escape' && state.isOpen) {
          e.preventDefault()
          e.stopPropagation()
          setInput(inputBeforeEdit.current)
          setError('')
          setAnnounce('')
          state.selectionManager.setFocusedKey(null)
          lastCloseAt.current = performance.now()
          state.setOpen(false)
          return
        }
        if (key === ' ' && input === '' && !state.isOpen) {
          e.preventDefault()
          e.stopPropagation()
          state.setOpen(true)
          return
        }
        if (e.altKey && /^[1-9]$/.test(key)) {
          e.preventDefault()
          e.stopPropagation()
          const c = candidates[Number(key) - 1]
          if (c) commitCandidate(c)
          return
        }
        if (key === 'ArrowDown') {
          e.preventDefault()
          e.stopPropagation()
          if (!state.isOpen) {
            state.setOpen(true)
            return
          }
          const next = curIdx < 0 ? 0 : Math.min(candidates.length - 1, curIdx + 1)
          state.selectionManager.setFocusedKey(candidates[next]?.id ?? null)
          return
        }
        if (key === 'ArrowUp') {
          e.preventDefault()
          e.stopPropagation()
          if (!state.isOpen) {
            state.setOpen(true)
            return
          }
          const prev = curIdx < 0 ? candidates.length - 1 : Math.max(0, curIdx - 1)
          state.selectionManager.setFocusedKey(candidates[prev]?.id ?? null)
          return
        }
        if (key === 'Enter' && state.isOpen) {
          e.preventDefault()
          e.stopPropagation()
          const c = curIdx >= 0 ? candidates[curIdx] : null
          if (c) {
            commitCandidate(c)
            if (scene === 'table-cell' && c.date) setHostEnter()
          } else if (scene === 'table-cell') {
            setError('red-text')
            lastCloseAt.current = performance.now()
            state.setOpen(false)
            setHostEnter()
          } else {
            setError('red-text')
            setAnnounce('↓ で選んで Enter')
          }
          return
        }
        if (key === 'Tab' && state.isOpen) {
          state.setOpen(false)
        }
      }}
    />
  )
}

export function DateInput({ scene = 'table-cell', inputId = 'date-input', onHostEnter, onHostKey, label = '日付' }) {
  const id = useId()
  const hintId = `${id}-hint`
  const errorId = `${id}-error`
  const calendarId = `${id}-calendar`
  const [input, setInput] = useState('')
  const [committed, setCommitted] = useState('')
  const [error, setError] = useState('')
  const [announce, setAnnounce] = useState('')
  const [calendarOpen, setCalendarOpen] = useState(false)
  const [focusedDate, setFocusedDate] = useState(() => parseDate(TODAY))
  const inputBeforeEdit = useRef('')
  const stateRef = useRef(null)
  const inputRef = useRef(null)
  const savedAria = useRef(null)
  const ignoreBlur = useRef(false)
  const lastCloseAt = useRef(0)
  const sug = useMemo(() => suggest(input), [input])
  const candidates = sug.candidates
  const selectedIdx = sug.selected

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

  const openCalendar = (dateString) => {
    ignoreBlur.current = true
    const target = dateString || committed || TODAY
    setFocusedDate(parseDate(target))
    lastCloseAt.current = performance.now()
    stateRef.current?.setOpen(false)
    setError('')
    setAnnounce('')
    setCalendarOpen(true)
  }

  const closeCalendar = (open) => {
    setCalendarOpen(open)
    if (!open) {
      lastCloseAt.current = performance.now()
      restoreAria()
      requestAnimationFrame(() => {
        inputRef.current?.focus()
        inputBeforeEdit.current = inputRef.current?.value ?? ''
        ignoreBlur.current = false
      })
    }
  }

  const commitCandidate = (c) => {
    if (c.id === 'calendar') {
      openCalendar(committed || null)
      return
    }
    if (!c.date) return
    setInput(c.label)
    setCommitted(c.date)
    setError('')
    setAnnounce('')
    lastCloseAt.current = performance.now()
    stateRef.current?.setOpen(false)
  }

  const handleBlur = () => {
    if (ignoreBlur.current || calendarOpen) return
    if (sug.status === 'decided' && selectedIdx >= 0) {
      const c = candidates[selectedIdx]
      if (c?.date) {
        setInput(c.label)
        setCommitted(c.date)
        setError('')
      }
    } else if (input !== '') {
      setError('red-text')
    }
    if (stateRef.current?.isOpen) {
      lastCloseAt.current = performance.now()
      stateRef.current.setOpen(false)
    }
  }

  const handleCalendarKeyDown = (e) => {
    if (e.key !== 'Home' && e.key !== 'End') return
    e.preventDefault()
    e.stopPropagation()
    const locale = 'ja-JP'
    const weekStart = weekStartFor(locale)
    const current = focusedDate
    const jsDay = new Date(`${current.toString()}T00:00:00Z`).getUTCDay()
    const diff = e.key === 'Home' ? -((jsDay - weekStart + 7) % 7) : 6 - ((jsDay - weekStart + 7) % 7)
    const next = current.add({ days: diff })
    setFocusedDate(next)
  }

  return (
    <div>
      <ComboBox
        items={candidates}
        inputValue={input}
        onInputChange={(v) => {
          setInput(v)
          if (v !== '') stateRef.current?.setOpen(true)
        }}
        selectedKey={null}
        menuTrigger="manual"
        allowsCustomValue
        allowsEmptyCollection
      >
        <Label htmlFor={inputId}>{label}</Label>
        <div className="field">
          <InputLayer
            inputId={inputId}
            hintId={hintId}
            errorId={errorId}
            stateRef={stateRef}
            inputRef={inputRef}
            input={input}
            setInput={setInput}
            sug={sug}
            candidates={candidates}
            commitCandidate={commitCandidate}
            setError={setError}
            setAnnounce={setAnnounce}
            setHostEnter={() => {
              onHostEnter?.()
              onHostKey?.('Enter')
            }}
            scene={scene}
            inputBeforeEdit={inputBeforeEdit}
            onBlur={handleBlur}
            lastCloseAt={lastCloseAt}
          />
        </div>
        <p className="hint" id={hintId}>
          例: 明日・4日遅れ
        </p>
        <p className="error" id={errorId} role="alert" data-live-announcer="true">
          {error === 'red-text' ? '日付として読めません。候補から選ぶか、書き直してください。' : ''}
        </p>
        <p className="status" role="status" aria-live="polite" data-live-announcer="true">
          {announce || (committed ? `決定: ${committed}` : '')}
        </p>
        <Popover className="popover">
          <ListBox className="listbox" aria-label="日付の候補">
            {(item) => (
              <ListBoxItem
                id={item.id}
                textValue={item.label}
                className="option"
                onAction={() => {
                  commitCandidate(item)
                  if (scene === 'table-cell' && item.date) {
                    onHostEnter?.()
                    onHostKey?.('Enter')
                  }
                }}
              >
                {item.label}
              </ListBoxItem>
            )}
          </ListBox>
        </Popover>
      </ComboBox>
      <DialogTrigger isOpen={calendarOpen} onOpenChange={closeCalendar}>
        <Button id={`${inputId}-calendar-button`}>カレンダーを開く</Button>
        <Popover>
          <Dialog id={calendarId} role="dialog" aria-label="カレンダー" className="calendar-dialog">
            {({ close }) => (
              <div onKeyDownCapture={handleCalendarKeyDown}>
                <Calendar
                  autoFocus
                  aria-label="カレンダー"
                  firstDayOfWeek={weekStartFor('ja-JP') === 0 ? 'sun' : 'mon'}
                  focusedValue={focusedDate}
                  onFocusChange={(d) => setFocusedDate(d)}
                  defaultValue={committed ? parseDate(committed) : undefined}
                  onChange={(d) => {
                    setCommitted(d.toString())
                    setError('')
                    setAnnounce('')
                    close()
                  }}
                >
                  <header>
                    <CalendarHeading>
                      <Heading />
                    </CalendarHeading>
                  </header>
                  <CalendarGrid className="calendar-grid">
                    {(date) => <CalendarCell className="calendar-cell" date={date} />}
                  </CalendarGrid>
                </Calendar>
              </div>
            )}
          </Dialog>
        </Popover>
      </DialogTrigger>
    </div>
  )
}
