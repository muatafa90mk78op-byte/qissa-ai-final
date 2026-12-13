import test from 'node:test'
import assert from 'node:assert/strict'
import { classifyUrl, isPrivateAddress } from '../server/ingest/url.js'

test('classifies YouTube links as metadata-only provider', () => {
  for (const link of [
    'https://www.youtube.com/watch?v=abc123',
    'https://youtu.be/abc123',
    'https://m.youtube.com/watch?v=abc123',
  ]) {
    assert.equal(classifyUrl(link).provider, 'youtube')
  }
})

test('classifies Google Drive links separately', () => {
  assert.equal(classifyUrl('https://drive.google.com/file/d/abc/view').provider, 'google_drive')
})

test('classifies other http(s) links as direct media candidates', () => {
  assert.equal(classifyUrl('https://cdn.example.com/video.mp4').provider, 'direct')
})

test('rejects non-http schemes and malformed input', () => {
  assert.throws(() => classifyUrl('ftp://example.com/video.mp4'), /INVALID_URL/)
  assert.throws(() => classifyUrl('not a url'), /INVALID_URL/)
  assert.throws(() => classifyUrl(''), /INVALID_URL/)
})

test('blocks private, loopback and link-local addresses', () => {
  for (const ip of ['127.0.0.1', '10.1.2.3', '192.168.1.10', '169.254.1.1', '::1', 'fd00::1']) {
    assert.equal(isPrivateAddress(ip), true, ip)
  }
})

test('allows public addresses', () => {
  for (const ip of ['8.8.8.8', '1.1.1.1', '2606:4700:4700::1111']) {
    assert.equal(isPrivateAddress(ip), false, ip)
  }
})
