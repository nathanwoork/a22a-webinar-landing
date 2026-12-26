import { claudeDownloads } from './claudeDb'

/** Offers a generated file to the user. Resolves false when they decline or it can't be saved here. */
export async function saveFile(name: string, content: string, type = 'text/plain'): Promise<boolean> {
  if (window.claude) {
    const d = await claudeDownloads()
    if (!d) return false
    try { await d.save({ filename: name, data: content }); return true } catch { return false }
  }
  const url = URL.createObjectURL(new Blob([content], { type }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
  return true
}

/** Pop-ups and the print dialog are blocked inside claude.ai, so pages there offer downloads instead. */
export const canPrint = () => !window.claude
