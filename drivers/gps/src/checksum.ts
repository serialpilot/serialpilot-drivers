export function computeChecksum(body: string): number {
  let cs = 0
  for (let i = 0; i < body.length; i++) {
    cs ^= body.charCodeAt(i) & 0xff
  }
  return cs
}

export function verifySentence(sentence: string): string | null {
  if (!sentence.startsWith('$')) return null
  const star = sentence.lastIndexOf('*')
  if (star < 0 || sentence.length - star !== 3) return null
  const body = sentence.slice(1, star)
  const declared = sentence.slice(star + 1)
  if (!/^[0-9a-fA-F]{2}$/.test(declared)) return null
  const expected = computeChecksum(body)
  if (parseInt(declared, 16) !== expected) return null
  return body
}
