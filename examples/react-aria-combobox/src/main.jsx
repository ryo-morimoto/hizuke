import React, { useState } from 'react'
import { createRoot } from 'react-dom/client'
import { DateInput } from './DateInput.jsx'

function App() {
  const [hostLog, setHostLog] = useState([])
  const record = (source, key) => setHostLog((log) => [...log, `${source}:${key}`])

  return (
    <main data-live-announcer="true">
      <h1>hizuke example: React Aria ComboBox</h1>
      <p>React Aria の ComboBox と Calendar に hizuke の読み取りを接続した例。</p>

      <h2>表のセル（起動モード: 打ち始め / 空白 / Alt+↓ で開く）</h2>
      <table>
        <tbody>
          <tr>
            <td>
              <DateInput
                scene="table-cell"
                inputId="cell-1"
                label="日付1"
                onHostEnter={() => document.getElementById('cell-2')?.focus()}
                onHostKey={(key) => record('table-cell-1', key)}
              />
            </td>
            <td>
              <DateInput
                scene="table-cell"
                inputId="cell-2"
                label="日付2"
                onHostKey={(key) => record('table-cell-2', key)}
              />
            </td>
          </tr>
        </tbody>
      </table>

      <h2>フォームの欄（即時モード: focus で開く）</h2>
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
