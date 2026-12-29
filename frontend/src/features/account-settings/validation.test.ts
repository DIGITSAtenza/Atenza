import { expect, it } from 'vitest'
import { normalizeContact, passwordError } from './validation'

it('normalizes both mobile formats and permits removal', () => {
  expect(normalizeContact(' +639171234567 ')).toBe('09171234567')
  expect(normalizeContact('09171234567')).toBe('09171234567')
  expect(normalizeContact(' ')).toBeNull()
  for (const value of ['0917', '12345678901', '+639171234567+1']) {
    expect(() => normalizeContact(value)).toThrow()
  }
})
it('shares length and matching rules', () => {
  expect(passwordError('12345', '12345')).toBeTruthy()
  expect(passwordError('123456', '123457')).toBeTruthy()
  expect(passwordError('123456', '123456')).toBe('')
})
