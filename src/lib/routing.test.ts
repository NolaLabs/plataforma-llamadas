import { describe, expect, it } from "vitest";
import { decideRouting, isOpen, type AgentState, type RoutingSettings } from "./routing";
import { toE164 } from "./phone";

// Miércoles 2026-11-25 10:00 hora Bogotá (15:00 UTC)
const NOW = new Date("2026-11-25T15:00:00Z");
const ago = (s: number) => new Date(NOW.getTime() - s * 1000);

const base: RoutingSettings = {
  distributionMode: "round_robin",
  stickyFallback: "next_agent",
  ringTimeoutS: 20,
  presenceTtlS: 60,
  timezone: "America/Bogota",
  businessHours: { "0": null, "1": ["08:00", "18:00"], "2": ["08:00", "18:00"], "3": ["08:00", "18:00"], "4": ["08:00", "18:00"], "5": ["08:00", "18:00"], "6": ["08:00", "13:00"] },
};

const agent = (id: string, o: Partial<AgentState> = {}): AgentState => ({
  id,
  status: "available",
  inCall: false,
  lastSeenAt: ago(5),
  lastAssignedAt: null,
  ...o,
});

describe("horario", () => {
  it("abierto miércoles 10am", () => expect(isOpen(NOW, base)).toBe(true));
  it("cerrado domingo", () => expect(isOpen(new Date("2026-11-29T15:00:00Z"), base)).toBe(false));
  it("cerrado 7pm", () => expect(isOpen(new Date("2026-11-26T00:00:00Z"), base)).toBe(false));
});

describe("decideRouting", () => {
  it("fuera de horario → buzón con tarea al asignado", () => {
    const d = decideRouting({ assignedAgentId: "laura", agents: [agent("laura")], settings: base, now: new Date("2026-11-29T15:00:00Z"), tried: [] });
    expect(d).toEqual({ kind: "voicemail", reason: "after_hours", callbackAgentId: "laura" });
  });

  it("cliente conocido, comercial libre → suena solo a él", () => {
    const d = decideRouting({ assignedAgentId: "laura", agents: [agent("manuel"), agent("laura")], settings: base, now: NOW, tried: [] });
    expect(d).toMatchObject({ kind: "ring", agentIds: ["laura"], reason: "sticky" });
  });

  it("cliente conocido, comercial ocupado → espera con su mensaje", () => {
    const d = decideRouting({ assignedAgentId: "laura", agents: [agent("manuel"), agent("laura", { inCall: true })], settings: base, now: NOW, tried: [] });
    expect(d).toEqual({ kind: "hold", agentId: "laura", reason: "sticky_busy" });
  });

  it("comercial asignado no contestó → pasa a otro (fallback)", () => {
    const d = decideRouting({ assignedAgentId: "laura", agents: [agent("manuel"), agent("laura")], settings: base, now: NOW, tried: ["laura"] });
    expect(d).toMatchObject({ kind: "ring", agentIds: ["manuel"], reason: "fallback" });
  });

  it("comercial asignado desconectado + fallback=voicemail → buzón para él", () => {
    const d = decideRouting({ assignedAgentId: "laura", agents: [agent("manuel"), agent("laura", { lastSeenAt: ago(600) })], settings: { ...base, stickyFallback: "voicemail" }, now: NOW, tried: [] });
    expect(d).toEqual({ kind: "voicemail", reason: "no_agents", callbackAgentId: "laura" });
  });

  it("cliente nuevo, turnos → al que lleva más tiempo sin recibir", () => {
    const agents = [agent("a", { lastAssignedAt: ago(10) }), agent("b", { lastAssignedAt: ago(300) }), agent("c", { inCall: true })];
    const d = decideRouting({ assignedAgentId: null, agents, settings: base, now: NOW, tried: [] });
    expect(d).toMatchObject({ kind: "ring", agentIds: ["b"], reason: "new" });
  });

  it("turnos: si no contesta pasa al siguiente", () => {
    const agents = [agent("a", { lastAssignedAt: ago(10) }), agent("b", { lastAssignedAt: ago(300) })];
    const d = decideRouting({ assignedAgentId: null, agents, settings: base, now: NOW, tried: ["b"] });
    expect(d).toMatchObject({ kind: "ring", agentIds: ["a"] });
  });

  it("simultáneo → suena a todos los libres; si nadie contesta → buzón", () => {
    const s = { ...base, distributionMode: "simultaneous" as const };
    const agents = [agent("a"), agent("b"), agent("c", { status: "paused" })];
    const d1 = decideRouting({ assignedAgentId: null, agents, settings: s, now: NOW, tried: [] });
    expect(d1).toMatchObject({ kind: "ring", agentIds: ["a", "b"] });
    const d2 = decideRouting({ assignedAgentId: null, agents, settings: s, now: NOW, tried: ["a", "b"] });
    expect(d2).toMatchObject({ kind: "voicemail", reason: "exhausted" });
  });

  it("nadie conectado → buzón sin asignar", () => {
    const d = decideRouting({ assignedAgentId: null, agents: [agent("a", { status: "offline" })], settings: base, now: NOW, tried: [] });
    expect(d).toEqual({ kind: "voicemail", reason: "no_agents", callbackAgentId: null });
  });
});

describe("toE164", () => {
  it.each([
    ["3121234567", "+573121234567"],
    ["+57 312 123 4567", "+573121234567"],
    ["573121234567", "+573121234567"],
    ["6015551234", "+576015551234"],
    ["client:agent_x", null],
  ])("%s → %s", (i, o) => expect(toE164(i)).toBe(o));
});
