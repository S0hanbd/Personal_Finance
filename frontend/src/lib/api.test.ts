import { describe, it, expect } from 'vitest'
import { AxiosError, AxiosHeaders } from 'axios'
import { getApiError } from './api'

function axiosErr(data: unknown, status = 400): AxiosError {
  const headers = new AxiosHeaders()
  return new AxiosError('Request failed', 'ERR_BAD_REQUEST', { headers }, null, {
    data, status, statusText: '', headers, config: { headers },
  })
}

describe('getApiError', () => {
  it('reads {detail} and {error}', () => {
    expect(getApiError(axiosErr({ detail: 'Cannot delete a transfer leg.' }, 409))).toBe('Cannot delete a transfer leg.')
    expect(getApiError(axiosErr({ error: 'Insufficient balance' }))).toBe('Insufficient balance')
  })

  it('formats DRF field errors', () => {
    expect(getApiError(axiosErr({ amount: ['Must be positive.'], transaction_date: ['Required.'] })))
      .toBe('Amount: Must be positive. · Transaction date: Required.')
    expect(getApiError(axiosErr({ non_field_errors: ['Accounts must differ.'] }))).toBe('Accounts must differ.')
  })

  it('never spreads a string body into characters, hides HTML', () => {
    expect(getApiError(axiosErr('Bad thing'))).toBe('Bad thing')
    expect(getApiError(axiosErr('<!DOCTYPE html><html>500</html>', 500), 'Fallback')).toBe('Fallback')
  })

  it('names an outdated server when the endpoint does not exist', () => {
    expect(getApiError(axiosErr('\n<!doctype html><title>Not Found</title>', 404))).toMatch(/old version/)
    expect(getApiError(axiosErr({ detail: 'Not found.' }, 404))).toBe('Not found.')
  })

  it('handles network and non-axios errors', () => {
    const netErr = new AxiosError('Network Error', 'ERR_NETWORK')
    expect(getApiError(netErr)).toMatch(/network/i)
    expect(getApiError(new Error('boom'))).toBe('boom')
    expect(getApiError(null, 'fb')).toBe('fb')
  })
})
