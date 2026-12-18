import os from 'node:os';

/**
 * Runtime health metrics for the bot process. All counters reset on restart.
 */
export class HealthMonitor {
  constructor() {
    this.startedAt = Date.now();
    this.counters = {
      messagesScanned: 0,
      violations: 0,
      deleted: 0,
      warns: 0,
      timeouts: 0,
      kicks: 0,
      bans: 0,
      raids: 0,
      errors: 0,
      commands: 0,
      joins: 0,
      leaves: 0,
    };
    this.cpuPercent = 0;
    this.cpuSample = this.#readCpu();
    this.minuteBuckets = new Map();
    this.errorTimes = [];
    this.lastError = null;
    this.timer = null;
  }

  #readCpu() {
    let idle = 0;
    let total = 0;
    for (const cpu of os.cpus()) {
      const times = cpu.times;
      idle += times.idle;
      total += times.idle + times.user + times.nice + times.sys + times.irq;
    }
    return { idle, total };
  }

  sample() {
    const current = this.#readCpu();
    const idleDelta = current.idle - this.cpuSample.idle;
    const totalDelta = current.total - this.cpuSample.total;
    this.cpuSample = current;
    if (totalDelta > 0) this.cpuPercent = Math.round((1 - idleDelta / totalDelta) * 100);
  }

  start(intervalMs = 15_000) {
    this.sample();
    this.timer = setInterval(() => this.sample(), intervalMs);
    this.timer.unref();
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  record(counter, amount = 1) {
    if (Object.hasOwn(this.counters, counter)) this.counters[counter] += amount;
  }

  recordError(message = null) {
    this.counters.errors += 1;
    this.errorTimes.push(Date.now());
    this.#pruneErrors();
    if (message) {
      const text = String(message).replace(/\s+/g, ' ').trim().slice(0, 300);
      if (text) this.lastError = { message: text, at: new Date().toISOString() };
    }
  }

  #pruneErrors() {
    const cutoff = Date.now() - 5 * 60_000;
    while (this.errorTimes.length > 0 && this.errorTimes[0] < cutoff) this.errorTimes.shift();
  }

  recentErrors() {
    this.#pruneErrors();
    return this.errorTimes.length;
  }

  recordMessage() {
    const bucket = Math.floor(Date.now() / 60_000);
    this.minuteBuckets.set(bucket, (this.minuteBuckets.get(bucket) ?? 0) + 1);
    for (const key of this.minuteBuckets.keys()) {
      if (bucket - key > 10) this.minuteBuckets.delete(key);
    }
  }

  messagesPerMinute() {
    const now = Math.floor(Date.now() / 60_000);
    let total = 0;
    for (let i = 0; i < 5; i += 1) total += this.minuteBuckets.get(now - i) ?? 0;
    return Math.round(total / 5);
  }

  uptimeSeconds() {
    return Math.max(0, Math.round((Date.now() - this.startedAt) / 1000));
  }

  score({ ping = 0 } = {}) {
    const issues = [];
    let score = 100;
    const memory = process.memoryUsage();
    const heapRatio = memory.heapTotal > 0 ? memory.heapUsed / memory.heapTotal : 0;

    if (ping >= 600) {
      score -= 30;
      issues.push(`Gateway ping is very high (${ping} ms).`);
    } else if (ping >= 300) {
      score -= 18;
      issues.push(`Gateway ping is high (${ping} ms).`);
    } else if (ping >= 150) {
      score -= 8;
      issues.push(`Gateway ping is elevated (${ping} ms).`);
    }

    if (this.cpuPercent >= 85) {
      score -= 22;
      issues.push(`CPU use is very high (${this.cpuPercent}%).`);
    } else if (this.cpuPercent >= 65) {
      score -= 10;
      issues.push(`CPU use is high (${this.cpuPercent}%).`);
    }

    if (heapRatio >= 0.9) {
      score -= 15;
      issues.push(`Memory use is very high (${Math.round(heapRatio * 100)}% of heap).`);
    } else if (heapRatio >= 0.8) {
      score -= 6;
      issues.push(`Memory use is high (${Math.round(heapRatio * 100)}% of heap).`);
    }

    const errors = this.recentErrors();
    if (errors >= 20) {
      score -= 20;
      issues.push(`${errors} errors in the last 5 minutes.`);
    } else if (errors >= 5) {
      score -= 10;
      issues.push(`${errors} errors in the last 5 minutes.`);
    } else if (errors > 0) {
      score -= 3;
      issues.push(`${errors} error(s) in the last 5 minutes.`);
    }

    if (this.uptimeSeconds() < 60) {
      score -= 10;
      issues.push('The bot restarted less than a minute ago.');
    }

    score = Math.max(0, Math.min(100, Math.round(score)));
    const status = score >= 90 ? 'Healthy' : score >= 70 ? 'Degraded' : score >= 50 ? 'Unstable' : 'Critical';
    return { score, status, issues: issues.slice(0, 5) };
  }

  snapshot() {
    const memory = process.memoryUsage();
    return {
      uptimeSeconds: this.uptimeSeconds(),
      cpuPercent: this.cpuPercent,
      memory: { rss: memory.rss, heapUsed: memory.heapUsed, heapTotal: memory.heapTotal },
      counters: { ...this.counters },
      messagesPerMinute: this.messagesPerMinute(),
      recentErrors: this.recentErrors(),
      lastError: this.lastError ? { ...this.lastError } : null,
      startedAt: new Date(this.startedAt).toISOString(),
      node: process.version,
      platform: `${process.platform}/${process.arch}`,
      loadAverage: os.loadavg().map((n) => Math.round(n * 100) / 100),
    };
  }
}

export const health = new HealthMonitor();
