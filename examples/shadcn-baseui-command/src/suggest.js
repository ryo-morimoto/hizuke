// S2 スパイク用のダミー候補。B3b で hizuke の読み取り結果に置き換える。
export const TODAY = '2026-12-20'

export function suggest(input) {
  if (input === '明日') {
    return {
      status: 'decided',
      selected: 0,
      candidates: [{ id: '2026-12-21', label: '明日 12/21(月)', date: '2026-12-21' }],
    }
  }
  if (input === '12') {
    return {
      status: 'ambiguous',
      selected: -1,
      candidates: [
        { id: '2027-01-12', label: '12日 2027-01-12', date: '2027-01-12' },
        { id: '2026-12-29', label: '12日後 2026-12-29', date: '2026-12-29' },
      ],
    }
  }
  if (input === '') {
    return {
      status: 'empty',
      selected: -1,
      candidates: [
        { id: '2026-12-20', label: '今日 12/20(日)', date: '2026-12-20' },
        { id: '2026-12-21', label: '明日 12/21(月)', date: '2026-12-21' },
      ],
    }
  }
  return {
    status: 'unreadable',
    selected: -1,
    candidates: [{ id: 'calendar', label: 'カレンダー', date: null }],
  }
}
