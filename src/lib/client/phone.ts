"use client";
/**
 * Teléfono de la consola. En producción es el Device del Voice SDK de Twilio; en modo demostración,
 * un teléfono simulado con la misma interfaz (los mismos eventos y métodos que usa la consola), que
 * avanza llamadas de mentira por /api/demo/simulate.
 */

type Listener = (...args: unknown[]) => void;

export interface PhoneCall {
  customParameters: Map<string, string>;
  parameters: Record<string, string>;
  accept(): void;
  reject(): void;
  disconnect(): void;
  mute(shouldMute?: boolean): void;
  on(event: string, listener: Listener): unknown;
}

export interface PhoneDevice {
  on(event: string, listener: Listener): unknown;
  register(): Promise<void>;
  destroy(): void;
  connect(options: { params: Record<string, string> }): Promise<PhoneCall>;
  updateToken(token: string): void;
}

class Emitter {
  private listeners = new Map<string, Listener[]>();
  on(event: string, listener: Listener) {
    this.listeners.set(event, [...(this.listeners.get(event) ?? []), listener]);
    return this;
  }
  protected emit(event: string, ...args: unknown[]) {
    for (const l of this.listeners.get(event) ?? []) l(...args);
  }
}

async function simulate<T = Record<string, unknown>>(body: Record<string, unknown>): Promise<T> {
  const res = await fetch("/api/demo/simulate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  return (await res.json()) as T;
}

class DemoCall extends Emitter implements PhoneCall {
  customParameters = new Map<string, string>();
  parameters: Record<string, string> = {};
  private answeredAt = 0;
  private done = false;
  private ringTimer: ReturnType<typeof setTimeout> | null = null;
  private ringer: (() => void) | null = null;

  constructor(
    private readonly callId: string,
    params: Record<string, string>,
    opts: { incoming: boolean; ringTimeoutS?: number },
  ) {
    super();
    for (const [k, v] of Object.entries(params)) this.customParameters.set(k, v);
    if (opts.incoming) {
      this.ringer = startRinger();
      this.ringTimer = setTimeout(() => {
        // Nadie contestó a tiempo: igual que Twilio, la llamada deja de sonar aquí.
        this.stopRinging();
        void simulate({ action: "missed", callId: this.callId });
        this.finish("cancel");
      }, (opts.ringTimeoutS ?? 20) * 1000);
    }
  }

  private stopRinging() {
    if (this.ringTimer) clearTimeout(this.ringTimer);
    this.ringTimer = null;
    this.ringer?.();
    this.ringer = null;
  }

  private finish(event: string) {
    if (this.done) return;
    this.done = true;
    this.stopRinging();
    this.emit(event);
  }

  markConnected(callSid?: string) {
    if (callSid) this.parameters.CallSid = callSid;
    this.answeredAt = Date.now();
    this.emit("accept", this);
  }

  accept() {
    this.stopRinging();
    void simulate({ action: "answer", callId: this.callId }).then(() => this.markConnected());
  }

  reject() {
    void simulate({ action: "missed", callId: this.callId });
    this.finish("reject");
  }

  /** El comercial pulsó "Poner en espera": la llamada deja de sonar en su consola. */
  cancelSilently() {
    this.finish("cancel");
  }

  disconnect() {
    if (this.answeredAt) void simulate({ action: "end", callId: this.parameters.CallSid || this.callId, seconds: (Date.now() - this.answeredAt) / 1000 });
    this.finish("disconnect");
  }

  mute() {
    /* sin audio real en la demo */
  }
}

export class DemoDevice extends Emitter implements PhoneDevice {
  private calls = new Set<DemoCall>();
  ringTimeoutS = 20;

  async register() {
    setTimeout(() => this.emit("registered"), 450);
  }

  destroy() {
    for (const c of this.calls) c.cancelSilently();
    this.calls.clear();
  }

  updateToken() {
    /* la demo no usa token */
  }

  /** Simula una llamada entrante del tipo pedido (cliente tuyo, nuevo o de otro comercial). */
  async simulateIncoming(kind: "sticky" | "new" | "fallback") {
    const r = await simulate<{ callId: string; customerPhone: string; reason: string }>({ action: "incoming", kind });
    const call = new DemoCall(r.callId, { callId: r.callId, customerPhone: r.customerPhone, reason: r.reason }, { incoming: true, ringTimeoutS: this.ringTimeoutS });
    this.calls.add(call);
    this.emit("incoming", call);
    return call;
  }

  cancelAll() {
    for (const c of this.calls) c.cancelSilently();
  }

  async connect({ params }: { params: Record<string, string> }) {
    const r =
      params.action === "dequeue"
        ? await simulate<{ ok: boolean; callId?: string; callSid?: string }>({ action: "dequeue" })
        : await simulate<{ ok: boolean; callId?: string; callSid?: string }>({ action: "outbound", to: params.To, callbackId: params.callbackId });
    const call = new DemoCall(r.callId ?? "", {}, { incoming: false });
    this.calls.add(call);
    // Saliente: unos segundos timbrando y contesta; cola: conecta de inmediato.
    setTimeout(() => call.markConnected(r.callSid), params.action === "dequeue" ? 300 : 2200);
    return call;
  }
}

/** Timbre suave hecho con Web Audio (solo en la demo; Twilio trae su propio sonido). */
export function startRinger(): () => void {
  if (typeof window === "undefined") return () => {};
  const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return () => {};
  let ctx: AudioContext;
  try {
    ctx = new Ctx();
  } catch {
    return () => {};
  }
  const chime = (at: number, freq: number) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(0.12, at + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.5);
    osc.connect(gain).connect(ctx.destination);
    osc.start(at);
    osc.stop(at + 0.55);
  };
  const ring = () => {
    const t = ctx.currentTime + 0.05;
    chime(t, 880);
    chime(t + 0.18, 1175);
    chime(t + 0.6, 880);
    chime(t + 0.78, 1175);
  };
  ring();
  const interval = setInterval(ring, 2600);
  return () => {
    clearInterval(interval);
    void ctx.close();
  };
}
