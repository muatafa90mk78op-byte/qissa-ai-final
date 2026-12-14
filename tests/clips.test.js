import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { computeClipScore, selectDiverse, SCORE_WEIGHTS } from '../server/clips/scoring.js'
import {
  ASPECT_PROFILES,
  RenderError,
  buildRenderArgs,
  renderClip,
  validateClipRequest,
} from '../server/clips/render.js'

test('score weights sum to 100%', () => {
  const sum = Object.values(SCORE_WEIGHTS).reduce((a, b) => a + b, 0)
  assert.ok(Math.abs(sum - 1) < 1e-9)
})

test('computeClipScore weights components and exposes the breakdown', () => {
  const { score, breakdown } = computeClipScore({
    hook: 100, clarity: 100, payoff: 100, completeness: 100, delivery: 100, visual: 100,
  })
  assert.equal(score, 100)
  assert.equal(breakdown.hook.contribution, 25)
  const mixed = computeClipScore({ hook: 80, clarity: 60, payoff: 70, completeness: 90, delivery: 50, visual: 40 })
  assert.equal(mixed.score, Math.round(80 * 0.25 + 60 * 0.2 + 70 * 0.2 + 90 * 0.15 + 50 * 0.1 + 40 * 0.1))
})

test('computeClipScore refuses missing or out-of-range inputs', () => {
  assert.throws(() => computeClipScore({ hook: 80 }), /SCORE_COMPONENT_INVALID/)
  assert.throws(
    () => computeClipScore({ hook: 101, clarity: 1, payoff: 1, completeness: 1, delivery: 1, visual: 1 }),
    /SCORE_COMPONENT_INVALID:hook/,
  )
  assert.throws(() => computeClipScore(null), /SCORE_COMPONENTS_REQUIRED/)
})

test('selectDiverse drops near-duplicates and returns fewer rather than padding', () => {
  const picked = selectDiverse(
    [
      { id: 'a', start: 0, end: 30, score: 90 },
      { id: 'b', start: 5, end: 35, score: 85 },
      { id: 'c', start: 100, end: 130, score: 70 },
    ],
    { limit: 4 },
  )
  assert.deepEqual(picked.map((c) => c.id), ['a', 'c'])
})

test('validateClipRequest rejects unsafe or impossible requests', () => {
  const ok = { start: 1, end: 10, aspect: '9:16' }
  assert.equal(validateClipRequest(ok, 60).length, 9)
  assert.throws(() => validateClipRequest({ ...ok, aspect: '21:9' }, 60), RenderError)
  assert.throws(() => validateClipRequest({ ...ok, end: 0.5 }, 60), /End must be after start/)
  assert.throws(() => validateClipRequest({ ...ok, end: 90 }, 60), /past the end/)
  assert.throws(() => validateClipRequest({ ...ok, start: '1; rm -rf /' }, 60), /must be numbers/)
  assert.throws(() => validateClipRequest({ ...ok, cropX: 2 }, 60), /between 0 and 1/)
  assert.throws(() => validateClipRequest({ start: 0, end: 500, aspect: '1:1' }, 600), /between/)
})

test('buildRenderArgs is an argument array with H.264/AAC and no shell string', () => {
  const args = buildRenderArgs({ input: '/in.mp4', output: '/out.mp4', start: 2, end: 12, aspect: '4:5' })
  assert.ok(Array.isArray(args))
  assert.ok(args.includes('libx264') && args.includes('aac'))
  assert.ok(args.join(' ').includes('crop=1080:1350'))
  assert.equal(args.at(-1), '/out.mp4')
})

// Real media: renders all four aspect ratios from a generated source with audio
// and verifies each output with ffprobe.
test('renders playable MP4s in every aspect ratio with audio preserved', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'clipora-'))
  const src = path.join(dir, 'src.mp4')
  execFileSync('ffmpeg', [
    '-y', '-f', 'lavfi', '-i', 'testsrc=size=1280x720:rate=25:duration=6',
    '-f', 'lavfi', '-i', 'sine=frequency=440:duration=6',
    '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', src,
  ], { stdio: 'ignore' })

  for (const aspect of Object.keys(ASPECT_PROFILES)) {
    const out = path.join(dir, `${aspect.replace(':', 'x')}.mp4`)
    const info = await renderClip({ input: src, output: out, start: 1, end: 4, aspect, sourceHasAudio: true })
    assert.equal(info.width, ASPECT_PROFILES[aspect].width)
    assert.equal(info.height, ASPECT_PROFILES[aspect].height)
    assert.ok(info.hasAudio)
    assert.ok(Math.abs(info.durationSec - 3) < 1.5)
    assert.ok(info.sizeBytes > 0)
  }
  fs.rmSync(dir, { recursive: true, force: true })
})
