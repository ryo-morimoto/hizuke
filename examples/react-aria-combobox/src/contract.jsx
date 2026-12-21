import React, { useLayoutEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { flushSync } from 'react-dom'
import { DateInput } from './DateInput.jsx'

function Harness() {
  const [state, setState] = useState({ premise: null, seq: 0 })
  const inputRef = useRef(null)
  const nextRowRef = useRef(null)

  useLayoutEffect(() => {
    window.__uiContract = {
      setup(premise) {
        flushSync(() => {
          setState((previous) => ({ premise, seq: previous.seq + 1 }))
        })
      },
      getState() {
        if (inputRef.current?.getState) return inputRef.current.getState()
        return {
          value: null,
          calendarFocusDate: null,
          focus: 'host',
          errorKind: 'none',
          errorText: '',
        }
      },
    }
  }, [])

  const { premise, seq } = state
  if (!premise) return null

  const initial = {
    input: premise.input !== '' ? premise.input : premise.baseDate ?? '',
    committed: premise.baseDate ?? null,
    today: premise.today,
    surface: premise.surface,
    selectedIndex:
      premise.selectedIndex === null || premise.selectedIndex === undefined
        ? -1
        : premise.selectedIndex,
    candidates: premise.candidates,
    focusDate: premise.calendarFocusDate ?? undefined,
    inputBeforeEdit: premise.inputBeforeEdit,
  }

  const dateInput = (
    <DateInput
      key={seq}
      ref={inputRef}
      scene={premise.scene}
      inputId="date-input"
      label={premise.label ?? '日付'}
      hint={premise.hint ?? '日付を入力してください'}
      today={premise.today}
      initial={initial}
      onHostEnter={() => nextRowRef.current?.focus()}
    />
  )

  if (premise.scene === 'table-cell') {
    return (
      <main data-live-announcer="true">
        <h1>日付の入力（UI 契約）</h1>
        <table>
        <tbody>
          <tr>
            <td>日付の入力</td>
            <td>{dateInput}</td>
          </tr>
          <tr>
            <td>次の行</td>
            <td>
              <button type="button" id="next-row" data-host-focus="table-next-row" ref={nextRowRef}>
                次の行の日付
              </button>
            </td>
          </tr>
        </tbody>
        </table>
      </main>
    )
  }

  return (
    <main data-live-announcer="true">
      <h1>日付の入力（UI 契約）</h1>
      <form
        onSubmit={(event) => {
          event.preventDefault()
        }}
      >
        {dateInput}
        <button type="submit">確定</button>
      </form>
    </main>
  )
}

createRoot(document.getElementById('root')).render(<Harness />)
