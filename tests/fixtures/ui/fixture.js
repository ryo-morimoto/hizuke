const DEFECT_NAMES = ['ime-enter-leak', 'aria-controls-missing', 'no-describedby', 'no-live-region']
const CALENDAR_WEEKS = [
  [1, 2, 3, 4, 5, 6, 7],
  [8, 9, 10, 11, 12, 13, 14],
  [15, 16, 17, 18, 19, 20, 21],
  [22, 23, 24, 25, 26, 27, 28],
]

const defects = new Set()
const events = []

const form = document.querySelector('#date-form')
const input = document.querySelector('#date-input')
const listbox = document.querySelector('#date-listbox')
const options = [...listbox.querySelectorAll('[role="option"]')]
const errorEl = document.querySelector('#date-error')
const statusEl = document.querySelector('#status')
const dialog = document.querySelector('#date-dialog')
const calendarBody = document.querySelector('#calendar-body')
const openCalendarButton = document.querySelector('#open-calendar')
const closeCalendarButton = document.querySelector('#close-calendar')

let listOpen = false
let activeIndex = -1
let dialogOpen = false

function recordEvent(type, event) {
  events.push({
    type,
    key: typeof event.key === 'string' ? event.key : null,
    code: typeof event.code === 'string' ? event.code : null,
    keyCode: typeof event.keyCode === 'number' ? event.keyCode : null,
    isComposing: Boolean(event.isComposing),
    data: typeof event.data === 'string' ? event.data : null,
    altKey: Boolean(event.altKey),
    ctrlKey: Boolean(event.ctrlKey),
    metaKey: Boolean(event.metaKey),
    shiftKey: Boolean(event.shiftKey),
  })
}

function isComposingLike(event) {
  return Boolean(event.isComposing || event.keyCode === 229)
}

function applyDefects() {
  if (defects.has('aria-controls-missing')) {
    input.setAttribute('aria-controls', 'date-listbox-missing')
  } else {
    input.setAttribute('aria-controls', 'date-listbox')
  }

  if (defects.has('no-describedby')) {
    input.removeAttribute('aria-describedby')
  } else {
    input.setAttribute('aria-describedby', 'date-hint date-error')
  }

  if (defects.has('no-live-region')) {
    statusEl.removeAttribute('role')
    statusEl.removeAttribute('aria-live')
    errorEl.removeAttribute('role')
  } else {
    statusEl.setAttribute('role', 'status')
    statusEl.setAttribute('aria-live', 'polite')
    errorEl.setAttribute('role', 'alert')
  }
}

function setDefect(name, enabled = true) {
  if (!DEFECT_NAMES.includes(name)) {
    throw new Error(`Unknown defect: ${name}`)
  }
  if (enabled) defects.add(name)
  else defects.delete(name)
  applyDefects()
  return [...defects]
}

function announce(message) {
  if (defects.has('no-live-region')) return
  statusEl.textContent = message
}

function showError(message) {
  errorEl.textContent = message
  input.setAttribute('aria-invalid', 'true')
  announce(message)
}

function clearError() {
  errorEl.textContent = ''
  input.removeAttribute('aria-invalid')
}

function setActive(index) {
  if (index < 0 || index >= options.length) return
  activeIndex = index
  options.forEach((option, optionIndex) => {
    option.setAttribute('aria-selected', optionIndex === activeIndex ? 'true' : 'false')
  })
  input.setAttribute('aria-activedescendant', options[activeIndex].id)
}

function clearActive() {
  activeIndex = -1
  options.forEach((option) => option.setAttribute('aria-selected', 'false'))
  input.removeAttribute('aria-activedescendant')
}

function openList(initialIndex = 0) {
  listOpen = true
  listbox.hidden = false
  input.setAttribute('aria-expanded', 'true')
  setActive(Math.max(0, Math.min(options.length - 1, initialIndex)))
}

function closeList() {
  listOpen = false
  listbox.hidden = true
  input.setAttribute('aria-expanded', 'false')
  clearActive()
}

function selectOption(index) {
  const option = options[index]
  if (!option) return
  const value = option.dataset.value ?? option.textContent.trim()
  input.value = value
  closeList()
  clearError()
  announce(`${value} を選びました`)
}

function moveActive(delta) {
  if (!listOpen) return
  if (activeIndex < 0) setActive(delta > 0 ? 0 : options.length - 1)
  else setActive(Math.max(0, Math.min(options.length - 1, activeIndex + delta)))
}

function confirmInput() {
  const value = input.value.trim()
  if (!value) {
    showError('日付を入力してください')
    return
  }
  const matched = options.some((option) => (option.dataset.value ?? option.textContent.trim()) === value)
  if (!matched) {
    showError('入力された日付は候補にありません')
    return
  }
  clearError()
  closeList()
  announce(`確定しました: ${value}`)
}

function handleInputKeydown(event) {
  if (isComposingLike(event) && !defects.has('ime-enter-leak')) return
  const key = event.key ?? ''

  if (key === 'ArrowDown' && event.altKey) {
    event.preventDefault()
    openList(activeIndex >= 0 ? activeIndex : 0)
    return
  }
  if (key === 'ArrowUp' && event.altKey) {
    event.preventDefault()
    closeList()
    return
  }

  if (listOpen) {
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
      event.preventDefault()
      if (activeIndex >= 0) selectOption(activeIndex)
      return
    }
    if (key === 'Escape') {
      event.preventDefault()
      closeList()
      return
    }
    if (key === 'Tab') closeList()
    return
  }

  if (key === 'Enter') {
    event.preventDefault()
    confirmInput()
  }
}

function openDialog() {
  if (listOpen) closeList()
  dialogOpen = true
  dialog.hidden = false
  const firstButton = dialog.querySelector('button[data-date]')
  if (firstButton) firstButton.focus()
}

function closeDialog(restoreFocus = true) {
  if (!dialogOpen) return
  dialogOpen = false
  dialog.hidden = true
  if (restoreFocus) openCalendarButton.focus()
}

function selectCalendarDate(date) {
  input.value = date
  closeList()
  clearError()
  closeDialog(false)
  input.focus()
  announce(`${date} を入れました`)
}

for (const week of CALENDAR_WEEKS) {
  const row = document.createElement('tr')
  row.setAttribute('role', 'row')
  for (const day of week) {
    const cell = document.createElement('td')
    cell.setAttribute('role', 'gridcell')
    const button = document.createElement('button')
    button.type = 'button'
    button.dataset.date = `2026-02-${String(day).padStart(2, '0')}`
    button.textContent = String(day)
    button.setAttribute('aria-label', `2026年2月${day}日`)
    button.addEventListener('click', () => selectCalendarDate(button.dataset.date))
    cell.append(button)
    row.append(cell)
  }
  calendarBody.append(row)
}

for (const type of ['keydown', 'keyup']) {
  input.addEventListener(type, (event) => {
    recordEvent(type, event)
    if (type === 'keydown') handleInputKeydown(event)
  })
}
for (const type of ['compositionstart', 'compositionupdate', 'compositionend']) {
  input.addEventListener(type, (event) => recordEvent(type, event))
}

input.addEventListener('input', () => {
  clearError()
  if (input.value.trim() === '') {
    closeList()
    return
  }
  if (dialogOpen) closeDialog(false)
  openList(0)
})

form.addEventListener('submit', (event) => {
  event.preventDefault()
  confirmInput()
})

openCalendarButton.addEventListener('click', openDialog)
closeCalendarButton.addEventListener('click', () => closeDialog(true))

dialog.addEventListener('keydown', (event) => {
  if (isComposingLike(event) && !defects.has('ime-enter-leak')) return
  if (event.key === 'Escape') {
    event.preventDefault()
    closeDialog(true)
    return
  }
  if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key ?? '')) return
  const buttons = [...dialog.querySelectorAll('button[data-date]')]
  const current = buttons.indexOf(document.activeElement)
  if (current < 0) return
  let next = current
  if (event.key === 'ArrowLeft') next = Math.max(0, current - 1)
  else if (event.key === 'ArrowRight') next = Math.min(buttons.length - 1, current + 1)
  else if (event.key === 'ArrowUp') next = Math.max(0, current - 7)
  else if (event.key === 'ArrowDown') next = Math.min(buttons.length - 1, current + 7)
  else if (event.key === 'Home') next = current - (current % 7)
  else if (event.key === 'End') next = current - (current % 7) + 6
  event.preventDefault()
  buttons[next]?.focus()
})

const query = new URLSearchParams(location.search)
for (const raw of query.getAll('defect')) {
  for (const name of raw.split(',').map((part) => part.trim()).filter(Boolean)) {
    if (!DEFECT_NAMES.includes(name)) throw new Error(`Unknown defect: ${name}`)
    defects.add(name)
  }
}
applyDefects()

window.__uiFixture = {
  get events() {
    return events
  },
  getState() {
    return {
      value: input.value,
      listOpen,
      activeIndex,
      activeDescendant: input.getAttribute('aria-activedescendant'),
      expanded: input.getAttribute('aria-expanded'),
      dialogOpen,
      error: errorEl.textContent,
      status: statusEl.textContent,
      defects: [...defects],
    }
  },
  setDefect,
  listDefects() {
    return [...defects]
  },
  clearEvents() {
    events.length = 0
  },
  reset() {
    input.value = ''
    clearError()
    closeList()
    closeDialog(false)
    statusEl.textContent = ''
    events.length = 0
  },
}
