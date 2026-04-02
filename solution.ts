// solution.ts

import {
  IClock,
  CallHandler,
  CampaignConfig,
  CampaignStatus,
  ICampaign,
} from "./interfaces";

import { DateTime } from "luxon";

/**
 * Assumptions:
 * - Time is controlled via IClock
 * - Luxon is used ONLY for timezone-safe calculations
 * - Retry queue is implemented as a min-heap (priority queue)
 * - Daily minutes are tracked in minutes (float)
 */

type CustomerItem = {
  phoneNumber: string;
  processed: boolean;
  failedCount: number;
  inProgress?: boolean;
};

type RetryItem = {
  phoneNumber: string;
  dueAt: number;
  attempt: number;
};

// ===== Priority Queue (Min Heap) =====
class MinHeap {
  private heap: RetryItem[] = [];

  push(item: RetryItem) {
    this.heap.push(item);
    this.bubbleUp();
  }

  pop(): RetryItem | undefined {
    if (this.heap.length === 0) return undefined;
    const top = this.heap[0];
    const end = this.heap.pop()!;
    if (this.heap.length > 0) {
      this.heap[0] = end;
      this.bubbleDown();
    }
    return top;
  }

  peek(): RetryItem | undefined {
    return this.heap[0];
  }

  size() {
    return this.heap.length;
  }

  private bubbleUp() {
    let idx = this.heap.length - 1;
    while (idx > 0) {
      const parent = Math.floor((idx - 1) / 2);
      if (this.heap[parent].dueAt <= this.heap[idx].dueAt) break;
      [this.heap[parent], this.heap[idx]] = [this.heap[idx], this.heap[parent]];
      idx = parent;
    }
  }

  private bubbleDown() {
    let idx = 0;
    const length = this.heap.length;

    while (true) {
      let left = 2 * idx + 1;
      let right = 2 * idx + 2;
      let smallest = idx;

      if (left < length && this.heap[left].dueAt < this.heap[smallest].dueAt) {
        smallest = left;
      }
      if (
        right < length &&
        this.heap[right].dueAt < this.heap[smallest].dueAt
      ) {
        smallest = right;
      }

      if (smallest === idx) break;
      [this.heap[idx], this.heap[smallest]] = [
        this.heap[smallest],
        this.heap[idx],
      ];
      idx = smallest;
    }
  }
}

export class Campaign implements ICampaign {
  private config: CampaignConfig;
  private callHandler: CallHandler;
  private clock: IClock;

  private status: CampaignStatus;

  private customers: CustomerItem[] = [];
  private activeCalls = new Set<string>();
  private retryQueue = new MinHeap();

  private processedCount = 0;
  private failedCount = 0;

  private timer: number | null = null;
  private paused = false;

  private lastReset: number | null = null;

  constructor(config: CampaignConfig, callHandler: CallHandler, clock: IClock) {
    this.config = {
      ...config,
      maxRetries: config.maxRetries ?? 2,
      retryDelayMs: config.retryDelayMs ?? 3600000,
      timezone: config.timezone ?? "UTC",
    };

    this.callHandler = callHandler;
    this.clock = clock;

    this.status = {
      state: "idle",
      totalProcessed: 0,
      totalFailed: 0,
      activeCalls: 0,
      pendingRetries: 0,
      dailyMinutesUsed: 0,
    };

    this.customers = config.customerList.map((p) => ({
      phoneNumber: p,
      processed: false,
      failedCount: 0,
    }));
  }

  start(): void {
    if (this.status.state !== "idle") return;
    this.status.state = "running";
    this.tick();
  }

  pause(): void {
    if (this.status.state !== "running") return;
    this.paused = true;
    this.status.state = "paused";
    this.clearTimer();
  }

  resume(): void {
    if (this.status.state !== "paused") return;
    this.paused = false;
    this.status.state = "running";
    this.tick();
  }

  getStatus(): CampaignStatus {
    this.syncStatus();
    return { ...this.status };
  }

  private tick(): void {
    if (this.paused || this.status.state !== "running") return;

    const now = this.clock.now();

    this.resetDailyIfNeeded(now);

    while (this.canStart(now)) {
      const phone = this.nextPhone(now);
      if (!phone) break;
      this.startCall(phone);
    }

    if (this.isDone()) {
      this.status.state = "completed";
      return;
    }

    this.schedule(this.nextWake(now) - now);
  }

  private hasAvailableCustomer(): boolean {
    return this.customers.some(
      (c) => !c.processed && !this.activeCalls.has(c.phoneNumber),
    );
  }

  private canStart(now: number): boolean {
    if (this.activeCalls.size >= this.config.maxConcurrentCalls) return false;
    if (!this.inWorkingHours(now)) return false;
    if (this.status.dailyMinutesUsed >= this.config.maxDailyMinutes)
      return false;

    return this.retryQueue.size() > 0 || this.hasAvailableCustomer();
  }

  private nextPhone(now: number): string | null {
    const retry = this.retryQueue.peek();

    if (retry && retry.dueAt <= now) {
      const item = this.retryQueue.pop()!;
      if (!this.activeCalls.has(item.phoneNumber)) {
        return item.phoneNumber;
      }
    }

    const next = this.customers.find(
      (c) => !c.processed && !this.activeCalls.has(c.phoneNumber),
    );

    return next?.phoneNumber ?? null;
  }

  private startCall(phone: string): void {
    const customer = this.customers.find((c) => c.phoneNumber === phone);
    if (!customer || customer.inProgress) return;

    customer.inProgress = true;

    const startTime = this.clock.now();

    this.activeCalls.add(phone);
    this.syncStatus();

    this.callHandler(phone)
      .then((r) => this.finishCall(phone, r.answered, startTime))
      .catch(() => this.finishCall(phone, false, startTime));
  }

  private finishCall(phone: string, success: boolean, start: number): void {
    this.activeCalls.delete(phone);

    const durationMin = (this.clock.now() - start) / 60000;
    this.status.dailyMinutesUsed += durationMin;

    const c = this.customers.find((x) => x.phoneNumber === phone);
    if (!c) return;
    c.inProgress = false;
    if (success) {
      c.processed = true;
      this.processedCount++;
    } else {
      c.failedCount++;
      if (c.failedCount > this.config.maxRetries) {
        c.processed = true;
        this.failedCount++;
      } else {
        this.retryQueue.push({
          phoneNumber: phone,
          dueAt: this.clock.now() + this.config.retryDelayMs,
          attempt: c.failedCount,
        });
      }
    }

    this.syncStatus();

    // this.schedule(0);
    this.tick();
  }

  private inWorkingHours(now: number): boolean {
    const tz = this.config.timezone!;
    const dt = DateTime.fromMillis(now, { zone: tz });

    const [sh, sm] = this.config.startTime.split(":").map(Number);
    const [eh, em] = this.config.endTime.split(":").map(Number);

    const start = dt.set({ hour: sh, minute: sm, second: 0 });
    const end = dt.set({ hour: eh, minute: em, second: 0 });

    if (end >= start) return dt >= start && dt < end;
    return dt >= start || dt < end;
  }

  private nextWake(now: number): number {
    const retry = this.retryQueue.peek();

    if (retry && retry.dueAt <= now) {
      return now + 1000;
    }

    const retryTime = retry?.dueAt ?? Infinity;

    if (!this.inWorkingHours(now)) {
      return this.nextStart(now);
    }

    return Math.min(retryTime, now + 60000);
  }

  private nextStart(now: number): number {
    const tz = this.config.timezone!;
    const dt = DateTime.fromMillis(now, { zone: tz }).plus({ days: 1 });

    const [h, m] = this.config.startTime.split(":").map(Number);

    return dt.set({ hour: h, minute: m, second: 0 }).toMillis();
  }

  private resetDailyIfNeeded(now: number) {
    const tz = this.config.timezone!;

    const today = DateTime.fromMillis(now, { zone: tz })
      .startOf("day")
      .toMillis();
    const last = this.lastReset ?? today;

    if (today > last) {
      this.status.dailyMinutesUsed = 0;
      this.lastReset = today;
    }
  }

  private isDone(): boolean {
    return (
      this.processedCount + this.failedCount >= this.customers.length &&
      this.retryQueue.size() === 0 &&
      this.activeCalls.size === 0
    );
  }

  private schedule(delay: number) {
    this.clearTimer();
    const safeDelay = Math.max(1, delay);
    this.timer = this.clock.setTimeout(() => this.tick(), safeDelay);
  }

  private clearTimer() {
    if (this.timer !== null) {
      this.clock.clearTimeout(this.timer);
      this.timer = null;
    }
  }

  private syncStatus() {
    this.status.totalProcessed = this.processedCount;
    this.status.totalFailed = this.failedCount;
    this.status.activeCalls = this.activeCalls.size;
    this.status.pendingRetries = this.retryQueue.size();
  }
}
