import React, {
  forwardRef,
  useContext,
  useEffect,
  useId,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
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
import { createDateReader } from 'hizuke'
import { jaLocalePack } from '@hizuke/locale-ja'
import { businessPolicy } from './policy.js'

/**
 * 共有の ja の束は変えず、この例の読みの週（月曜始まり）に合わせて既定候補の表示だけを整える。
 */
const exampleLocalePack = {
  ...jaLocalePack,
  defaultLabel(token, resolved) {
    if (token === 'start-of-next-week' && resolved.weekReckoning === 'mon') return '来週の月曜'
    return jaLocalePack.defaultLabel?.(token, resolved) ?? token
  },
}

const reader = createDateReader(exampleLocalePack)
const resolvedPolicy = reader.resolvePolicy({ locale: 'ja-JP', policy: businessPolicy })
const BUSY_KEYS = new Set(['Enter', 'Tab', 'Escape', 'ArrowUp', 'ArrowDown'])
const WEEKDAY_LABELS = ['日', '月', '火', '水', '木', '金', '土']
const UNRESOLVED_TEXT = '日付を特定できません'
const GUIDE_TEXT = '↓ で選んで Enter'
const DEFAULT_HINT = '例: 明日・4日遅れ'

function pad(value) {
  return String(value).padStart(2, '0')
}

function deviceTodayIso() {
  const parts = new Intl.DateTimeFormat('en-US', {
    calendar: 'gregory',
    numberingSystem: 'latn',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date())
  const pick = (type) => Number(parts.find((part) => part.type === type)?.value)
  return `${pick('year')}-${pad(pick('month'))}-${pad(pick('day'))}`
}

function dateFromIso(iso) {
  const [year, month, day] = iso.split('-').map(Number)
  return new Date(Date.UTC(year, month - 1, day))
}

function isoFromDate(date) {
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`
}

function addDaysIso(iso, days) {
  const date = dateFromIso(iso)
  return isoFromDate(new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() + days)))
}

function weekdayIndex(iso) {
  return dateFromIso(iso).getUTCDay()
}

function weekStartIndex() {
  const map = { sun: 0, mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6 }
  return map[resolvedPolicy.weekStart] ?? 0
}

function weekStartIso(iso) {
  const start = weekStartIndex()
  return addDaysIso(iso, -((weekdayIndex(iso) - start + 7) % 7))
}

function weekEndIso(iso) {
  return addDaysIso(weekStartIso(iso), 6)
}

function firstDayOfWeekProp() {
  return ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'][weekStartIndex()]
}

function formatOptionText(label, iso) {
  const weekday = WEEKDAY_LABELS[weekdayIndex(iso)]
  return `${label} ${iso}(${weekday})`
}

function toUiCandidate(candidate) {
  if (candidate.kind === 'calendar' || candidate.date === null || candidate.iso === null) {
    return { id: 'calendar', iso: null, kind: 'calendar', label: 'カレンダー', text: 'カレンダー' }
  }
  const iso = candidate.iso ?? candidate.date
  const label = candidate.label ?? candidate.text ?? ''
  return {
    id: iso,
    iso,
    kind: candidate.kind ?? 'exact',
    label,
    note: candidate.note,
    text: formatOptionText(label, iso),
  }
}

function mapPremiseCandidates(candidates) {
  if (candidates === undefined || candidates === null) return null
  return candidates.map((candidate) => toUiCandidate(candidate))
}

function deriveCandidates(input, today, base, overrideCandidates) {
  if (overrideCandidates !== null) {
    const dateCount = overrideCandidates.filter((candidate) => candidate.iso !== null).length
    return {
      items: overrideCandidates,
      selected: dateCount === 1 ? 0 : -1,
      status: dateCount === 1 ? 'decided' : dateCount > 1 ? 'ambiguous' : 'unreadable',
    }
  }
  const result = reader.suggest(input, {
    today,
    base,
    locale: 'ja-JP',
    policy: businessPolicy,
  })
  const items = result.candidates.map((candidate) => toUiCandidate(candidate))
  if (input !== '') {
    items.push({ id: 'calendar', iso: null, kind: 'calendar', label: 'カレンダー', text: 'カレンダー' })
  }
  return { items, selected: result.selected, status: result.status }
}

function isImeComposingKey(event, key) {
  const native = event.nativeEvent
  const composing = native?.isComposing === true || event.isComposing === true
  if (composing) return true
  const keyCode = native?.keyCode ?? event.keyCode
  return keyCode === 229 && BUSY_KEYS.has(key)
}

function focusTargetFromDom(inputElement, calendarOpen) {
  const active = document.activeElement
  if (!active) return 'host'
  if (active === inputElement) return 'field'
  if (active.getAttribute?.('data-host-focus') === 'table-next-row') return 'table-next-row'
  if (calendarOpen) {
    const dialog = document.querySelector('[role="dialog"]')
    if (dialog && dialog.contains(active)) return 'calendar-day'
  }
  return 'host'
}

function Field({
  inputId,
  hintId,
  errorId,
  label,
  hint,
  input,
  onInputChange,
  onFocus,
  onBlur,
  onKeyDownCapture,
  ariaProps,
  stateRef,
  inputRef,
  initialListOpen,
  listOpen,
  selectedIndex,
  candidates,
}) {
  const state = useContext(ComboBoxStateContext)
  const initializedRef = useRef(false)
  useLayoutEffect(() => {
    stateRef.current = state
  })
  useLayoutEffect(() => {
    if (initializedRef.current) return
    initializedRef.current = true
    if (initialListOpen) state?.setOpen(true)
  }, [state])
  const selectedCandidate =
    listOpen && selectedIndex >= 0 && candidates[selectedIndex] ? candidates[selectedIndex] : null
  const selectedId = selectedCandidate ? String(selectedCandidate.id) : null
  useLayoutEffect(() => {
    if (!state) return
    if (state.selectionManager.focusedKey !== selectedId) {
      state.selectionManager.setFocusedKey(selectedId)
    }
  }, [state, selectedId])
  useLayoutEffect(() => {
    const element = inputRef.current
    if (!listOpen) {
      if (element) element.removeAttribute('aria-activedescendant')
      return
    }
    const options = [...document.querySelectorAll('[role="option"]')]
    let activeOption = null
    for (const option of options) {
      const key = option.getAttribute('data-key')
      const isSelected = selectedId !== null && key === selectedId
      option.setAttribute('aria-selected', isSelected ? 'true' : 'false')
      if (isSelected) activeOption = option
    }
    if (!element) return
    if (activeOption?.id) element.setAttribute('aria-activedescendant', activeOption.id)
    else element.removeAttribute('aria-activedescendant')
  })

  return (
    <>
      <Label htmlFor={inputId}>{label}</Label>
      <div className="field">
        <Input
          id={inputId}
          ref={inputRef}
          readOnly={false}
          value={input}
          onChange={(event) => onInputChange(event.target.value)}
          onFocus={onFocus}
          onBlur={onBlur}
          onKeyDownCapture={onKeyDownCapture}
          aria-describedby={`${hintId} ${errorId}`}
          {...ariaProps}
        />
      </div>
      <p className="hint" id={hintId}>
        {hint}
      </p>
    </>
  )
}

export const DateInput = forwardRef(function DateInput(
  {
    scene = 'table-cell',
    inputId = 'date-input',
    label = '日付',
    hint = DEFAULT_HINT,
    onHostEnter,
    onHostKey,
    today,
    initial,
  },
  ref,
) {
  const id = useId()
  const hintId = `${id}-hint`
  const errorId = `${id}-error`
  const calendarId = `${id}-calendar`

  const initialRef = useRef(null)
  if (initialRef.current === null) {
    const initialInput = initial?.input ?? ''
    const initialCommitted = initial?.committed ?? null
    const initialToday = today ?? initial?.today ?? deviceTodayIso()
    const base = initialCommitted ?? initialToday
    const overrideCandidates = mapPremiseCandidates(initial?.candidates)
    const derived = deriveCandidates(initialInput, initialToday, base, overrideCandidates)
    const initialSurface = initial?.surface ?? 'closed'
    initialRef.current = {
      input: initialInput,
      committed: initialCommitted,
      today: initialToday,
      overrideCandidates,
      derived,
      surface: initialSurface,
      selectedIndex:
        initial?.selectedIndex !== undefined
          ? initial.selectedIndex === null
            ? -1
            : initial.selectedIndex
          : derived.selected,
      focusedDate:
        initial?.focusDate ?? initialCommitted ?? initialToday,
      inputBeforeEdit:
        initial?.inputBeforeEdit !== undefined ? initial.inputBeforeEdit : null,
      calendarOpen: initialSurface === 'calendar-dialog',
    }
  }
  const init = initialRef.current

  const [input, setInput] = useState(init.input)
  const [committed, setCommitted] = useState(init.committed)
  const [errorText, setErrorText] = useState('')
  const [announce, setAnnounce] = useState('')
  const [listOpen, setListOpen] = useState(init.surface === 'candidate-list')
  const [calendarOpen, setCalendarOpen] = useState(init.calendarOpen)
  const [selectedIndex, setSelectedIndex] = useState(init.selectedIndex)
  const [overrideCandidates, setOverrideCandidates] = useState(init.overrideCandidates)
  const [focusedDateIso, setFocusedDateIso] = useState(init.focusedDate)
  const todayValue = init.today

  const stateRef = useRef(null)
  const inputRef = useRef(null)
  const [portalHost, setPortalHost] = useState(null)
  const inputBeforeEditRef = useRef(init.inputBeforeEdit)
  const suppressFocusRef = useRef(false)
  const suppressOpenUntilRef = useRef(0)
  const restoreFocusRef = useRef(false)
  const listOpenRef = useRef(listOpen)
  const calendarOpenRef = useRef(calendarOpen)
  const inputValueRef = useRef(input)
  const committedRef = useRef(committed)
  const selectedIndexRef = useRef(selectedIndex)
  const overrideRef = useRef(overrideCandidates)
  const errorTextRef = useRef('')
  const announceRef = useRef('')
  const focusDateRef = useRef(focusedDateIso)
  const initialSurfaceRef = useRef(init.surface)
  const initialMountRef = useRef(true)

  const derived = useMemo(
    () => deriveCandidates(input, todayValue, committedRef.current ?? todayValue, overrideCandidates),
    [input, todayValue, overrideCandidates, committed],
  )
  const candidates = derived.items
  const status = derived.status
  const candidatesRef = useRef(candidates)
  const statusRef = useRef(status)
  candidatesRef.current = candidates
  statusRef.current = status

  const setInputValue = (value) => {
    inputValueRef.current = value
    setInput(value)
  }
  const setCommittedValue = (value) => {
    committedRef.current = value
    setCommitted(value)
  }
  const setSelectedValue = (value) => {
    selectedIndexRef.current = value
    setSelectedIndex(value)
  }
  const setErrorValue = (value) => {
    errorTextRef.current = value
    setErrorText(value)
  }
  const setAnnounceValue = (value) => {
    announceRef.current = value
    setAnnounce(value)
  }
  const setFocusDateValue = (value) => {
    focusDateRef.current = value
    setFocusedDateIso(value)
  }
  const applyListOpen = (next) => {
    const wasOpen = listOpenRef.current
    if (!next && wasOpen) suppressOpenUntilRef.current = performance.now() + 200
    listOpenRef.current = next
    setListOpen(next)
    stateRef.current?.setOpen(next)
    if (!next) setSelectedValue(-1)
  }
  const applyCalendarOpen = (next) => {
    calendarOpenRef.current = next
    setCalendarOpen(next)
  }

  const focusInputWithoutOpening = () => {
    const element = inputRef.current
    if (!element) return
    // React Aria が外側を inert にしている間でも、閉じた直後に欄へフォーカスを戻す。
    let ancestor = element.parentElement
    while (ancestor) {
      if (ancestor.inert) ancestor.inert = false
      ancestor = ancestor.parentElement
    }
    suppressFocusRef.current = true
    element.focus()
    suppressFocusRef.current = false
  }

  const openListFromCurrentInput = () => {
    const next = deriveCandidates(
      inputValueRef.current,
      todayValue,
      committedRef.current ?? todayValue,
      overrideRef.current,
    )
    setSelectedValue(next.selected)
    applyListOpen(true)
  }

  const commitCandidate = (candidate) => {
    if (!candidate) return
    if (candidate.kind === 'calendar' || candidate.iso === null) {
      openCalendar(committedRef.current)
      return
    }
    setCommittedValue(candidate.iso)
    setInputValue(candidate.iso)
    setErrorValue('')
    setAnnounceValue('')
    applyListOpen(false)
  }

  const openCalendar = (targetIso) => {
    const focusIso = targetIso ?? committedRef.current ?? todayValue
    setFocusDateValue(focusIso)
    setErrorValue('')
    setAnnounceValue('')
    applyListOpen(false)
    applyCalendarOpen(true)
  }

  const closeCalendar = (commit) => {
    if (!calendarOpenRef.current) return
    const active = document.activeElement
    const activeDate = active?.getAttribute?.('data-date')
    const chosenIso = activeDate ?? focusDateRef.current
    restoreFocusRef.current = true
    applyCalendarOpen(false)
    if (commit && chosenIso) {
      setCommittedValue(chosenIso)
      setInputValue(chosenIso)
      setErrorValue('')
      setAnnounceValue('')
    }
    focusInputWithoutOpening()
  }

  useEffect(() => {
    if (!calendarOpen) return
    const dialog = document.getElementById(calendarId)
    if (!dialog) return
    const day = dialog.querySelector(`[data-date="${focusedDateIso}"]`)
    if (day && document.activeElement !== day) day.focus()
  })

  useLayoutEffect(() => {
    if (calendarOpen || !restoreFocusRef.current) return
    restoreFocusRef.current = false
    focusInputWithoutOpening()
  }, [calendarOpen])

  useLayoutEffect(() => {
    if (initialMountRef.current) {
      initialMountRef.current = false
      if (initialSurfaceRef.current === 'calendar-dialog') {
        const dialog = document.getElementById(calendarId)
        const day = dialog?.querySelector(`[data-date="${focusDateRef.current}"]`)
        if (day && document.activeElement !== day) day.focus()
      } else {
        focusInputWithoutOpening()
      }
    }
  }, [])

  const handleInputChange = (value) => {
    setOverrideCandidates(null)
    overrideRef.current = null
    setInputValue(value)
    if (value.trim() === '') {
      setErrorValue('')
      setAnnounceValue('')
      applyListOpen(false)
      return
    }
    const next = deriveCandidates(value, todayValue, committedRef.current ?? todayValue, null)
    setSelectedValue(next.selected)
    setErrorValue('')
    setAnnounceValue('')
    applyListOpen(true)
  }

  const handleFocus = () => {
    if (suppressFocusRef.current) return
    if (performance.now() < suppressOpenUntilRef.current) return
    inputBeforeEditRef.current = inputValueRef.current
    if (scene === 'form-field' && !calendarOpenRef.current && !listOpenRef.current) {
      openListFromCurrentInput()
    }
  }

  const handleBlur = (event) => {
    const related = event?.relatedTarget
    if (related instanceof Element && related.closest('[role="listbox"]')) return
    if (calendarOpenRef.current) return
    if (!listOpenRef.current) return
    if (statusRef.current === 'decided') {
      const dateCandidates = candidatesRef.current.filter((candidate) => candidate.iso !== null)
      if (dateCandidates.length === 1) {
        const iso = dateCandidates[0].iso
        setCommittedValue(iso)
        setInputValue(iso)
        setErrorValue('')
        setAnnounceValue('')
        applyListOpen(false)
        return
      }
    }
    if (inputValueRef.current.trim() !== '') {
      setErrorValue(UNRESOLVED_TEXT)
    }
    setAnnounceValue('')
    applyListOpen(false)
  }

  const handleKeyDown = (event) => {
    const key = event.key
    const altKey = event.altKey === true
    if (key === 'Process') return
    if (isImeComposingKey(event, key)) {
      if (BUSY_KEYS.has(key)) {
        event.preventDefault()
        event.stopPropagation()
      }
      return
    }

    if (altKey && key === 'ArrowDown') {
      event.preventDefault()
      event.stopPropagation()
      if (!listOpenRef.current) openListFromCurrentInput()
      return
    }
    if (altKey && key === 'ArrowUp') {
      event.preventDefault()
      event.stopPropagation()
      if (listOpenRef.current) {
        setErrorValue('')
        setAnnounceValue('')
        applyListOpen(false)
      }
      return
    }
    if (altKey && /^[1-9]$/.test(key)) {
      event.preventDefault()
      event.stopPropagation()
      if (!listOpenRef.current) return
      const candidate = candidatesRef.current[Number(key) - 1]
      if (candidate) commitCandidate(candidate)
      return
    }

    if (key === 'Escape' && listOpenRef.current) {
      event.preventDefault()
      event.stopPropagation()
      if (typeof inputBeforeEditRef.current === 'string') {
        setInputValue(inputBeforeEditRef.current)
      }
      setErrorValue('')
      setAnnounceValue('')
      applyListOpen(false)
      return
    }

    if (!listOpenRef.current) {
      if (key === ' ' && !calendarOpenRef.current) {
        event.preventDefault()
        event.stopPropagation()
        openListFromCurrentInput()
        return
      }
      const isPrintable =
        !altKey &&
        !event.ctrlKey &&
        !event.metaKey &&
        key.length === 1 &&
        key !== ' '
      if (isPrintable && !calendarOpenRef.current) {
        event.preventDefault()
        handleInputChange(inputValueRef.current + key)
        return
      }
      return
    }

    if (key === 'ArrowDown') {
      event.preventDefault()
      event.stopPropagation()
      const max = candidatesRef.current.length - 1
      if (max < 0) return
      const current = selectedIndexRef.current
      const next = current < 0 ? 0 : Math.min(max, current + 1)
      setSelectedValue(next)
      return
    }
    if (key === 'ArrowUp') {
      event.preventDefault()
      event.stopPropagation()
      const max = candidatesRef.current.length - 1
      if (max < 0) return
      const current = selectedIndexRef.current
      const next = current < 0 ? max : Math.max(0, current - 1)
      setSelectedValue(next)
      return
    }
    if (key === 'Enter') {
      const candidate =
        selectedIndexRef.current >= 0
          ? candidatesRef.current[selectedIndexRef.current] ?? null
          : null
      if (candidate) {
        if (candidate.kind === 'calendar' || candidate.iso === null) {
          event.preventDefault()
          event.stopPropagation()
          openCalendar(committedRef.current)
          return
        }
        commitCandidate(candidate)
        if (scene === 'table-cell') {
          onHostEnter?.()
          onHostKey?.('Enter')
        } else {
          event.preventDefault()
          event.stopPropagation()
        }
        return
      }
      if (scene === 'table-cell') {
        setErrorValue(UNRESOLVED_TEXT)
        setAnnounceValue('')
        applyListOpen(false)
        onHostEnter?.()
        onHostKey?.('Enter')
        return
      }
      event.preventDefault()
      event.stopPropagation()
      setErrorValue(GUIDE_TEXT)
      setAnnounceValue(GUIDE_TEXT)
      return
    }
    if (key === 'Tab') {
      setErrorValue('')
      setAnnounceValue('')
      applyListOpen(false)
      return
    }
  }

  const handleCalendarKeyDown = (event) => {
    const key = event.key
    if (key === 'Process') return
    if (isImeComposingKey(event, key)) {
      event.preventDefault()
      event.stopPropagation()
      return
    }
    if (key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      closeCalendar(false)
      return
    }
    if (key === 'Enter' || key === ' ') {
      event.preventDefault()
      event.stopPropagation()
      closeCalendar(true)
      return
    }
    if (key === 'Home' || key === 'End') {
      event.preventDefault()
      event.stopPropagation()
      const activeDate = document.activeElement?.getAttribute?.('data-date')
      const base = activeDate ?? focusDateRef.current
      setFocusDateValue(key === 'Home' ? weekStartIso(base) : weekEndIso(base))
    }
  }

  const handleDialogOpenChange = (open) => {
    if (open) openCalendar(committedRef.current)
    else closeCalendar(false)
  }

  const syncState = () => {
    const inputElement = inputRef.current
    return {
      value: committedRef.current,
      calendarFocusDate: calendarOpenRef.current
        ? document.activeElement?.getAttribute?.('data-date') ?? focusDateRef.current
        : null,
      focus: focusTargetFromDom(inputElement, calendarOpenRef.current),
      errorKind: errorTextRef.current.trim() === '' ? 'none' : 'red-text',
      errorText: errorTextRef.current,
    }
  }

  useImperativeHandle(ref, () => ({ getState: syncState }))

  const selectedCandidate =
    selectedIndex >= 0 && candidates[selectedIndex] ? candidates[selectedIndex] : null
  const expanded = listOpen || calendarOpen

  return (
    <div ref={setPortalHost} style={{ position: 'relative' }}>
      <ComboBox
        items={candidates}
        inputValue={input}
        selectedKey={null}
        menuTrigger="manual"
        allowsCustomValue
        allowsEmptyCollection
        isReadOnly
      >
        <Field
          inputId={inputId}
          hintId={hintId}
          errorId={errorId}
          label={label}
          hint={hint}
          input={input}
          onInputChange={handleInputChange}
          onFocus={handleFocus}
          onBlur={handleBlur}
          onKeyDownCapture={handleKeyDown}
          stateRef={stateRef}
          inputRef={inputRef}
          initialListOpen={init.surface === 'candidate-list'}
          listOpen={listOpen}
          selectedIndex={selectedIndex}
          candidates={candidates}
          ariaProps={{
            'aria-expanded': calendarOpen ? true : undefined,
            'aria-controls': calendarOpen ? calendarId : undefined,
            'aria-haspopup': calendarOpen ? 'dialog' : undefined,
            'aria-invalid': errorText ? 'true' : undefined,
          }}
        />
        <p className="error" id={errorId} role="alert" data-live-announcer="true">
          {errorText}
        </p>
        <p className="status" role="status" aria-live="polite" data-live-announcer="true">
          {announce}
        </p>
        <Popover
          className="popover"
          isNonModal
          UNSTABLE_portalContainer={portalHost ?? undefined}
        >
          <div onMouseDownCapture={(event) => event.preventDefault()}>
            <ListBox
              className="listbox"
              aria-label="日付の候補"
              shouldUseVirtualFocus
            >
              {(item) => (
                <ListBoxItem
                  id={item.id}
                  textValue={item.text}
                  className="option"
                  onAction={() => {
                    commitCandidate(item)
                    if (
                      scene === 'table-cell' &&
                      item.iso !== null &&
                      item.kind !== 'calendar'
                    ) {
                      onHostEnter?.()
                      onHostKey?.('Enter')
                    }
                  }}
                >
                  {item.text}
                </ListBoxItem>
              )}
            </ListBox>
          </div>
        </Popover>
      </ComboBox>
      <DialogTrigger isOpen={calendarOpen} onOpenChange={handleDialogOpenChange}>
        <Button
          aria-hidden="true"
          isDisabled
          style={{ position: 'absolute', width: 0, height: 0, visibility: 'hidden' }}
        />
        <Popover isNonModal>
          <Dialog
            id={calendarId}
            role="dialog"
            aria-label="カレンダー"
            className="calendar-dialog"
          >
            {() => (
              <div onKeyDownCapture={handleCalendarKeyDown}>
                <Calendar
                  autoFocus
                  aria-label="カレンダー"
                  firstDayOfWeek={firstDayOfWeekProp()}
                  focusedValue={parseDate(focusedDateIso)}
                  onFocusChange={(date) => setFocusDateValue(date.toString())}
                  defaultValue={committed ? parseDate(committed) : undefined}
                  onChange={(date) => {
                    setCommittedValue(date.toString())
                    setInputValue(date.toString())
                    setErrorValue('')
                    setAnnounceValue('')
                    restoreFocusRef.current = true
                    applyCalendarOpen(false)
                    focusInputWithoutOpening()
                  }}
                >
                  <header>
                    <CalendarHeading>
                      <Heading />
                    </CalendarHeading>
                  </header>
                  <CalendarGrid className="calendar-grid">
                    {(date) => (
                      <CalendarCell
                        className="calendar-cell"
                        date={date}
                        data-date={date.toString()}
                      />
                    )}
                  </CalendarGrid>
                </Calendar>
              </div>
            )}
          </Dialog>
        </Popover>
      </DialogTrigger>
    </div>
  )
})
