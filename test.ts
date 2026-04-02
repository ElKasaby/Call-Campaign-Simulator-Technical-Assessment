import { Campaign } from "./solution";
import { IClock, CallHandler, CallResult, CampaignConfig } from "./interfaces";

// =======================
// Fake Clock
// =======================
class FakeClock implements IClock {
  private currentTime = 0;
  private timers: { id: number; time: number; cb: () => void }[] = [];
  private idCounter = 1;

  now(): number {
    return this.currentTime;
  }

  setTimeout(callback: () => void, delayMs: number): number {
    const id = this.idCounter++;
    this.timers.push({
      id,
      time: this.currentTime + delayMs,
      cb: callback,
    });
    return id;
  }

  clearTimeout(id: number): void {
    this.timers = this.timers.filter((t) => t.id !== id);
  }

  // simulate time passing
  advance(ms: number) {
    const target = this.currentTime + ms;

    while (true) {
      let nextIndex = -1;
      let nextTime = Infinity;

      for (let i = 0; i < this.timers.length; i++) {
        if (this.timers[i].time < nextTime) {
          nextTime = this.timers[i].time;
          nextIndex = i;
        }
      }

      if (nextIndex === -1 || nextTime > target) break;

      const nextTimer = this.timers[nextIndex];

      this.currentTime = nextTimer.time;
      this.timers.splice(nextIndex, 1);

      nextTimer.cb();
    }

    this.currentTime = target;
  }
}

// =======================
// Fake Call Handler
// =======================
const clock = new FakeClock();

const callHandler: CallHandler = (phone: string) => {
  return new Promise<CallResult>((resolve) => {
    const duration = phone === "111" ? 60000 : phone === "222" ? 30000 : 120000;

    clock.setTimeout(() => {
      resolve({
        answered: phone !== "222",
        durationMs: duration,
      });
    }, duration);
  });
};

// =======================
// Test Config
// =======================
const config: CampaignConfig = {
  customerList: ["111", "222", "333"],
  startTime: "00:00",
  endTime: "23:59",
  maxConcurrentCalls: 2,
  maxDailyMinutes: 10,
  maxRetries: 1,
  retryDelayMs: 60000,
};

// =======================
// Run Test
// =======================
// const clock = new FakeClock();
const campaign = new Campaign(config, callHandler, clock);

console.log("Campaign Started");
campaign.start();

// simulate time loop
async function run() {
  console.log("Campaign Started");
  campaign.start();

  while (campaign.getStatus().state !== "completed") {
    clock.advance(60000);

    await Promise.resolve();

    console.log("Status:", campaign.getStatus());
  }
}

run();
