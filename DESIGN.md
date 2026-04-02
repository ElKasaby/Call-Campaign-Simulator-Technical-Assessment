# 🧠 Call Campaign Simulator — Design Document

## Overview

This document explains the architecture, design decisions, and key trade-offs made in implementing the **Call Campaign Simulator**.

The system simulates outbound call campaigns under real-world constraints such as:

- Working hours
- Concurrency limits
- Retry mechanisms
- Daily usage caps
- Timezone awareness (Bonus)

## Goals

- Build a deterministic simulation (no real-time dependency)
- Respect all scheduling constraints
- Ensure scalability and clean separation of concerns
- Support testability using injected time abstraction (`IClock`)

## Architecture

The system is built around a **central scheduling loop (`tick`)** that acts as the campaign engine.

### Core Components

#### 1. Campaign Engine

- Entry point for all logic
- Responsible for:
  - Starting calls
  - Evaluating constraints
  - Scheduling future execution

#### 2. Customer Store

Tracks each phone number state:

```ts
{
  phoneNumber: string;
  processed: boolean;
  failedCount: number;
  inProgress: boolean;
}
```

#### 3. Active Calls Tracker

- Implemented as a `Set<string>`
- Tracks currently running calls
- Enforces `maxConcurrentCalls`

#### 4. Retry Queue (Min-Heap)

A priority queue sorted by `dueAt` timestamp:

```ts
{
  phoneNumber: string;
  dueAt: number;
  attempt: number;
}
```

**Why Min-Heap?**

- Efficient retrieval of earliest retry
- Time complexity: `O(log n)`

#### 5. Status Object

Tracks real-time campaign metrics:

- processed calls
- failed calls
- active calls
- pending retries
- daily usage

## Execution Flow

### Main Loop (`tick`)

1. Check if campaign is running
2. Reset daily usage if needed
3. Start as many calls as possible:
   - While constraints allow:
     - Select next number
     - Start call

4. If campaign completed → stop
5. Otherwise → schedule next execution

### Call Lifecycle

1. Select phone number:
   - Retry queue (priority)
   - Otherwise next unprocessed number

2. Start call:
   - Add to active calls
   - Call `CallHandler`

3. On completion:
   - Success → mark processed
   - Failure:
     - Retry if attempts remain
     - Otherwise mark as failed

4. Update status

## Scheduling Strategy

### Constraint Checks

Before starting any call:

- Concurrency limit not exceeded
- Within working hours
- Daily minutes cap not exceeded

### Working Hours

- Calculated using timezone-aware `DateTime` (Luxon)
- Calls only start within `[startTime, endTime)`
- If outside → schedule next valid window

### Retry Scheduling

- Failed calls are scheduled using:

  ```
  dueAt = now + retryDelayMs
  ```

- Stored in Min-Heap for efficient access

### Next Wake Strategy

The system calculates the next execution time based on:

- Next retry due time
- Next working window start
- Fallback interval (polling)

---

## Timezone Handling (Bonus)

- Implemented using **Luxon**
- All time calculations use configured timezone

### Key behaviors:

1. Working hours interpreted in campaign timezone
2. Daily cap resets at midnight in campaign timezone
3. Time comparisons are timezone-safe

## Testability

The system relies entirely on `IClock`:

- No usage of:
  - `Date.now()`
  - `setTimeout()`

### Benefits:

- Deterministic tests
- Simulated time control
- No flaky timing issues

## Edge Cases Considered

### Handled

- Retry prioritization over new calls
- Concurrency limits respected at all times
- Calls continue even after working hours end
- Daily reset at midnight
- Pause / resume behavior

### Partially Handled / Assumptions

#### 1. Daily Cap Prediction

- Current implementation checks only current usage
- Does not predict future call duration

**Trade-off:**

- Simpler implementation
- May slightly exceed cap in edge cases

#### 2. Retry Starvation

- Rare case where retry may be skipped if already active
- Not critical but can be improved

#### 3. Polling vs Event-driven

- Uses hybrid approach (event + periodic wake)
- Could be optimized further

#### 4. Empty Campaign

- Assumes non-empty customer list

## Possible Improvements

1. Predictive daily cap enforcement
2. Fully event-driven scheduler (no polling)
3. Fair retry scheduling (avoid starvation)
4. Better error handling and logging
5. Support distributed execution

## Conclusion

The system provides a clean, scalable, and testable solution for simulating call campaigns under real-world constraints.

The design prioritizes:

- Determinism
- Correctness
- Simplicity
- Extensibility

## Author

Mohamed Ahmed ElKasaby
Backend Engineer (Node.js / NestJS)
