export class ReviewError extends Error {
  constructor(message: string, readonly refresh = false, readonly duplicate = false) { super(message) }
}

export function classify(code: string, message: string) {
  if (code === '23505') { return new ReviewError('A case already exists. Review the existing case before continuing.', true, true) }
  if (code === '40001' || /Review changed/i.test(message)) { return new ReviewError('Another reviewer updated this case. Review the latest details before acting.', true) }
  if (/Attendance changed/i.test(message)) { return new ReviewError('Attendance changed. Compare the original, current and proposed marks before deciding.', true) }
  if (/window closed|appeal expired/i.test(message)) { return new ReviewError('The deadline has passed. Contact an administrator about available options.', true) }
  if (/finish the event/i.test(message)) { return new ReviewError('Complete the event before approving attendance.', true) }
  if (/evidence|files|PNG/i.test(message)) { return new ReviewError('Check the file types, sizes and remaining evidence allowance.') }
  if (/membership|officer|account|permission|unavailable/i.test(message) || code === '42501') {
    return new ReviewError('This action is no longer available for your account or this case.', true)
  }
  return new ReviewError('Could not save this action. Check the case and try again.')
}
