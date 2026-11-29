import { useCallback, useMemo, useRef, useState } from 'react'
import { signInToClaudeAccount } from '@/lib/provider-accounts/claude-account-sign-in'
import type { NativeChatSignIn } from './native-chat-host-setup'

/** Offer selected-account sign-in until successful, then report signed in until the failure or failure-row count changes. */
export function useManagedClaudeSignIn(
  accountId: string | null,
  accountEmail: string | undefined,
  failure: unknown,
  failureRows: number
): NativeChatSignIn | null {
  const [signingIn, setSigningIn] = useState(false)
  // Why a ref: the notice and a transcript row both sign in, and state lags a double press.
  const signingInRef = useRef(false)
  const [signedInFor, setSignedInFor] = useState<{
    accountId: string
    failure: unknown
    rows: number
  } | null>(null)
  const signIn = useCallback(() => {
    if (!accountId || signingInRef.current) {
      return
    }
    signingInRef.current = true
    setSigningIn(true)
    void signInToClaudeAccount(accountId)
      .then((signedIn) => {
        if (signedIn) {
          setSignedInFor({ accountId, failure, rows: failureRows })
        }
      })
      .finally(() => {
        signingInRef.current = false
        setSigningIn(false)
      })
  }, [accountId, failure, failureRows])
  // Signing in one account says nothing about another the chat moved to since.
  const signedInSinceFailure =
    signedInFor !== null &&
    signedInFor.accountId === accountId &&
    signedInFor.failure === failure &&
    signedInFor.rows === failureRows
  // Why memoized: rows read it through context, and a chat re-renders on every streamed token.
  return useMemo(
    () =>
      accountId
        ? {
            signingIn,
            signedIn: signedInSinceFailure,
            signIn,
            ...(accountEmail ? { accountEmail } : {})
          }
        : null,
    [accountId, accountEmail, signedInSinceFailure, signingIn, signIn]
  )
}
