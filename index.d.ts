export class QueueFullError extends Error {
  constructor()
  readonly name: 'QueueFullError'
}

export interface TaskQueueOptions {
  /** Maximum number of tasks running at once. Positive integer, default `1`. */
  concurrency?: number
  /** Maximum number of jobs waiting for a slot. Nonnegative integer or `Infinity` (default). */
  maxWaiting?: number
}

export interface AddOptions {
  /** Cancels the job while it waits. Running tasks receive it as their first argument. */
  signal?: AbortSignal
}

export class TaskQueue {
  constructor(options?: TaskQueueOptions)
  /** Number of reserved (running) slots. */
  readonly running: number
  /** Number of jobs waiting for a slot. */
  readonly waiting: number
  /**
   * Queues a task and resolves with its result.
   * Rejects with `QueueFullError` when the waiting list is full,
   * or with `signal.reason` when cancelled before the task starts.
   */
  add<T>(task: (signal: AbortSignal | undefined) => T | PromiseLike<T>, options?: AddOptions): Promise<Awaited<T>>
  /** Resolves when no tasks are running or waiting. */
  onIdle(): Promise<void>
}
