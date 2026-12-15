import axios from 'axios'
import { resetSession } from '@/lib/queryClient'

const api = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000/api',
  headers: { 'Content-Type': 'application/json' },
})

let isRefreshing = false
let failedQueue: Array<{ resolve: (value: unknown) => void; reject: (reason?: unknown) => void }> = []

const processQueue = (error: null | number) => {
  failedQueue.forEach((prom) => {
    if (error) prom.reject(error)
    else prom.resolve(null)
  })
  failedQueue = []
}

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('access_token')
  if (token) config.headers.Authorization = `Bearer ${token}`
  return config
})

api.interceptors.response.use(
  (res) => res,
  async (error) => {
    const originalRequest = error.config
    // A 401 from login/register means bad credentials, not an expired session
    const isAuthEndpoint = /\/auth\/(login|register)\/?$/.test(originalRequest?.url ?? '')
    if (error.response?.status === 401 && originalRequest && !originalRequest._retry && !isAuthEndpoint) {
      if (isRefreshing) {
        return new Promise((resolve, reject) => {
          failedQueue.push({ resolve, reject })
        })
          .then(() => api(originalRequest))
          .catch(() => Promise.reject(error))
      }
      originalRequest._retry = true
      isRefreshing = true
      const refreshToken = localStorage.getItem('refresh_token')
      if (!refreshToken) {
        isRefreshing = false
        processQueue(401)
        resetSession()
        window.location.href = '/login'
        return Promise.reject(error)
      }
      try {
        const response = await axios.post(
          `${import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000/api'}/token/refresh/`,
          { refresh: refreshToken }
        )
        const { access, refresh } = response.data
        localStorage.setItem('access_token', access)
        localStorage.setItem('refresh_token', refresh || refreshToken)
        originalRequest.headers.Authorization = `Bearer ${access}`
        processQueue(null)
        return api(originalRequest)
      } catch (refreshError) {
        processQueue(401)
        resetSession()
        window.location.href = '/login'
        return Promise.reject(refreshError)
      } finally {
        isRefreshing = false
      }
    }
    return Promise.reject(error)
  }
)

/** Flatten one DRF error value (string | string[] | nested object) into text. */
function flattenErrorValue(value: unknown): string {
  if (typeof value === 'string') return value
  if (Array.isArray(value)) return value.map(flattenErrorValue).filter(Boolean).join(', ')
  if (value && typeof value === 'object') {
    return Object.values(value).map(flattenErrorValue).filter(Boolean).join(', ')
  }
  return ''
}

function humanizeField(field: string): string {
  const label = field.replace(/_/g, ' ')
  return label.charAt(0).toUpperCase() + label.slice(1)
}

/**
 * Turn any API/network error into a short readable message.
 * Handles DRF `{detail}`, `{error}`, field errors (`{field: [msg]}`,
 * `non_field_errors`), and non-JSON bodies (HTML error pages, plain text).
 */
export function getApiError(err: unknown, fallback = 'Something went wrong. Please try again.'): string {
  if (!axios.isAxiosError(err)) {
    return err instanceof Error && err.message ? err.message : fallback
  }
  if (!err.response) return 'Network error. Check your connection and try again.'

  const data: unknown = err.response.data
  if (typeof data === 'string') {
    // The API answers a missing record in JSON; an HTML 404 means the server has no such endpoint
    if (err.response.status === 404 && data.trimStart().startsWith('<')) {
      return 'The app was updated but its server is still the old version. Close the app and start it again.'
    }
    // HTML error pages / plain-text bodies are not user-facing messages
    const text = data.trim()
    return text && text.length <= 200 && !text.startsWith('<') ? text : fallback
  }
  if (Array.isArray(data)) return flattenErrorValue(data) || fallback
  if (data && typeof data === 'object') {
    const record = data as Record<string, unknown>
    for (const key of ['detail', 'error', 'message', 'non_field_errors']) {
      const msg = flattenErrorValue(record[key])
      if (msg) return msg
    }
    const parts = Object.entries(record)
      .map(([field, value]) => {
        const msg = flattenErrorValue(value)
        return msg ? `${humanizeField(field)}: ${msg}` : ''
      })
      .filter(Boolean)
    if (parts.length > 0) return parts.join(' · ')
  }
  return fallback
}

export default api
