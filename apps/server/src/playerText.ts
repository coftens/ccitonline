/** Keep text separators when removing unsafe controls; never join two words or sentences. */
export function withTextBoundaries(text: string): string {
  return text.replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/gu, ' ');
}

/** The value displayed and checked by player text inputs. Angle brackets stay separators. */
export function sanitizePlayerText(input: unknown, max: number): string {
  if (typeof input !== 'string') return '';
  return [...withTextBoundaries(input).replace(/[<>]/g, ' ').trim()].slice(0, max).join('');
}
