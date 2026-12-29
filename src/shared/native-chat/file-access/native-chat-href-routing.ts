import { isWindowsAbsolutePathLike } from '../../file-access/cross-platform-path'
import {
  encodeLocalPathHashes,
  fileLinkFragmentIndex,
  isBareFileLinkLocation,
  parseFileLinkLocation,
  type LineHashLocation
} from '../../file-links/file-link-location'
import { fileUriToFilesystemPath } from '../../file-links/file-uri-path'
import { splitLineRangeSuffix } from '../native-chat-code-range'
import { encodeWellFormedURIComponent } from '../../text/well-formed-uri-component'
import { decodeURIComponentOrOriginal } from '../../text/lenient-uri-decoding'

export type NativeChatHrefRoute =
  | { kind: 'web'; url: string }
  | {
      kind: 'file'
      pathText: string
      line: number | null
      column: number | null
      /** Set for `path:40-62` and `#L40-L62`: the link names lines `line`…`endLine`. */
      endLine?: number
      anchor?: string
      pathKind?: 'literal'
    }
  | { kind: 'none' }

const WEB_SCHEME_PATTERN = /^(?:https?|mailto):/i
const SCHEME_PATTERN = /^[A-Za-z][A-Za-z0-9+.-]*:/
// Why (local): `README.md:5-9` is a file range, though the scheme pattern matches it; upstream's
// `isBareFileLinkLocation` covers `README.md:5` and `Dockerfile:2`.
const BARE_FILE_RANGE_PATTERN = /^[^\s:/\\]+\.[\p{L}\p{N}_+-]+:\d+-\d+$/u
export const NATIVE_CHAT_FILE_HREF_PREFIX = '#orca-native-chat-file='
export const NATIVE_CHAT_LITERAL_FILE_HREF_PREFIX = '#orca-native-chat-file-path='
const MAX_NATIVE_CHAT_FILE_HREF_DECODES = 4

/** Location text keeps reply parsing; known tool paths retain every filename character. */
export function createNativeChatFileHref(
  pathText: string,
  pathKind: 'location' | 'literal' = 'location'
): string {
  const prefix =
    pathKind === 'literal' ? NATIVE_CHAT_LITERAL_FILE_HREF_PREFIX : NATIVE_CHAT_FILE_HREF_PREFIX
  return `${prefix}${encodeWellFormedURIComponent(pathText)}`
}

function decodeNativeChatFileHref(
  href: string,
  prefix = NATIVE_CHAT_FILE_HREF_PREFIX
): string | null {
  if (!href.startsWith(prefix)) {
    return null
  }
  try {
    const decoded = decodeURIComponent(href.slice(prefix.length))
    if (prefix === NATIVE_CHAT_LITERAL_FILE_HREF_PREFIX) {
      return decoded || null
    }
    return decoded && !decoded.startsWith(NATIVE_CHAT_FILE_HREF_PREFIX) ? decoded : null
  } catch {
    return null
  }
}

export function decodeNativeChatLiteralFileHref(href: string): string | null {
  return decodeNativeChatFileHref(href, NATIVE_CHAT_LITERAL_FILE_HREF_PREFIX)
}

export function isMarkdownFileLinkPath(pathText: string): boolean {
  return /\.(?:md|mdx|markdown)$/i.test(pathText)
}

type LineFragment = LineHashLocation & { endLine?: number }

export function parseNativeChatLineFragment(
  hash: string,
  requireCompleteFragment = false
): LineFragment | null {
  // A column (`#L12C5`) is kept; a column range keeps its start. A plain range (`#L40-L62`, local)
  // names lines line…endLine.
  const pattern = requireCompleteFragment
    ? /^(?:L|line-?)([1-9]\d*)(?:C(\d+)(?:-L?\d+(?:C\d+)?)?|-L?(\d+)(?:C\d+)?)?$/i
    : /^(?:L|line-?)([1-9]\d*)(?:C(\d+)|-L?([1-9]\d*))?\b/i
  const match = pattern.exec(decodeURIComponentOrOriginal(hash))
  if (!match) {
    return null
  }
  const line = Number(match[1])
  const column = Number(match[2]) || null
  const endLine = match[3] ? Number(match[3]) : undefined
  return endLine !== undefined && endLine > line ? { line, column, endLine } : { line, column }
}

/** Local: `path:40-62` becomes the path at line 40 through 62; anything else is left to the location parser. */
function rangeFileRoute(pathText: string): NativeChatHrefRoute {
  const range = splitLineRangeSuffix(pathText)
  if (range && range.endLine > range.startLine) {
    return {
      kind: 'file',
      pathText: range.pathText,
      line: range.startLine,
      column: null,
      endLine: range.endLine
    }
  }
  if (range) {
    return { kind: 'file', pathText: range.pathText, line: range.startLine, column: null }
  }
  return { kind: 'file', pathText, line: null, column: null }
}

function stripQueryAndHash(value: string): { pathText: string; hash: string } {
  const hashIndex = fileLinkFragmentIndex(value)
  const queryIndex = value.indexOf('?')
  const suffixIndex =
    hashIndex === -1 ? queryIndex : queryIndex === -1 ? hashIndex : Math.min(hashIndex, queryIndex)
  const pathText = suffixIndex === -1 ? value : value.slice(0, suffixIndex)
  const hash =
    hashIndex === -1
      ? ''
      : value.slice(hashIndex + 1, queryIndex > hashIndex ? queryIndex : undefined)
  return { pathText, hash }
}

/** The `#L` fragment wins for line and column, so a `:line(:col)` path suffix leaves the path. */
function toFileRoute(
  pathText: string,
  encodedPathText: string,
  hash: string,
  includeAnchor: boolean
): NativeChatHrefRoute {
  const requireCompleteFragment =
    includeAnchor &&
    hash !== '' &&
    isMarkdownFileLinkPath(
      decodeURIComponentOrOriginal(
        parseFileLinkLocation(encodedPathText)?.pathText ?? encodedPathText
      )
    )
  const fragment = parseNativeChatLineFragment(hash, requireCompleteFragment)
  if (!fragment) {
    const route = rangeFileRoute(pathText)
    return includeAnchor && hash && route.kind === 'file' ? { ...route, anchor: hash } : route
  }
  return {
    kind: 'file',
    pathText: parseFileLinkLocation(pathText)?.pathText ?? pathText,
    ...fragment
  }
}

export function routeNativeChatHref(href: string | null | undefined): NativeChatHrefRoute {
  return routeHref(href, false)
}

export function routeNativeChatHrefWithAnchor(href: string): NativeChatHrefRoute {
  return routeHref(href, true)
}

function routeHref(href: string | null | undefined, includeAnchor: boolean): NativeChatHrefRoute {
  let trimmed = href?.trim()
  if (!trimmed) {
    return { kind: 'none' }
  }
  if (trimmed.startsWith(NATIVE_CHAT_LITERAL_FILE_HREF_PREFIX)) {
    const pathText = decodeNativeChatLiteralFileHref(trimmed)
    return pathText
      ? { kind: 'file', pathText, line: null, column: null, pathKind: 'literal' }
      : { kind: 'none' }
  }
  let isLiteralFileLocation = false
  for (let depth = 0; depth < MAX_NATIVE_CHAT_FILE_HREF_DECODES; depth += 1) {
    const encodedFileHref = decodeNativeChatFileHref(trimmed)
    if (!encodedFileHref) {
      break
    }
    trimmed = encodedFileHref.trim()
    isLiteralFileLocation = true
  }
  if (!trimmed || trimmed.startsWith(NATIVE_CHAT_FILE_HREF_PREFIX)) {
    return { kind: 'none' }
  }
  if (isLiteralFileLocation) {
    // Why: `#`, `?` and `%XX` are legal filename characters, not URL syntax, in wrapped text.
    return rangeFileRoute(trimmed)
  }
  if (trimmed.startsWith('#')) {
    return { kind: 'none' }
  }
  if (WEB_SCHEME_PATTERN.test(trimmed)) {
    return { kind: 'web', url: trimmed }
  }
  // Codex links files as `sandbox:/abs/path`; read it as the file: URL it names.
  if (/^sandbox:\/(?!\/)/i.test(trimmed)) {
    trimmed = `file://${trimmed.slice('sandbox:'.length)}`
  }
  if (/^file:/i.test(trimmed)) {
    let url: URL
    try {
      url = new URL(encodeLocalPathHashes(trimmed))
    } catch {
      return { kind: 'none' }
    }
    const pathText = fileUriToFilesystemPath(url)
    if (!pathText) {
      return { kind: 'none' }
    }
    return toFileRoute(pathText, url.pathname, url.hash.slice(1), includeAnchor)
  }
  const { pathText, hash } = stripQueryAndHash(trimmed)
  const decodedPathText = decodeURIComponentOrOriginal(pathText)
  if (
    SCHEME_PATTERN.test(pathText) &&
    // markdown-it writes `C:\a.png` as `C:%5Ca.png`.
    !isWindowsAbsolutePathLike(decodedPathText) &&
    !isBareFileLinkLocation(pathText) &&
    !BARE_FILE_RANGE_PATTERN.test(pathText)
  ) {
    return { kind: 'none' }
  }
  return decodedPathText
    ? toFileRoute(decodedPathText, pathText, hash, includeAnchor)
    : { kind: 'none' }
}
