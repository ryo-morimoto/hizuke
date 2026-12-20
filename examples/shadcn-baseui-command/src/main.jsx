import React, { useState } from 'react'
import { createRoot } from 'react-dom/client'
import { DateInput } from './DateInput.jsx'

function App() {
  const [hostLog, setHostLog] = useState([])
  const record = (source, key) => setHostLog((log) => [...log, `${source}:${key}`])

  return (
    <main>
      <h1>hizuke example: Base UI Autocomplete + react-day-picker</h1>
      <p>shadcn/Base UI 側の実装方式。Base UI の Combobox ではなく自由入力できる Autocomplete を使う。</p>

      <h2>表のセル（開始モード: 打ち始め / 空白 / Alt+↓ で開く）</h2>
      <table>
        <tbody>
          <tr>
            <td>
              <DateInput
                scene="table-cell"
                inputId="cell-1"
                label="日付1"
                onHostKey={(key) => {
                  record('table-cell-1', key)
                  if (key === 'Enter') document.getElementById('cell-2')?.focus()
                }}
              />
            </td>
          </tr>
          <tr>
            <td>
              <DateInput
                scene="table-cell"
                inputId="cell-2"
                label="日付2"
                hostFocus="table-next-row"
                onHostKey={(key) => record('table-cell-2', key)}
              />
            </td>
          </tr>
        </tbody>
      </table>

      <h2>フォームの欄（開始モード: focus で開く）</h2>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          record('form', 'Submit')
        }}
      >
        <DateInput scene="form-field" inputId="form-date" label="日付（フォーム）" onHostKey={(key) => record('form', key)} />
      </form>

      <p className="host-log" aria-live="polite">
        hostReceived: {hostLog.join(', ') || 'なし'}
      </p>
    </main>
  )
}

createRoot(document.getElementById('root')).render(<App />)
