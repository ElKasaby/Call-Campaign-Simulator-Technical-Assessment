# Call Campaign Simulator

A simulation system for managing outbound call campaigns, built with **Node.js + TypeScript**.

This project follows a strict interface contract and simulates real-world constraints such as working hours, concurrency limits, retry logic, and daily usage caps.

---

## Features

- Sequential processing of customer call list
- Working hours enforcement (startTime / endTime)
- Retry mechanism with configurable delay and limits
- Concurrent call handling (max parallel calls)
- Daily call duration cap with automatic reset
- Timezone-aware scheduling (Bonus Task)
- Fully controlled by a simulated clock (IClock)

---

## Architecture Overview

The system is designed around a **tick-based scheduling engine**:

- **Campaign Engine (`tick`)**
  - Drives execution
  - Starts calls when constraints allow
  - Schedules next execution

- **Customer Queue**
  - Tracks processing state per phone number

- **Retry Queue (Min-Heap)**
  - Prioritizes retries based on due time
  - Ensures earliest retry is processed first

- **Active Calls Set**
  - Tracks currently running calls
  - Enforces concurrency limits

---

## Tech Stack

- TypeScript
- Node.js (v18+)
- Luxon (for timezone handling)

---

## Installation

```bash
npm install
```

---

## Running the Project

```bash
npx ts-node test.ts
```

Or compile first:

```bash
tsc
node dist/test.js
```

---

## How It Works

### 1. Start Campaign

```ts
campaign.start();
```

- Begins processing customer list
- Respects all constraints

---

### 2. Pause / Resume

```ts
campaign.pause();
campaign.resume();
```

- Pause → stops starting new calls
- Resume → continues execution

---

### 3. Status Monitoring

```ts
campaign.getStatus();
```

Returns:

```ts
{
  state: "running" | "paused" | "completed",
  totalProcessed: number,
  totalFailed: number,
  activeCalls: number,
  pendingRetries: number,
  dailyMinutesUsed: number
}
```

## Core Logic

### Call Execution Flow

1. Check constraints:
   - Working hours
   - Concurrency
   - Daily minutes cap

2. Pick next number:
   - Retry queue (priority)
   - Otherwise from customer list

3. Start call via `CallHandler`

4. On completion:
   - Success → mark processed
   - Fail → schedule retry OR mark failed

### Retry Logic

- Each failed call is retried after `retryDelayMs`
- Max attempts controlled by `maxRetries`
- Implemented using a **MinHeap (priority queue)**

### Working Hours

- Calls only start between `startTime` and `endTime`
- Outside working hours:
  - No calls are initiated
  - System waits for next valid window

### Daily Cap

- Tracks total call duration per day
- Resets automatically at midnight (based on timezone)

### Timezone Support (Bonus)

- Uses IANA timezone (e.g., `"Africa/Cairo"`)
- All scheduling is based on configured timezone
- Handles:
  - Working hours
  - Daily reset

---

## Assumptions

- All phone numbers are unique
- Call duration is determined by `CallHandler`
- Entire dataset fits in memory
- Retry attempts include only failed calls
- Calls already in progress are allowed to finish even if:
  - Working hours end
  - Daily limit is reached

## Testing Strategy

- Uses injected `IClock` for deterministic time control
- No reliance on real time (`Date.now`, `setTimeout` not used directly)
- Allows simulation of:
  - Time jumps
  - Retry scheduling
  - Daily resets

## Completion Criteria

The campaign is marked as completed when:

- All customers are processed
- No retries remain
- No active calls are running

## Possible Improvements

- Smarter daily cap prediction (prevent overflow before starting calls)
- Better retry fairness handling
- Event-driven scheduling instead of interval-based wake-ups
- Metrics/logging system

## Author

Mohamed Ahmed ElKasaby
Backend Engineer (Node.js / NestJS)
