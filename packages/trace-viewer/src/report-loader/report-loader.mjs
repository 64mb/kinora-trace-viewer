import './zip.min.js'

const { BlobReader, ZipReader } = globalThis.zip
const ZIP_TYPE = 'application/zip'
const MIB = 1024 ** 2
const MAX_ENTRIES = 50_000
const MAX_HTML_BYTES = 64 * MIB
const MAX_JSON_BYTES = 32 * MIB
const MAX_TOTAL_JSON_BYTES = 128 * MIB
const MAX_ATTACHMENT_BYTES = 512 * MIB
const REPORT_TEMPLATE = /<template\s+id=["']playwrightReportBase64["']\s*>\s*data:application\/zip;base64,([A-Z0-9+/=\s]+)<\/template>\s*(?:<\/body>\s*)?(?:<\/html>\s*)?$/i

function openZip(blob) {
  return new ZipReader(new BlobReader(blob), { useWebWorkers: false, checkSignature: true })
}

async function indexZip(reader) {
  const entries = new Map()
  let hasDuplicates = false
  let count = 0
  for await (const entry of reader.getEntriesGenerator()) {
    if (++count > MAX_ENTRIES)
      throw new Error('The ZIP contains too many entries.')
    if (entry.directory)
      continue
    if (entries.has(entry.filename))
      hasDuplicates = true
    entries.set(entry.filename, entry)
  }
  return { entries, hasDuplicates }
}

async function extract(entry, maxBytes, type) {
  if (entry.uncompressedSize > maxBytes)
    throw new Error('A file in the ZIP is too large to open in the browser.')

  const chunks = []
  let size = 0
  await entry.getData(new WritableStream({
    write(chunk) {
      size += chunk.byteLength
      if (size > maxBytes)
        throw new Error('A file in the ZIP is too large to open in the browser.')
      chunks.push(chunk)
    },
  }))
  return new Blob(chunks, { type })
}

function isRelativePath(path) {
  return typeof path === 'string' && !/[\\:?#]/.test(path)
    && path.split('/').every(part => part && part !== '.' && part !== '..')
}

function resolveAttachment(entries, prefix, path) {
  if (typeof path === 'string' && path.startsWith('./'))
    path = path.slice(2)
  if (!isRelativePath(path))
    return undefined
  const exact = entries.get(prefix + path)
  if (exact)
    return exact
  // Playwright may URI-encode file names in its report links
  try {
    const decoded = decodeURIComponent(path)
    return isRelativePath(decoded) ? entries.get(prefix + decoded) : undefined
  }
  catch {
    return undefined
  }
}

function decodeBase64(value) {
  const binary = atob(value)
  return Uint8Array.from(binary, char => char.charCodeAt(0))
}

async function sniffReport(reader) {
  const { entries, hasDuplicates } = await indexZip(reader)
  if ([...entries.keys()].some(path => /^[^/]+\.trace$/i.test(path)))
    return undefined

  const candidates = [...entries.keys()].filter(path =>
    isRelativePath(path) && /(?:^|\/)index\.html$/i.test(path))
  candidates.sort((a, b) => a.split('/').length - b.split('/').length)
  let remainingHtml = MAX_HTML_BYTES
  for (const path of candidates) {
    const entry = entries.get(path)
    if (entry.uncompressedSize > remainingHtml)
      continue
    remainingHtml -= entry.uncompressedSize
    const html = await (await extract(entry, entry.uncompressedSize)).text()
    const match = html.match(REPORT_TEMPLATE)
    if (match)
      return { entries, hasDuplicates, path, data: match[1] }
  }
  return undefined
}

async function readReport(file) {
  const header = new Uint8Array(await file.slice(0, 4).arrayBuffer())
  if (header[0] !== 0x50 || header[1] !== 0x4B)
    return undefined

  const outer = openZip(file)
  let retained = false
  try {
    const report = await sniffReport(outer).catch(() => undefined)
    if (!report)
      return undefined
    if (report.hasDuplicates)
      throw new Error('The report ZIP contains duplicate file paths.')

    const prefix = report.path.slice(0, -'index.html'.length)
    const traces = await readReportData(new Blob([decodeBase64(report.data)]), path => resolveAttachment(report.entries, prefix, path))
    retained = true
    return {
      name: file.name,
      traces,
      close: () => outer.close(),
    }
  }
  finally {
    if (!retained)
      await outer.close()
  }
}

async function readReportData(blob, findAttachment) {
  const reader = openZip(blob)
  try {
    const { entries, hasDuplicates } = await indexZip(reader)
    if (hasDuplicates)
      throw new Error('The report data ZIP contains duplicate file paths.')
    let remaining = MAX_TOTAL_JSON_BYTES
    async function readJson(path) {
      const entry = entries.get(path)
      if (!entry)
        throw new Error('A Playwright report data file is missing.')
      const data = await extract(entry, Math.min(MAX_JSON_BYTES, remaining))
      remaining -= data.size
      return JSON.parse(await data.text())
    }

    const summary = await readJson('report.json')
    if (!Array.isArray(summary.files))
      throw new TypeError('The Playwright report has no test file list.')
    const traces = []
    for (const file of summary.files) {
      if (typeof file.fileId !== 'string' || !/^[\w-]+$/.test(file.fileId))
        throw new Error('The Playwright report contains an invalid test file ID.')
      const details = await readJson(`${file.fileId}.json`)
      for (const test of list(details.tests))
        collectTraces(traces, test, file.fileName, findAttachment)
    }
    return traces
  }
  finally {
    await reader.close()
  }
}

function list(value) {
  return Array.isArray(value) ? value : []
}

function string(value, fallback = '') {
  return typeof value === 'string' ? value : fallback
}

function collectTraces(traces, test, fileName, findAttachment) {
  const title = [...list(test?.path).filter(item => typeof item === 'string'), string(test?.title, string(fileName, 'Untitled test'))].join(' › ')
  const project = string(test?.projectName)
  const results = list(test?.results)
  for (const [index, result] of results.entries()) {
    const retry = typeof result?.retry === 'number' ? result.retry : index
    const matches = []
    for (const attachment of list(result?.attachments)) {
      const name = string(attachment?.name).split(/[\\/]/).pop()
      if (name !== 'trace' && !/^trace(?:[-_.].*)?\.zip$/i.test(name))
        continue
      const entry = findAttachment(attachment?.path)
      if (entry && /\.zip$/i.test(entry.filename))
        matches.push({ name, entry })
    }
    for (const [index, { name, entry }] of matches.entries()) {
      const zipName = /\.zip$/i.test(name) ? name : 'trace.zip'
      const metadata = [project]
      if (results.length > 1 || retry > 0)
        metadata.push(`Attempt ${retry + 1}`)
      if (matches.length > 1)
        metadata.push(name === 'trace' ? `Trace ${index + 1}` : name)
      traces.push({
        title,
        detail: metadata.filter(Boolean).join(' · '),
        async extract() {
          const blob = await extract(entry, MAX_ATTACHMENT_BYTES, ZIP_TYPE)
          return new File([blob], zipName, { type: ZIP_TYPE })
        },
      })
    }
  }
}

// the latest archive selection owns the next report or plain trace
export function createArchiveLoader({ showReport, loadTrace, showError }) {
  let activeReport
  let generation = 0

  return async (file) => {
    const current = ++generation
    try {
      const report = await readReport(file)
      if (current !== generation) {
        await report?.close()
        return
      }

      const previous = activeReport
      activeReport = report
      showReport(report)
      await previous?.close()
      if (!report && current === generation)
        await loadTrace(file)
    }
    catch (error) {
      if (current === generation)
        showError(`Could not open ZIP: ${string(error?.message, 'invalid archive')}`)
    }
  }
}
