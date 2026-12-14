# tinyqueue-lite

[![npm](https://img.shields.io/npm/v/tinyqueue-lite)](https://www.npmjs.com/package/tinyqueue-lite)
[![CI](https://github.com/spacejaxmsr/tinyqueue-lite/actions/workflows/ci.yml/badge.svg)](https://github.com/spacejaxmsr/tinyqueue-lite/actions/workflows/ci.yml)
[![license](https://img.shields.io/npm/l/tinyqueue-lite)](LICENSE)

Run asynchronous jobs in start order with a cap on parallel work. A small Node.js
service can use this to bound simultaneous file reads or requests without Redis
or runtime dependencies. Jobs live in memory and disappear on process exit.

- **Zero dependencies**, about 80 lines of code, TypeScript types included
- **Bounded concurrency**: at most `concurrency` tasks run at once
- **Backpressure**: an optional `maxWaiting` limit rejects new jobs fast with
  `QueueFullError` instead of letting the backlog grow without bound
- **Cancellation** with standard `AbortSignal`, before or during execution

## Install

Requires Node.js 20.5 or newer.

```sh
npm install tinyqueue-lite
```

## Usage

```js
import { readFile } from 'node:fs/promises'
import { TaskQueue } from 'tinyqueue-lite'

const queue = new TaskQueue({ concurrency: 2, maxWaiting: 4 })
const paths = ['README.md', 'package.json', 'LICENSE']
const sizes = await Promise.all(paths.map(path =>
  queue.add(async () => (await readFile(path)).length)
))
console.log(sizes)
```

### Shed load instead of queueing forever

```js
import { createServer } from 'node:http'
import { TaskQueue, QueueFullError } from 'tinyqueue-lite'

const queue = new TaskQueue({ concurrency: 4, maxWaiting: 100 })

createServer(async (req, res) => {
  try {
    const body = await queue.add(() => expensiveWork(req))
    res.end(body)
  } catch (error) {
    res.statusCode = error instanceof QueueFullError ? 503 : 500
    res.end()
  }
}).listen(3000)
```

### Cancel jobs and timeouts

```js
const result = await queue.add(
  signal => fetch('https://example.com', { signal }),
  { signal: AbortSignal.timeout(5000) }
)
```

## API

- `new TaskQueue({ concurrency, maxWaiting })` defaults to one active task and
  unlimited waiting jobs. Set a finite waiting limit to bound the backlog.
  Zero accepts jobs only when a slot is available.
- `queue.add(task, { signal })` returns a promise for the task result. The
  options object is optional. A full queue rejects with `QueueFullError`.
  A failed task rejects only its own promise. Handle each rejection.
- Pass an AbortController's signal to cancel before execution. Running tasks
  receive the signal as their first argument and must cooperate to stop.
  A slot stays occupied until the task settles.
- `queue.running` counts reserved slots. `queue.waiting` counts pending jobs.
  `await queue.onIdle()` waits until both counts reach zero.
  Completion order can differ from submission order.

Avoid waiting inside a job for the same queue to become idle or for nested
work when all slots are occupied. These dependencies can deadlock.
Use a durable queue if jobs must survive restarts or run across processes.

## Development

```sh
git clone https://github.com/spacejaxmsr/tinyqueue-lite.git
cd tinyqueue-lite
node --test
```

See [contributing](CONTRIBUTING.md), [security](SECURITY.md) and the
[changelog](CHANGELOG.md). Licensed under [MIT](LICENSE).
