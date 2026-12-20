import React, { useState } from 'react'
import { createRoot } from 'react-dom/client'
import { DateInput } from './DateInput.jsx'

function App() {
  const [hostLog, setHostLog] = useState([])
  const record = (source, key) => setHostLog((log) => [...log, `${source}:${key}`])

  return (
    <main>
      <h1>hizuke S2 スパイク: React Aria ComboBox</h1>
      <p>ダミー候補で、キー・IME・ARIA とカレンダー接続の包み方を確かめる最小の入力欄。</p>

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
                  document.getElementById('cell-2')?.focus()
                }}
              />
            </td>
            <td>
              <DateInput scene="table-cell" inputId="cell-2" label="日付2" onHostKey={(key) => record('table-cell-2', key)} />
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
