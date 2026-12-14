import { addAbortListener } from 'node:events'

export class QueueFullError extends Error {
  constructor() {
    super('Task queue is full')
    this.name = 'QueueFullError'
  }
}

export class TaskQueue {
  #limit
  #maxWaiting
  #waiting = new Set()
  #running = 0
  #idle = new Set()

  constructor({ concurrency = 1, maxWaiting = Infinity } = {}) {
    if (!Number.isSafeInteger(concurrency) || concurrency < 1) {
      throw new RangeError('concurrency must be a positive integer')
    }
    if (maxWaiting !== Infinity && (!Number.isSafeInteger(maxWaiting) || maxWaiting < 0)) {
      throw new RangeError('maxWaiting must be a nonnegative integer or Infinity')
    }
    this.#limit = concurrency
    this.#maxWaiting = maxWaiting
  }

  get running() { return this.#running }
  get waiting() { return this.#waiting.size }

  async add(task, { signal } = {}) {
    if (typeof task !== 'function') throw new TypeError('Expected a function')
    if (signal !== undefined && !(signal instanceof AbortSignal)) {
      throw new TypeError('Expected an AbortSignal')
    }
    signal?.throwIfAborted()
    if (this.#running >= this.#limit && this.waiting >= this.#maxWaiting) {
      throw new QueueFullError()
    }

    return new Promise((resolve, reject) => {
      const job = { task, signal, resolve, reject }
      job.cancel = () => {
        if (this.#waiting.delete(job)) reject(signal.reason)
      }
      this.#waiting.add(job)
      if (signal) job.subscription = addAbortListener(signal, job.cancel)
      this.#drain()
    })
  }

  onIdle() {
    if (!this.#running && !this.waiting) return Promise.resolve()
    return new Promise(resolve => this.#idle.add(resolve))
  }

  #drain() {
    while (this.#running < this.#limit && this.waiting) {
      const job = this.#waiting.values().next().value
      this.#waiting.delete(job)
      job.subscription?.[Symbol.dispose]()
      this.#running++
      this.#run(job)
    }
    if (!this.#running && !this.waiting) {
      for (const resolve of this.#idle) resolve()
      this.#idle.clear()
    }
  }

  async #run({ task, signal, resolve, reject }) {
    try {
      // Defer user code so nested submissions cannot recurse into the scheduler.
      await Promise.resolve()
      signal?.throwIfAborted()
      resolve(await task(signal))
    } catch (error) {
      reject(error)
    } finally {
      this.#running--
      this.#drain()
    }
  }
}
