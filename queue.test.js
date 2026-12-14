import test from 'node:test'
import assert from 'node:assert/strict'
import { TaskQueue, QueueFullError } from './index.js'

function gate() {
  let open
  const pending = new Promise(resolve => { open = resolve })
  return { pending, open }
}

test('starts FIFO, respects concurrency and wakes all idle observers', async () => {
  const q = new TaskQueue({ concurrency: 2 })
  const locks = [gate(), gate(), gate()]
  const starts = []
  const jobs = locks.map(({ pending }, i) => q.add(async () => {
    starts.push(i)
    await pending
    return i
  }))
  const idle = Promise.all([q.onIdle(), q.onIdle()])
  await Promise.resolve()
  assert.deepEqual(starts, [0, 1])
  assert.deepEqual([q.running, q.waiting], [2, 1])
  locks[1].open()
  await jobs[1]
  assert.deepEqual(starts, [0, 1, 2])
  locks[0].open()
  locks[2].open()
  await idle
  assert.deepEqual([q.running, q.waiting], [0, 0])
  assert.deepEqual(await Promise.all(jobs), [0, 1, 2])
})

test('throws and rejections release a slot', async () => {
  const q = new TaskQueue()
  await Promise.all([
    assert.rejects(q.add(() => { throw Error('sync') }), /sync/),
    assert.rejects(q.add(async () => { throw Error('async') }), /async/),
    q.add(() => 42).then(value => assert.equal(value, 42))
  ])
  await q.onIdle()
})

test('cancelling a queued job frees capacity immediately', async () => {
  const q = new TaskQueue({ maxWaiting: 1 })
  const lock = gate()
  const first = q.add(() => lock.pending)
  const controller = new AbortController()
  const job = q.add(() => assert.fail(), controller)
  await assert.rejects(q.add(() => 0), QueueFullError)
  controller.abort(Error('skip'))
  assert.equal(q.waiting, 0)
  const last = q.add(() => 7)
  await assert.rejects(job, /skip/)
  lock.open()
  await first
  assert.equal(await last, 7)
})

test('checks cancellation before start and passes signals through', async () => {
  const q = new TaskQueue()
  const controller = new AbortController()
  const job = q.add(() => assert.fail(), controller)
  controller.abort(Error('stop'))
  await assert.rejects(job, /stop/)
  await assert.rejects(q.add(() => assert.fail(), controller), /stop/)
  const { signal } = new AbortController()
  assert.equal(await q.add(s => s, { signal }), signal)
})

test('zero waiting slots still allows immediate work', async () => {
  const q = new TaskQueue({ maxWaiting: 0 })
  const job = q.add(() => 1)
  await assert.rejects(q.add(() => 2), QueueFullError)
  assert.equal(await job, 1)
})

test('validates inputs', async () => {
  for (const concurrency of [0, -1, 0.5, Infinity]) {
    assert.throws(() => new TaskQueue({ concurrency }), RangeError)
  }
  assert.throws(() => new TaskQueue({ maxWaiting: -1 }), RangeError)
  await assert.rejects(new TaskQueue().add(null), TypeError)
})

test('another listener cannot block removal of a cancelled job', async () => {
  const q = new TaskQueue()
  const controller = new AbortController()
  controller.signal.addEventListener('abort', event => event.stopImmediatePropagation())
  const first = q.add(() => 1)
  const job = q.add(() => assert.fail(), { signal: controller.signal })
  controller.abort(Error('cancel'))
  assert.equal(q.waiting, 0)
  await assert.rejects(job, /cancel/)
  await first
})
