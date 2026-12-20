import React, { useEffect, useMemo, useRef, useState, useId } from 'react'
import { Autocomplete } from '@base-ui/react/autocomplete'
import { Dialog } from '@base-ui/react/dialog'
import { DayPicker } from 'react-day-picker'
import { ja } from 'react-day-picker/locale/ja'
import 'react-day-picker/style.css'
import { suggest, todayIso, errorMessage } from './suggest.js'

function isImeComposingKey(e) {
  if (e.isComposing || e.nativeEvent?.isComposing) return true
  // Safari は変換確定の Enter を isComposing:false, keyCode:229 で送る。
  // iOS/Android の keyCode 229 は文字・空白の入力にも付くので、この 5 キーだけ止める。
  return (
    (e.keyCode ?? e.nativeEvent?.keyCode) === 229 &&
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

function fromISO(value) {
  const [year, month, day] = value.split('-').map(Number)
  return new Date(year, month - 1, day)
}

export function DateInput({
  scene = 'table-cell',
  inputId = 'date-input',
  onHostEnter,
  onHostKey,
  label = '日付',
  hostFocus,
}) {
  const id = useId()
  const hintId = `${id}-hint`
  const errorId = `${id}-error`
  const calendarId = `${id}-calendar`
  const today = todayIso()
  const [input, setInput] = useState('')
  const [committed, setCommitted] = useState('')
  const [open, setOpen] = useState(false)
  const [navIndex, setNavIndex] = useState(null)
  const [errorKind, setErrorKind] = useState('none')
  const [errorText, setErrorText] = useState('')
  const [announce, setAnnounce] = useState('')
  const [calendarOpen, setCalendarOpen] = useState(false)
  const [calendarFocus, setCalendarFocus] = useState(today)
  const inputBeforeEdit = useRef('')
  const inputRef = useRef(null)
  const savedAria = useRef(null)
  const ignoreBlur = useRef(false)
  const suppressFocusOpen = useRef(false)
  const lastCloseAt = useRef(0)

  const sug = useMemo(() => suggest(input, { today, base: committed || undefined }), [input, today, committed])
  const candidates = sug.candidates
  const baseSelected = open && sug.selected >= 0 && sug.selected < candidates.length ? sug.selected : null
  const activeIndex =
    open && navIndex !== null && navIndex >= 0 && navIndex < candidates.length ? navIndex : baseSelected
  const activeItem = activeIndex !== null ? candidates[activeIndex] : null

  const clearError = () => {
    setErrorKind('none')
    setErrorText('')
  }

  const setFieldError = (status) => {
    setErrorKind('red-text')
    setErrorText(errorMessage(status))
  }

  const closeList = () => {
    setOpen(false)
    setNavIndex(null)
  }

  const patchAriaForCalendar = () => {
    const el = inputRef.current
    if (!el || savedAria.current) return
    savedAria.current = {
      haspopup: el.getAttribute('aria-haspopup'),
      controls: el.getAttribute('aria-controls'),
      expanded: el.getAttribute('aria-expanded'),
      activedescendant: el.getAttribute('aria-activedescendant'),
    }
    el.setAttribute('aria-haspopup', 'dialog')
    el.setAttribute('aria-controls', calendarId)
    el.setAttribute('aria-expanded', 'true')
    el.removeAttribute('aria-activedescendant')
  }

  const restoreAria = () => {
    const el = inputRef.current
    if (!el || !savedAria.current) return
    const saved = savedAria.current
    // カレンダーを開くとき候補リストは閉じている。閉じたリストの状態へ戻す。
    el.setAttribute('aria-haspopup', saved.haspopup ?? 'listbox')
    el.setAttribute('aria-expanded', 'false')
    el.removeAttribute('aria-controls')
    el.removeAttribute('aria-activedescendant')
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
      el.removeAttribute('aria-activedescendant')
    })
    return () => cancelAnimationFrame(raf)
  }, [calendarOpen, calendarId, open, input])

  useEffect(() => {
    if (!open || activeItem) return
    const el = inputRef.current
    if (!el) return
    el.removeAttribute('aria-activedescendant')
  }, [open, activeItem])

  useEffect(() => {
    if (!open || !activeItem) return
    const el = inputRef.current
    if (!el) return
    const optionId = `${inputId}-option-${activeIndex}`
    const apply = () => el.setAttribute('aria-activedescendant', optionId)
    apply()
    const raf = requestAnimationFrame(apply)
    return () => cancelAnimationFrame(raf)
  }, [open, activeItem, activeIndex, inputId])

  useEffect(() => {
    if (!calendarOpen) return
    const raf = requestAnimationFrame(() => {
      const root = document.getElementById(calendarId)
      const target =
        root?.querySelector(`[data-day="${calendarFocus}"] button`) ??
        root?.querySelector('[data-day] button')
      target?.focus()
    })
    return () => cancelAnimationFrame(raf)
  }, [calendarOpen, calendarId])

  const openCalendar = () => {
    ignoreBlur.current = true
    const target = committed || today
    setCalendarFocus(target)
    closeList()
    clearError()
    setAnnounce('')
    setCalendarOpen(true)
  }

  const finishCalendarClose = () => {
    restoreAria()
    lastCloseAt.current = performance.now()
    suppressFocusOpen.current = true
    requestAnimationFrame(() => {
      inputRef.current?.focus()
      inputBeforeEdit.current = inputRef.current?.value ?? ''
      ignoreBlur.current = false
      suppressFocusOpen.current = false
    })
  }

  const handleCalendarOpenChange = (nextOpen) => {
    setCalendarOpen(nextOpen)
    if (!nextOpen) finishCalendarClose()
  }

  const commitCandidate = (candidate) => {
    if (!candidate) return false
    if (candidate.id === 'calendar') {
      openCalendar()
      return true
    }
    if (!candidate.date) return false
    setInput(candidate.date)
    inputBeforeEdit.current = candidate.date
    setCommitted(candidate.date)
    clearError()
    setAnnounce('')
    lastCloseAt.current = performance.now()
    closeList()
    return true
  }

  const commitDate = (date) => {
    const iso = toISO(date)
    setInput(iso)
    inputBeforeEdit.current = iso
    setCommitted(iso)
    clearError()
    setAnnounce('')
    setCalendarOpen(false)
    finishCalendarClose()
  }

  const passHostEnter = () => {
    onHostEnter?.()
    onHostKey?.('Enter')
  }

  const handleFocus = () => {
    inputBeforeEdit.current = input
    if (suppressFocusOpen.current) {
      suppressFocusOpen.current = false
      return
    }
    if (scene === 'form-field' && performance.now() - lastCloseAt.current > 150) {
      setOpen(true)
      setNavIndex(null)
    }
  }

  const handleBlur = (e) => {
    if (ignoreBlur.current || calendarOpen) return
    const next = e.relatedTarget
    if (next instanceof Element && (next.closest('[data-base-ui-portal]') || next.closest('.calendar-dialog'))) {
      return
    }
    if (sug.status === 'decided' && sug.selected >= 0) {
      const candidate = candidates[sug.selected]
      if (candidate?.date) {
        setInput(candidate.date)
        setCommitted(candidate.date)
        clearError()
      }
    } else if (input.trim() !== '') {
      setFieldError(sug.status)
    }
    closeList()
  }

  const handleKeyDown = (e) => {
    const key = e.key
    if (isImeComposingKey(e)) {
      if (['Enter', 'Tab', 'Escape', 'ArrowUp', 'ArrowDown'].includes(key)) {
        e.preventBaseUIHandler?.()
        e.preventDefault()
        e.stopPropagation()
      }
      return
    }
    if (key === 'ArrowDown' && e.altKey) {
      e.preventBaseUIHandler?.()
      e.preventDefault()
      e.stopPropagation()
      setOpen(true)
      setNavIndex(null)
      return
    }
    if (key === 'ArrowUp' && e.altKey) {
      e.preventBaseUIHandler?.()
      e.preventDefault()
      e.stopPropagation()
      lastCloseAt.current = performance.now()
      closeList()
      return
    }
    if (key === 'Escape') {
      e.preventBaseUIHandler?.()
      if (open) {
        e.preventDefault()
        e.stopPropagation()
        setInput(inputBeforeEdit.current)
        clearError()
        setAnnounce('')
        lastCloseAt.current = performance.now()
        closeList()
      }
      return
    }
    if (key === ' ' && input === '' && !open) {
      e.preventBaseUIHandler?.()
      e.preventDefault()
      e.stopPropagation()
      setOpen(true)
      setNavIndex(null)
      return
    }
    if (e.altKey && /^[1-9]$/.test(key)) {
      e.preventBaseUIHandler?.()
      if (!open) return
      e.preventDefault()
      e.stopPropagation()
      commitCandidate(candidates[Number(key) - 1])
      return
    }
    if (key === 'Enter') {
      e.preventBaseUIHandler?.()
      if (!open) return
      if (activeItem) {
        if (activeItem.id === 'calendar') {
          e.preventDefault()
          e.stopPropagation()
          openCalendar()
          return
        }
        if (scene === 'table-cell') {
          // 表のセルでは確定の Enter を外へ渡す（D-050・D-096）。
          // preventDefault / stopPropagation はせず、ホストの keydown に届ける。
          commitCandidate(activeItem)
          passHostEnter()
        } else {
          e.preventDefault()
          e.stopPropagation()
          commitCandidate(activeItem)
        }
        return
      }
      setFieldError(sug.status)
      if (scene === 'table-cell') {
        // D-051: 赤字で残し、Enter は外へ渡す。
        lastCloseAt.current = performance.now()
        closeList()
        passHostEnter()
      } else {
        // D-052: 欄に留まり、↓ で選ぶよう伝える。
        e.preventDefault()
        e.stopPropagation()
        setAnnounce('↓ で選んで Enter')
      }
      return
    }
    if (key === 'Tab') {
      e.preventBaseUIHandler?.()
      if (open) closeList()
      return
    }
    if (key === 'ArrowUp' || key === 'ArrowDown') {
      e.preventBaseUIHandler?.()
      if (!open) {
        // 閉じている間の ↑↓ は外へ渡す（D-097）。
        return
      }
      // D-061: ↑↓ は候補を移動し、端で止まる。未選択からは ↓ が先頭、↑ が末尾。
      e.preventDefault()
      e.stopPropagation()
      if (candidates.length === 0) return
      const delta = key === 'ArrowDown' ? 1 : -1
      if (activeIndex === null) {
        setNavIndex(delta > 0 ? 0 : candidates.length - 1)
      } else {
        setNavIndex(Math.max(0, Math.min(candidates.length - 1, activeIndex + delta)))
      }
      return
    }
    if (e.keyCode === 229 && !e.isComposing && key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      // Base UI の input は keyCode 229 のキーをすべて早期 return する。
      // Android 風に通常文字へ 229 が付く場合だけ、ここで文字を入れる（G-13）。
      e.preventBaseUIHandler?.()
      e.preventDefault()
      e.stopPropagation()
      const next = input + key
      setInput(next)
      clearError()
      setAnnounce('')
      if (next.trim() === '') closeList()
      else {
        setOpen(true)
        setNavIndex(null)
      }
      return
    }
    // 閉じている間の Tab・Enter・↑↓ など、欄が使わないキーは外へ渡す（D-097）。
  }

  const handleOptionClick = (candidate) => {
    const committedNow = commitCandidate(candidate)
    if (scene === 'table-cell' && committedNow && candidate.date) passHostEnter()
  }

  const selectedDate = committed ? fromISO(committed) : undefined
  const monthStart = fromISO(calendarFocus)
  monthStart.setDate(1)

  return (
    <div data-date-input={inputId} data-committed={committed || undefined}>
      <label htmlFor={inputId}>{label}</label>
      <div className="field">
        <Autocomplete.Root
          items={candidates}
          filter={null}
          mode="none"
          value={input}
          onValueChange={(value, details) => {
            if (details?.reason === 'item-press') return
            setInput(value)
            setNavIndex(null)
            clearError()
            setAnnounce('')
            if (value.trim() === '') {
              closeList()
            } else {
              setOpen(true)
            }
          }}
          open={open}
          onOpenChange={(nextOpen) => {
            if (nextOpen) {
              setOpen(true)
            } else {
              closeList()
            }
          }}
          autoHighlight={false}
          loopFocus={false}
          itemToStringValue={(item) => item.date ?? item.label}
          onItemHighlighted={(value, details) => {
            // ポインタで重ねた候補だけ選択に合わせる。キーボード移動はこちらで扱う。
            if (!value || details?.reason !== 'pointer') return
            const index = candidates.findIndex((candidate) => candidate.id === value.id)
            setNavIndex(index >= 0 ? index : null)
          }}
        >
          <Autocomplete.Input
            ref={inputRef}
            id={inputId}
            aria-describedby={`${hintId} ${errorId}`}
            aria-invalid={errorKind === 'red-text' ? 'true' : undefined}
            data-host-focus={hostFocus}
            onFocus={handleFocus}
            onBlur={handleBlur}
            onKeyDown={handleKeyDown}
          />
          {open && (
            <Autocomplete.List className="listbox" aria-label="日付の候補">
              {(item, index) => (
                <Autocomplete.Item
                  key={item.id}
                  id={`${inputId}-option-${index}`}
                  value={item}
                  className="option"
                  aria-selected={activeIndex === index ? 'true' : 'false'}
                  onClick={() => handleOptionClick(item)}
                >
                  {item.label}
                </Autocomplete.Item>
              )}
            </Autocomplete.List>
          )}
        </Autocomplete.Root>
      </div>
      <p className="hint" id={hintId}>
        例: 明日・4日遅れ
      </p>
      <p className="error" id={errorId} role="alert">
        {errorKind === 'red-text' ? errorText : ''}
      </p>
      <p className="status" role="status" aria-live="polite">
        {announce}
      </p>
      <Dialog.Root open={calendarOpen} onOpenChange={handleCalendarOpenChange} modal={false}>
        <Dialog.Portal>
          <Dialog.Backdrop className="backdrop" />
          <Dialog.Popup
            id={calendarId}
            className="calendar-dialog"
            initialFocus={false}
            finalFocus={inputRef}
            onKeyDownCapture={(event) => {
              if (event.key !== 'Enter' && event.key !== ' ') return
              const target = event.target
              const dayCell = target?.closest?.('[data-day]')
              if (!dayCell) return
              // カレンダーの日を Enter/space で確定しても、ホストの keydown へ漏らさない（D-081）。
              event.preventDefault()
              event.stopPropagation()
              const iso = dayCell.getAttribute('data-day')
              if (iso) commitDate(fromISO(iso))
            }}
          >
            <Dialog.Title>カレンダー</Dialog.Title>
            <DayPicker
              mode="single"
              required
              locale={ja}
              weekStartsOn={weekStartFor('ja-JP')}
              defaultMonth={monthStart}
              selected={selectedDate}
              onSelect={(date) => {
                if (date) commitDate(date)
              }}
              onDayFocus={(date) => setCalendarFocus(toISO(date))}
            />
            <Dialog.Close>閉じる</Dialog.Close>
          </Dialog.Popup>
        </Dialog.Portal>
      </Dialog.Root>
    </div>
  )
}
