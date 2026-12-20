// VE-3b UI 契約 fixture。premise をそのまま画面にし、defect モードで契約違反を再現する。
// 振る舞いの正本は data/decisions.yaml と data/policies.yaml、ケースは tests/ui/contract/cases.ts。

const DEFECT_NAMES = [
  'ime-enter-leak',
  'ime-escape-arrow-leak',
  'select-first-on-ambiguous',
  'aria-controls-missing',
  'calendar-escape-commits',
  'enter-no-selection-wrong',
  'no-live-region',
  'no-describedby',
]

const query = new URLSearchParams(location.search)
const defects = new Set()
for (const raw of query.getAll('defect')) {
  for (const name of raw.split(',').map((part) => part.trim()).filter(Boolean)) {
    if (!DEFECT_NAMES.includes(name)) throw new Error(`Unknown defect: ${name}`)
    defects.add(name)
  }
}

const sceneRoot = document.querySelector('#scene-root')
let premise = null
let input = null
let listbox = null
let hintEl = null
let errorEl = null
let statusEl = null
let dialog = null
let dialogTitle = null
let calendarBody = null
let closeCalendarButton = null
let nextRowButton = null
let listOpen = false
let dialogOpen = false
let selectedIndex = null
let committedValue = null
let inputBeforeEdit = null
let calendarFocusDate = null
let currentCandidates = []
let currentErrorKind = 'none'
let currentErrorText = ''
let today = '2026-12-20'
let suppressFocus = false

const iso = (date) => date.toISOString().slice(0, 10)
const parseIso = (value) => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value))
  if (!match) return null
  return new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])))
}
const addDays = (date, days) => new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() + days))
const startOfWeekSunday = (date) => addDays(date, -date.getUTCDay())
const daysInMonth = (year, monthIndex) => new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate()
const addMonths = (date, months) => {
  const year = date.getUTCFullYear()
  const month = date.getUTCMonth() + months
  const targetYear = year + Math.floor(month / 12)
  const targetMonth = ((month % 12) + 12) % 12
  const day = Math.min(date.getUTCDate(), daysInMonth(targetYear, targetMonth))
  return new Date(Date.UTC(targetYear, targetMonth, day))
}

function startOfNextWeekMonday(todayDate) {
  // ja の読みの週は月曜始まり（D-099）。表示のカレンダーは日曜始まり。
  const mondayOffset = (todayDate.getUTCDay() + 6) % 7
  const thisMonday = addDays(todayDate, -mondayOffset)
  return addDays(thisMonday, 7)
}

function defaultCandidates(day) {
  const date = parseIso(day)
  if (!date) return []
  const endOfMonth = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0))
  return [
    { kind: 'default', date: iso(date), text: '今日' },
    { kind: 'default', date: iso(addDays(date, 1)), text: '明日' },
    { kind: 'default', date: iso(addDays(date, 2)), text: '明後日' },
    { kind: 'default', date: iso(startOfNextWeekMonday(date)), text: '来週の月曜' },
    { kind: 'default', date: iso(addDays(date, 7)), text: '1週間後' },
    { kind: 'default', date: iso(endOfMonth), text: '今月末' },
  ]
}

function deriveCandidates(text, day) {
  const value = String(text ?? '').trim()
  const date = parseIso(day)
  if (value === '') return defaultCandidates(day)
  if (value === '12') {
    return [
      { kind: 'date', date: iso(addDays(date, 23)), text: '12日' },
      { kind: 'date', date: iso(addDays(date, 12)), text: '12日後' },
    ]
  }
  if (value.includes('明')) {
    return [
      { kind: 'date', date: iso(addDays(date, 1)), text: '明日' },
      { kind: 'date', date: iso(addDays(date, 2)), text: '明後日' },
    ]
  }
  if (value === 'みょうにち') {
    return [{ kind: 'date', date: iso(addDays(date, 1)), text: '明日' }]
  }
  if (value === 'a') {
    return [{ kind: 'calendar', date: null, text: 'カレンダー' }]
  }
  return [{ kind: 'calendar', date: null, text: 'カレンダー' }]
}

function candidateText(candidate) {
  const text = candidate.text ?? (candidate.kind === 'calendar' ? 'カレンダー' : candidate.kind)
  return candidate.date ? `${text} ${candidate.date}` : text
}

function applyDefectAttributes() {
  if (!input) return
  if (defects.has('aria-controls-missing')) {
    input.setAttribute('aria-controls', 'date-listbox-missing')
  } else if (dialogOpen) {
    input.setAttribute('aria-controls', 'date-dialog')
  } else {
    input.setAttribute('aria-controls', 'date-listbox')
  }
  if (defects.has('no-describedby')) {
    input.removeAttribute('aria-describedby')
  } else {
    input.setAttribute('aria-describedby', 'date-hint date-error')
  }
}

function applyLiveRegionAttributes() {
  if (!statusEl) return
  if (defects.has('no-live-region')) {
    statusEl.removeAttribute('role')
    statusEl.removeAttribute('aria-live')
    statusEl.removeAttribute('aria-atomic')
  } else {
    statusEl.setAttribute('role', 'status')
    statusEl.setAttribute('aria-live', 'polite')
    statusEl.setAttribute('aria-atomic', 'true')
  }
}

function announce(message) {
  if (!statusEl) return
  if (defects.has('no-live-region')) return
  statusEl.textContent = message
}

function updateAria() {
  if (!input || !listbox) return
  input.setAttribute('aria-expanded', listOpen || dialogOpen ? 'true' : 'false')
  input.setAttribute('aria-haspopup', 'dialog')
  applyDefectAttributes()
  applyLiveRegionAttributes()
  if (listOpen && selectedIndex !== null && selectedIndex >= 0) {
    input.setAttribute('aria-activedescendant', `date-option-${selectedIndex + 1}`)
  } else {
    input.removeAttribute('aria-activedescendant')
  }
  const options = [...listbox.querySelectorAll('[role="option"]')]
  for (const [index, option] of options.entries()) {
    option.setAttribute('aria-selected', listOpen && index === selectedIndex ? 'true' : 'false')
  }
  listbox.hidden = !listOpen
  if (dialog) dialog.hidden = !dialogOpen
}

function setSelected(index) {
  selectedIndex = index === null || index === undefined ? null : index
  updateAria()
}

function setError(kind, text, announcementText = null) {
  currentErrorKind = kind
  currentErrorText = kind === 'none' ? '' : String(text ?? '')
  if (errorEl) errorEl.textContent = currentErrorText
  if (kind === 'red-text') input.setAttribute('aria-invalid', 'true')
  else input.removeAttribute('aria-invalid')
  if (statusEl) statusEl.textContent = ''
  if (announcementText !== null) announce(announcementText)
}

function renderListbox() {
  if (!listbox) return
  listbox.textContent = ''
  for (const [index, candidate] of currentCandidates.entries()) {
    const option = document.createElement('li')
    option.id = `date-option-${index + 1}`
    option.setAttribute('role', 'option')
    option.setAttribute('aria-selected', 'false')
    option.dataset.kind = candidate.kind
    if (candidate.date) option.dataset.date = candidate.date
    option.textContent = candidateText(candidate)
    option.addEventListener('click', () => {
      if (candidate.kind === 'calendar') {
        openCalendar()
      } else if (candidate.date) {
        commitDate(candidate.date)
        focusFieldWithoutOpening()
      }
    })
    listbox.append(option)
  }
}

function maybeApplySelectFirstDefect() {
  if (!defects.has('select-first-on-ambiguous')) return
  if (!listOpen || selectedIndex !== null) return
  if (input && input.value.trim() === '12' && currentCandidates.length > 0) {
    setSelected(0)
  }
}

function openList(initialIndex = null) {
  if (dialogOpen) closeDialog(false)
  listOpen = true
  selectedIndex = initialIndex
  if (listbox) listbox.hidden = false
  maybeApplySelectFirstDefect()
  updateAria()
}

function closeList(restoreInput = false) {
  listOpen = false
  if (restoreInput && inputBeforeEdit !== null) input.value = inputBeforeEdit
  selectedIndex = null
  updateAria()
}

function focusFieldWithoutOpening() {
  if (!input) return
  suppressFocus = true
  input.focus()
  suppressFocus = false
}

function commitDate(date) {
  if (!date) return
  committedValue = date
  input.value = date
  closeList(false)
  setError('none', '')
  announce('')
}

function openCalendar() {
  if (listOpen) {
    listOpen = false
    selectedIndex = null
  }
  dialogOpen = true
  calendarFocusDate = committedValue ?? premise?.baseDate ?? today
  renderCalendar()
  updateAria()
  focusCalendarDay()
}

function closeDialog(restoreFocus = true) {
  if (!dialogOpen) return
  dialogOpen = false
  calendarFocusDate = null
  updateAria()
  if (restoreFocus) focusFieldWithoutOpening()
}

function commitCalendar() {
  const date = calendarFocusDate
  if (!date) return
  committedValue = date
  input.value = date
  dialogOpen = false
  calendarFocusDate = null
  updateAria()
  setError('none', '')
  announce('')
  focusFieldWithoutOpening()
}

function renderCalendar() {
  if (!dialog || !calendarFocusDate) return
  const focusDate = parseIso(calendarFocusDate)
  if (!focusDate) return
  const year = focusDate.getUTCFullYear()
  const monthIndex = focusDate.getUTCMonth()
  const month = monthIndex + 1
  dialogTitle.textContent = `カレンダー ${year}年${month}月`
  calendarBody.textContent = ''

  const first = new Date(Date.UTC(year, monthIndex, 1))
  const last = new Date(Date.UTC(year, monthIndex + 1, 0))
  const gridStart = startOfWeekSunday(first)
  const gridEnd = addDays(startOfWeekSunday(last), 6)

  let week = document.createElement('tr')
  week.setAttribute('role', 'row')
  for (let day = gridStart; day <= gridEnd; day = addDays(day, 1)) {
    const cell = document.createElement('td')
    cell.setAttribute('role', 'gridcell')
    const button = document.createElement('button')
    button.type = 'button'
    button.dataset.date = iso(day)
    button.setAttribute('aria-label', `${day.getUTCFullYear()}年${day.getUTCMonth() + 1}月${day.getUTCDate()}日`)
    button.textContent = String(day.getUTCDate())
    button.addEventListener('click', () => {
      calendarFocusDate = button.dataset.date
      commitCalendar()
    })
    cell.append(button)
    week.append(cell)
    if (day.getUTCDay() === 6) {
      calendarBody.append(week)
      week = document.createElement('tr')
      week.setAttribute('role', 'row')
    }
  }
}

function focusCalendarDay() {
  if (!dialog || !calendarFocusDate) return
  const button = dialog.querySelector(`button[data-date="${calendarFocusDate}"]`)
  if (button) button.focus()
}

function isImeLike(event) {
  if (event.isComposing) return true
  if (event.keyCode !== 229) return false
  // Safari の遅延 keydown は isComposing:false + keyCode:229。Android の通常文字・space は
  // Enter のゲートの下に置く（G-13）ので、Enter/Esc/Tab/矢印だけを変換中として扱う。
  return ['Enter', 'Escape', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.key)
}

function moveActive(delta) {
  if (!listOpen || currentCandidates.length === 0) return
  const max = currentCandidates.length - 1
  if (selectedIndex === null) {
    setSelected(delta > 0 ? 0 : max)
    return
  }
  setSelected(Math.max(0, Math.min(max, selectedIndex + delta)))
}

function handleInputKeydown(event) {
  const key = event.key
  const imeLike = isImeLike(event)

  if (imeLike) {
    const enterLeak = defects.has('ime-enter-leak') && key === 'Enter'
    const escapeArrowLeak = defects.has('ime-escape-arrow-leak') && (key === 'Escape' || key === 'ArrowUp' || key === 'ArrowDown')
    if (!enterLeak && !escapeArrowLeak) {
      event.preventDefault()
      return
    }
    if (escapeArrowLeak) {
      if (key === 'Escape') {
        // defect: 変換中の Esc がリストを閉じてしまう（ホストへも漏れる）
        closeList(true)
        return
      }
      // defect: 変換中の ↑↓ を処理せず、ホストへ漏らす
      return
    }
  }

  if (event.altKey) {
    if (key === 'ArrowDown') {
      event.preventDefault()
      if (!listOpen) {
        currentCandidates = currentCandidates.length > 0 ? currentCandidates : deriveCandidates(input.value, today)
        renderListbox()
        openList(null)
      } else {
        updateAria()
      }
      return
    }
    if (key === 'ArrowUp') {
      event.preventDefault()
      if (listOpen) closeList(false)
      return
    }
    if (/^[1-9]$/.test(key)) {
      if (!listOpen) return
      event.preventDefault()
      const candidate = currentCandidates[Number(key) - 1]
      if (candidate?.date) commitDate(candidate.date)
      return
    }
  }

  if (!listOpen) {
    if (key === 'Enter' || key === 'Tab' || key === 'ArrowUp' || key === 'ArrowDown') {
      return
    }
    if (key === ' ') {
      event.preventDefault()
      currentCandidates = deriveCandidates(input.value, today)
      renderListbox()
      selectedIndex = null
      openList(null)
      return
    }
    if (key.length === 1) {
      event.preventDefault()
      input.value += key
      input.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: key }))
      return
    }
    return
  }

  if (key === 'ArrowDown') {
    event.preventDefault()
    moveActive(1)
    return
  }
  if (key === 'ArrowUp') {
    event.preventDefault()
    moveActive(-1)
    return
  }
  if (key === 'Enter') {
    if (selectedIndex !== null) {
      const candidate = currentCandidates[selectedIndex]
      if (premise.scene === 'table-cell') {
        // D-050: 表では下の行へ移り、確定の Enter はホストへ渡す
        if (candidate?.date) commitDate(candidate.date)
        if (nextRowButton) nextRowButton.focus()
        return
      }
      event.preventDefault()
      if (candidate?.date) commitDate(candidate.date)
      input.focus()
      return
    }

    if (defects.has('enter-no-selection-wrong')) {
      event.preventDefault()
      if (premise.scene === 'table-cell') {
        closeList(false)
        setError('red-text', '日付を特定できません')
        return
      }
      closeList(false)
      setError('none', '')
      announce('')
      return
    }

    if (premise.scene === 'table-cell') {
      // D-051: 赤字で残し、下の行へ移り、Enter はホストへ渡す
      closeList(false)
      setError('red-text', '日付を特定できません')
      if (nextRowButton) nextRowButton.focus()
      return
    }

    // D-052: フォームの欄に留まり、↓ で選ぶよう伝える
    event.preventDefault()
    setError('red-text', '↓ で選んで Enter', '↓ で選んで Enter')
    return
  }
  if (key === 'Escape') {
    event.preventDefault()
    closeList(true)
    return
  }
  if (key === 'Tab') {
    closeList(false)
    return
  }
}

function handleInputBlur() {
  if (!listOpen || dialogOpen) return
  const activeAtBlur = selectedIndex
  const dateCandidates = currentCandidates.filter((candidate) => candidate.kind === 'date' && candidate.date)
  closeList(false)
  if (dateCandidates.length === 1) {
    committedValue = dateCandidates[0].date
    input.value = dateCandidates[0].date
    setError('none', '')
    announce('')
    return
  }
  if (defects.has('select-first-on-ambiguous') && activeAtBlur !== null) {
    const selected = currentCandidates[activeAtBlur]
    if (selected?.date) {
      committedValue = selected.date
      input.value = selected.date
      setError('none', '')
      announce('')
      return
    }
  }
  setError('red-text', '日付を特定できません')
}

function handleCalendarKeydown(event) {
  const key = event.key
  if (isImeLike(event)) {
    const enterLeak = defects.has('ime-enter-leak') && key === 'Enter'
    const escapeArrowLeak = defects.has('ime-escape-arrow-leak') && (key === 'Escape' || key === 'ArrowUp' || key === 'ArrowDown')
    if (!enterLeak && !escapeArrowLeak) {
      event.preventDefault()
      return
    }
  }
  if (key === 'Escape') {
    event.preventDefault()
    if (defects.has('calendar-escape-commits')) {
      commitCalendar()
      return
    }
    closeDialog(true)
    return
  }
  if (key === 'Enter' || key === ' ') {
    event.preventDefault()
    commitCalendar()
    return
  }
  if (!calendarFocusDate) return
  const focusDate = parseIso(calendarFocusDate)
  if (!focusDate) return
  let next = null
  if (key === 'ArrowLeft') next = addDays(focusDate, -1)
  else if (key === 'ArrowRight') next = addDays(focusDate, 1)
  else if (key === 'ArrowUp') next = addDays(focusDate, -7)
  else if (key === 'ArrowDown') next = addDays(focusDate, 7)
  else if (key === 'Home') next = startOfWeekSunday(focusDate)
  else if (key === 'End') next = addDays(startOfWeekSunday(focusDate), 6)
  else if (key === 'PageUp') next = addMonths(focusDate, event.shiftKey ? -12 : -1)
  else if (key === 'PageDown') next = addMonths(focusDate, event.shiftKey ? 12 : 1)
  if (!next) return
  event.preventDefault()
  calendarFocusDate = iso(next)
  renderCalendar()
  focusCalendarDay()
}

function getFocusTarget() {
  const active = document.activeElement
  if (!active) return 'host'
  if (active === input) return 'field'
  if (dialogOpen && dialog && dialog.contains(active)) return 'calendar-day'
  if (nextRowButton && active === nextRowButton) return 'table-next-row'
  return 'host'
}

function fieldMarkup() {
  return `
    <div id="contract-ui">
      <label id="date-label" for="date-input"></label>
      <div class="field">
        <input
          id="date-input"
          name="date"
          type="text"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded="false"
          aria-controls="date-listbox"
          aria-haspopup="dialog"
          aria-describedby="date-hint date-error"
          autocomplete="off"
        />
        <ul id="date-listbox" role="listbox" aria-label="日付の候補" hidden></ul>
      </div>
      <p id="date-hint"></p>
      <p id="date-error"></p>
      <p id="status"></p>
    </div>
  `
}

const dialogMarkup = `
  <div id="date-dialog" role="dialog" aria-modal="true" aria-labelledby="calendar-title" hidden>
    <h2 id="calendar-title"></h2>
    <table role="grid" aria-labelledby="calendar-title">
      <thead>
        <tr role="row">
          <th role="columnheader" scope="col">日</th>
          <th role="columnheader" scope="col">月</th>
          <th role="columnheader" scope="col">火</th>
          <th role="columnheader" scope="col">水</th>
          <th role="columnheader" scope="col">木</th>
          <th role="columnheader" scope="col">金</th>
          <th role="columnheader" scope="col">土</th>
        </tr>
      </thead>
      <tbody id="calendar-body"></tbody>
    </table>
    <button type="button" id="close-calendar">閉じる</button>
  </div>
`

function setup(nextPremise) {
  premise = nextPremise
  today = premise.today
  const scene = premise.scene
  if (scene === 'table-cell') {
    sceneRoot.innerHTML = `
      <table>
        <caption>予定表</caption>
        <tbody>
          <tr>
            <td>日付の入力</td>
            <td>${fieldMarkup()}</td>
          </tr>
          <tr>
            <td>次の行</td>
            <td><button type="button" id="next-row" data-host-focus="table-next-row">次の行の日付</button></td>
          </tr>
        </tbody>
      </table>
      ${dialogMarkup}
    `
  } else {
    sceneRoot.innerHTML = `
      <form id="contract-form" novalidate>
        ${fieldMarkup()}
        <button type="submit" id="submit-button">確定</button>
      </form>
      ${dialogMarkup}
    `
  }

  input = document.querySelector('#date-input')
  listbox = document.querySelector('#date-listbox')
  hintEl = document.querySelector('#date-hint')
  errorEl = document.querySelector('#date-error')
  statusEl = document.querySelector('#status')
  dialog = document.querySelector('#date-dialog')
  dialogTitle = document.querySelector('#calendar-title')
  calendarBody = document.querySelector('#calendar-body')
  closeCalendarButton = document.querySelector('#close-calendar')
  nextRowButton = document.querySelector('#next-row')

  document.querySelector('#date-label').textContent = premise.label ?? '日付'
  hintEl.textContent = premise.hint ?? '日付を入力してください'

  listOpen = false
  dialogOpen = false
  selectedIndex = premise.selectedIndex ?? null
  committedValue = premise.baseDate ?? null
  inputBeforeEdit = premise.inputBeforeEdit ?? null
  calendarFocusDate = null
  currentErrorKind = 'none'
  currentErrorText = ''
  statusEl.textContent = ''
  errorEl.textContent = ''
  input.removeAttribute('aria-invalid')
  input.value = premise.input !== '' ? premise.input : (premise.baseDate ?? '')

  currentCandidates = premise.candidates
    ? premise.candidates.map((candidate) => ({ ...candidate }))
    : deriveCandidates(premise.input, today)
  renderListbox()

  listbox.addEventListener('mousedown', (event) => event.preventDefault())
  input.addEventListener('input', () => {
    if (dialogOpen) closeDialog(false)
    setError('none', '')
    announce('')
    if (input.value.trim() === '') {
      closeList(false)
      return
    }
    currentCandidates = deriveCandidates(input.value, today)
    renderListbox()
    selectedIndex = null
    openList(null)
  })
  input.addEventListener('focus', () => {
    if (suppressFocus) return
    if (scene === 'form-field' && !listOpen && !dialogOpen) {
      if (currentCandidates.length === 0) currentCandidates = deriveCandidates(input.value, today)
      renderListbox()
      openList(null)
    }
  })
  input.addEventListener('blur', handleInputBlur)
  for (const type of ['keydown', 'keyup']) {
    input.addEventListener(type, (event) => {
      if (type === 'keydown') handleInputKeydown(event)
    })
  }
  for (const type of ['compositionstart', 'compositionupdate', 'compositionend']) {
    input.addEventListener(type, () => {})
  }
  dialog.addEventListener('keydown', handleCalendarKeydown)
  closeCalendarButton.addEventListener('click', () => closeDialog(true))
  const form = document.querySelector('#contract-form')
  if (form) {
    form.addEventListener('submit', (event) => {
      event.preventDefault()
    })
  }

  if (premise.surface === 'calendar-dialog') {
    dialogOpen = true
    calendarFocusDate = premise.calendarFocusDate ?? premise.baseDate ?? today
    renderCalendar()
    updateAria()
    focusCalendarDay()
  } else if (premise.surface === 'candidate-list') {
    listOpen = true
    listbox.hidden = false
    maybeApplySelectFirstDefect()
    updateAria()
    suppressFocus = true
    input.focus()
    suppressFocus = false
  } else {
    closeList(false)
    applyDefectAttributes()
    applyLiveRegionAttributes()
    updateAria()
    suppressFocus = true
    input.focus()
    suppressFocus = false
  }
}

window.__uiContract = {
  setup,
  getState() {
    return {
      value: committedValue,
      calendarFocusDate: dialogOpen ? calendarFocusDate : null,
      focus: getFocusTarget(),
      errorKind: currentErrorKind,
      errorText: currentErrorText,
    }
  },
  setDefect(name, enabled = true) {
    if (!DEFECT_NAMES.includes(name)) throw new Error(`Unknown defect: ${name}`)
    if (enabled) defects.add(name)
    else defects.delete(name)
    updateAria()
    return [...defects]
  },
  listDefects() {
    return [...defects]
  },
}
