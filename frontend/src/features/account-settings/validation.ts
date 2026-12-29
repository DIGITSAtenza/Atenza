export const minimumPasswordLength = 6

export function passwordError(password: string, confirm: string) {
  if (password.length < minimumPasswordLength) { return 'Use at least six characters.' }
  if (password !== confirm) { return 'Passwords do not match.' }
  return ''
}

export function normalizeContact(input: string) {
  const value = input.trim()
  if (!value) { return null }
  if (!/^(?:0|\+63)9[0-9]{9}$/.test(value)) {
    throw Error('Enter a mobile number like 09171234567 or +639171234567.')
  }
  return value.replace(/^\+63/, '0')
}
