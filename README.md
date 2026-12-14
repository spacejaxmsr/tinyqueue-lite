# tinyqueue-lite

Run asynchronous jobs in start order with a cap on parallel work. A small Node.js
service can use this to bound simultaneous file reads or requests without Redis
or runtime dependencies. Jobs live in memory and disappear on process exit.

## Try it

Use Node.js 20.5 or newer. Clone the project and run the tests.

```sh
git clone https://github.com/spacejaxmsr/tinyqueue-lite.git
cd tinyqueue-lite
node --test
```

Save this as `example.mjs` in the checkout and run `node example.mjs`.

```js
import { readFile } from 'node:fs/promises'
import { TaskQueue } from './index.js'

const queue = new TaskQueue({ concurrency: 2, maxWaiting: 4 })
const paths = ['README.md', 'index.js', 'package.json']
const sizes = await Promise.all(paths.map(path =>
  queue.add(async () => (await readFile(path)).length)
))
console.log(sizes)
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

See [contributing](CONTRIBUTING.md) and [security](SECURITY.md).
Licensed under [MIT](LICENSE).
