export interface RealtimeRoute {
  id: string;
  url: string;
}

export interface RouteCandidateDiagnostics {
  id: string;
  sampleCount: number;
  rttMs: number | null;
  jitterMs: number;
  cooldownUntil: number;
  lastFailure: string | null;
}

interface Candidate {
  route: RealtimeRoute;
  samples: number[];
  healthy: boolean;
  failures: number;
  cooldownUntil: number;
  lastFailure: string | null;
}

const PROBE_DEADLINE_MS = 12000;
// The authoritative server accepts at most one application probe per second.
const PROBE_INTERVAL_MS = 1100;
const REQUIRED_SAMPLES = 3;

/** Measures anonymous application round trips once, then uses healthy spares only on failure. */
export class RouteSelector {
  private readonly candidates: Candidate[];
  private generation = 0;
  private pending = new Set<() => void>();
  private selection: Promise<RealtimeRoute | null> | null = null;
  private measuring = false;

  constructor(routes: readonly RealtimeRoute[]) {
    this.candidates = routes.map(route => ({
      route: { ...route }, samples: [], healthy: false, failures: 0, cooldownUntil: 0, lastFailure: null,
    }));
  }

  get probing(): boolean { return this.measuring; }

  select(): Promise<RealtimeRoute | null> {
    if (this.selection) return this.selection;
    const generation = this.generation;
    const run = async () => {
      const ready = this.best();
      if (ready) return ready.route;
      const available = this.candidates.filter(candidate => candidate.cooldownUntil <= performance.now());
      if (!available.length) return null;
      this.measuring = true;
      await Promise.all(available.map(candidate => this.probe(candidate, generation)));
      if (generation !== this.generation) return null;
      return this.best()?.route ?? null;
    };
    const selection = run().finally(() => {
      if (this.selection !== selection) return;
      this.selection = null;
      this.measuring = false;
    });
    this.selection = selection;
    return selection;
  }

  fail(route: RealtimeRoute, reason: string) {
    const candidate = this.candidates.find(candidate => candidate.route.id === route.id);
    if (!candidate) return;
    candidate.healthy = false;
    candidate.lastFailure = reason;
    candidate.cooldownUntil = performance.now() + Math.min(120000, 30000 * 2 ** Math.min(2, candidate.failures++));
  }

  confirm(route: RealtimeRoute) {
    const candidate = this.candidates.find(candidate => candidate.route.id === route.id);
    if (!candidate) return;
    candidate.healthy = true;
    candidate.failures = 0;
    candidate.cooldownUntil = 0;
    candidate.lastFailure = null;
  }

  /** Delay until an exhausted set may be probed again; a healthy spare is immediately available. */
  retryAfter(): number {
    if (this.best()) return 0;
    return Math.max(0, Math.min(...this.candidates.map(candidate => candidate.cooldownUntil)) - performance.now());
  }

  diagnostics(): RouteCandidateDiagnostics[] {
    return this.candidates.map(candidate => {
      const { rtt, jitter } = this.timing(candidate);
      return {
        id: candidate.route.id, sampleCount: candidate.samples.length,
        rttMs: rtt === null ? null : Math.round(rtt), jitterMs: Math.round(jitter),
        cooldownUntil: candidate.cooldownUntil, lastFailure: candidate.lastFailure,
      };
    });
  }

  cancel() {
    this.generation++;
    for (const cancel of [...this.pending]) cancel();
    this.pending.clear();
    this.selection = null;
    this.measuring = false;
  }

  private timing(candidate: Candidate) {
    const values = [...candidate.samples].sort((a, b) => a - b);
    return {
      rtt: values.length ? values[Math.floor(values.length / 2)] : null,
      jitter: values.length ? values.at(-1)! - values[0] : 0,
    };
  }

  private best(): Candidate | undefined {
    let best: Candidate | undefined, score = Infinity;
    for (const candidate of this.candidates) {
      if (!candidate.healthy || candidate.cooldownUntil > performance.now()) continue;
      const { rtt, jitter } = this.timing(candidate);
      if (rtt === null || candidate.samples.length < REQUIRED_SAMPLES) continue;
      const value = rtt + jitter / 2;
      if (value < score) { best = candidate; score = value; }
    }
    return best;
  }

  private probe(candidate: Candidate, generation: number): Promise<void> {
    return new Promise(resolve => {
      let ws: WebSocket;
      try { ws = new WebSocket(candidate.route.url); }
      catch { this.fail(candidate.route, 'probe-connect'); resolve(); return; }
      ws.binaryType = 'arraybuffer';
      const sent = new Map<number, number>(), samples: number[] = [];
      let welcomed = false, settled = false, seq = 0;
      let measurements: ReturnType<typeof setInterval> | null = null;
      const finish = (reason: string | null, cancelled = false) => {
        if (settled) return;
        settled = true;
        clearTimeout(deadline);
        if (measurements !== null) clearInterval(measurements);
        this.pending.delete(cancel);
        ws.onopen = ws.onmessage = ws.onclose = ws.onerror = null;
        try { if (ws.readyState < WebSocket.CLOSING) ws.close(); } catch { /* already abandoned */ }
        if (!cancelled && generation === this.generation) {
          candidate.samples = samples;
          if (reason) this.fail(candidate.route, reason);
          else this.confirm(candidate.route);
        }
        resolve();
      };
      const cancel = () => finish(null, true);
      const deadline = setTimeout(() => finish('probe-timeout'), PROBE_DEADLINE_MS);
      this.pending.add(cancel);
      const current = () => !settled && generation === this.generation;
      const measure = () => {
        if (!current() || !welcomed || ws.readyState !== WebSocket.OPEN) return;
        const id = ++seq;
        sent.set(id, performance.now());
        try { ws.send(JSON.stringify({ t: 'latency', seq: id })); }
        catch { finish('probe-error'); }
      };
      ws.onopen = () => {
        if (!current() || ws.onopen === null) return;
        ws.onopen = null;
        // Never call the game's hello callback or attach its token to a measurement connection.
        try { ws.send(JSON.stringify({ t: 'hello' })); }
        catch { finish('probe-error'); }
      };
      ws.onmessage = ev => {
        if (!current() || typeof ev.data !== 'string') return;
        let message: { t?: string; ghost?: boolean; seq?: number; loopLagMs?: number; tickMs?: number };
        try { message = JSON.parse(ev.data); } catch { return; }
        if (!message || typeof message !== 'object') return;
        if (message.t === 'welcome' && !welcomed) {
          if (message.ghost !== true) { finish('probe-visible'); return; }
          welcomed = true;
          measurements = setInterval(measure, PROBE_INTERVAL_MS);
          measure();
        } else if (message.t === 'latency' && welcomed && Number.isSafeInteger(message.seq)
          && Number.isFinite(message.loopLagMs) && Number.isFinite(message.tickMs)) {
          const id = message.seq!, started = sent.get(id);
          if (started === undefined) return;
          sent.delete(id);
          samples.push(Math.max(0, performance.now() - started));
          if (samples.length >= REQUIRED_SAMPLES) finish(null);
        }
      };
      ws.onerror = () => { if (current()) finish('probe-error'); };
      ws.onclose = () => { if (current()) finish('probe-close'); };
    });
  }
}
