import { apiClient } from './client'
import type {
  LoginPayload,
  RegisterPayload,
  TokenResponse,
  UserAccount,
} from '../types/auth'

export async function registerUser(payload: RegisterPayload): Promise<TokenResponse> {
  const { data } = await apiClient.post<TokenResponse>('/auth/register', payload)
  return data
}

export async function loginUser(payload: LoginPayload): Promise<TokenResponse> {
  const { data } = await apiClient.post<TokenResponse>('/auth/login', payload)
  return data
}

export async function fetchCurrentUser(): Promise<UserAccount> {
  const { data } = await apiClient.get<UserAccount>('/auth/me')
  return data
}

export async function updatePassword(
  currentPassword: string,
  newPassword: string,
): Promise<{ message: string }> {
  const { data } = await apiClient.put<{ message: string }>('/auth/password', {
    current_password: currentPassword,
    new_password: newPassword,
  })
  return data
}

export async function logoutSession(): Promise<void> {
  await apiClient.post('/auth/logout')
}
