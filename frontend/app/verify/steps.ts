import type { VerifyResult } from '../lib/evidenceVerify'

export type StepState = 'wait' | 'ok' | 'fail' | 'open'
export interface CheckStep { title: string; line: string; state: StepState }

/** The verifier's own sentences about the signature and the key (lib/evidenceVerify.ts). Every other problem names a file. */
const UNREAD_KEY = 'the public key or the signature could not be read'
const SIGNATURE = ['the signature does not match the manifest', 'the manifest names a different signing key than the key in the pack', UNREAD_KEY]
const OTHER_KEY = 'the pack was not signed by the trusted key'

const TITLES = ['Open the file', 'Compare every file', 'Check the signature', 'Compare the key'] as const
const steps = (rows: Array<[string, StepState]>): CheckStep[] => rows.map(([line, state], i) => ({ title: TITLES[i], line, state }))

/**
 * The four checks of a signed report as steps, read from the verifier's result. `open` is a check that did not run (no trusted key was
 * given, or something before it could not be read): it is said in words and is never drawn as passed.
 */
export function checkSteps(r: VerifyResult | null, trustedGiven: boolean): CheckStep[] {
  if (!r) {
    return steps([
      ['The report is read in this tab.', 'wait'],
      ['Each SHA-256 is computed again and compared with the list.', 'wait'],
      ['The signature is checked against the list and the key.', 'wait'],
      ['The key is compared with the one you trust.', 'wait'],
    ])
  }
  if (r.status === 'unreadable') return steps([['The file could not be read as a report.', 'fail'], ['Not checked.', 'open'], ['Not checked.', 'open'], ['Not checked.', 'open']])

  const signature = r.problems.filter((p) => SIGNATURE.includes(p))
  const files = r.problems.filter((p) => !SIGNATURE.includes(p) && p !== OTHER_KEY)
  const key: [string, StepState] = r.problems.includes(OTHER_KEY) ? ['The report was not signed by the key you trust.', 'fail']
    : signature.includes(UNREAD_KEY) ? ['Not checked.', 'open']
      : trustedGiven ? ['It is the key you trust.', 'ok']
        : ['No trusted key was given, so the origin is not shown.', 'open']
  return steps([
    [`${r.fileCount} ${r.fileCount === 1 ? 'file is' : 'files are'} listed.`, 'ok'],
    files.length ? [files[0], 'fail'] : ['Every SHA-256 matches the list.', 'ok'],
    signature.length ? [signature[0], 'fail'] : [`The signature fits the key ${r.signedBy}.`, 'ok'],
    key,
  ])
}
