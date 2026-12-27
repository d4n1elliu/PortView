import {
  browserSupportsWebAuthn,
  startAuthentication,
  startRegistration,
} from '@simplewebauthn/browser'
import type { RegistrationChallenge, VerificationChallenge, VerifyFactor } from '../api/auth'

export function supportsPasskeys() {
  return window.isSecureContext && browserSupportsWebAuthn()
}

function promptError(error: unknown) {
  const name = typeof error === 'object' && error && 'name' in error ? error.name : null
  if (name === 'InvalidStateError') {
    return new Error('This device already has a passkey for PortView. Try another device.')
  }
  if (name === 'SecurityError') {
    return new Error('Open PortView on its original address to use your passkey.')
  }
  return new Error('The passkey prompt was cancelled or unavailable. Try again.')
}

export async function factorProof(
  challenge: VerificationChallenge,
  code?: string,
): Promise<VerifyFactor> {
  const challenge_id = challenge.challenge_id
  if (code !== undefined) return { challenge_id, recovery_code: code.trim() }
  try {
    const credential = await startAuthentication({
      optionsJSON: challenge.authentication_options,
    })
    return { challenge_id, credential }
  } catch (error) {
    throw promptError(error)
  }
}

export async function createPasskey(challenge: RegistrationChallenge, label: string) {
  try {
    const credential = await startRegistration({
      optionsJSON: challenge.registration_options,
    })
    return { challenge_id: challenge.challenge_id, label: label.trim(), credential }
  } catch (error) {
    throw promptError(error)
  }
}
