import type {
  PublicKeyCredentialCreationOptionsJSON,
  PublicKeyCredentialRequestOptionsJSON,
} from '@simplewebauthn/browser'

import { ApiError, NOT_SIGNED_IN, postJson, postNoContent, request } from './client'
import type { components } from './generated/schema'
import type { User } from './types'

export type VerificationChallenge = components['schemas']['VerificationChallenge'] & {
  authentication_options: PublicKeyCredentialRequestOptionsJSON
}
export type RegistrationChallenge = components['schemas']['RegistrationChallenge'] & {
  registration_options: PublicKeyCredentialCreationOptionsJSON
}
export type VerifyFactor = components['schemas']['VerifyFactor']
export type VerifiedLogin = components['schemas']['VerifiedLogin']

export function login(email: string, password: string) {
  return postJson<User | VerificationChallenge>('/auth/login', { email, password })
}

export function verifyLogin(proof: VerifyFactor) {
  return postJson<VerifiedLogin>('/auth/login/verify', proof)
}

export async function logout(): Promise<void> {
  await postNoContent('/auth/logout')
}

export async function requestRegistration(email: string): Promise<void> {
  await postJson('/auth/register', { email } satisfies components['schemas']['RegistrationRequest'])
}

export async function completeRegistration(
  details: components['schemas']['CompleteRegistration'],
): Promise<void> {
  await postJson('/auth/register/complete', details)
}

export async function requestPasswordReset(email: string): Promise<void> {
  await postJson('/auth/forgot-password', { email })
}

export async function resetPassword(token: string, newPassword: string): Promise<void> {
  await postNoContent('/auth/reset-password', { token, new_password: newPassword })
}

export async function getCurrentUser(signal?: AbortSignal): Promise<User | null> {
  try {
    return await request<User>('/auth/me', { signal })
  } catch (error) {
    if (error instanceof ApiError && error.status === NOT_SIGNED_IN) return null
    throw error
  }
}

export async function changePassword(currentPassword: string, newPassword: string): Promise<void> {
  await postNoContent('/auth/password', {
    current_password: currentPassword,
    new_password: newPassword,
  })
}
