/** Small RFC 4180 CSV helpers used for exports and Categorizer samples.csv. */
export function parseCsv(text) {
  const input = text.replace(/^\uFEFF/, '')
  const rows = []
  let row = []
  let field = ''
  let quoted = false
  let index = 0
  while (index < input.length) {
    const char = input[index]
    if (quoted) {
      if (char === '"') {
        if (input[index + 1] === '"') {
          field += '"'
          index += 2
          continue
        }
        quoted = false
        index++
        continue
      }
      field += char
      index++
      continue
    }
    if (char === '"') {
      // Only a quote at the start of a field opens quoting.
      if (field.length === 0) {
        quoted = true
        index++
        continue
      }
      field += char
      index++
      continue
    }
    if (char === ',') {
      row.push(field)
      field = ''
      index++
      continue
    }
    if (char === '\r') {
      if (input[index + 1] === '\n') index++
      row.push(field)
      rows.push(row)
      row = []
      field = ''
      index++
      continue
    }
    if (char === '\n') {
      row.push(field)
      rows.push(row)
      row = []
      field = ''
      index++
      continue
    }
    field += char
    index++
  }
  if (quoted) {
    // Real-world exports can be slightly malformed; preserve the collected text.
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field)
    rows.push(row)
  }
  return rows
}

export function parseCsvObjects(text) {
  const rows = parseCsv(text)
  if (rows.length === 0) return []
  const header = rows[0]
  return rows.slice(1).filter(row => row.some(cell => cell !== '')).map((row) => {
    const record = {}
    for (let i = 0; i < header.length; i++) record[header[i]] = row[i] ?? ''
    return record
  })
}

export function csvEscape(value) {
  if (value === null || value === undefined) return ''
  const text = String(value)
  if (/[",\r\n]/.test(text)) return `"${text.replaceAll('"', '""')}"`
  return text
}

export function stringifyCsv(rows) {
  const lines = rows.map(row => row.map(csvEscape).join(','))
  return `\uFEFF${lines.join('\r\n')}\r\n`
}
