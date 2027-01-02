import axios from 'axios'

export const TOKEN_STORAGE_KEY = 'fittrack_access_token'

function resolveApiBaseUrl(): string {
  const configured = import.meta.env.VITE_API_BASE_URL
  const host = typeof window !== 'undefined' ? window.location.hostname : ''
  if (
    (host.endsWith('.trycloudflare.com') ||
      host.endsWith('.netlify.app') ||
      host.endsWith('.workers.dev') ||
      host.endsWith('.pages.dev')) &&
    (!configured ||
      configured.includes('localhost') ||
      configured.includes('127.0.0.1'))
  ) {
    return '/api/v1'
  }
  return configured || 'http://localhost:8000/api/v1'
}

const apiBaseUrl = resolveApiBaseUrl()

export const apiClient = axios.create({
  baseURL: apiBaseUrl,
  timeout: 15000,
  headers: {
    'Content-Type': 'application/json',
  },
})

apiClient.interceptors.request.use((config) => {
  const token = localStorage.getItem(TOKEN_STORAGE_KEY)
  if (token) {
    config.headers.Authorization = `Bearer ${token}`
  }
  return config
})

export function getApiErrorMessage(error: unknown, fallback = 'Something went wrong.'): string {
  if (!axios.isAxiosError(error)) {
    return fallback
  }
  const detail = error.response?.data?.detail
  if (typeof detail === 'string' && detail.trim()) {
    return detail
  }
  if (Array.isArray(detail) && detail.length > 0) {
    const messages = detail
      .map((item) => (typeof item?.msg === 'string' ? item.msg : null))
      .filter((msg): msg is string => Boolean(msg))
    if (messages.length > 0) {
      return messages.join(' ')
    }
  }
  if (error.message) {
    return error.message
  }
  return fallback
}
