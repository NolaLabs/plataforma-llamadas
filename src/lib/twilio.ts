import twilio from "twilio";
import { env } from "./env";

export const { VoiceResponse } = twilio.twiml;

let client: ReturnType<typeof twilio> | null = null;
export function twilioClient() {
  if (!client) client = twilio(env.twilioAccountSid, env.twilioAuthToken);
  return client;
}

/** URL absoluta pública para callbacks de Twilio. */
export function url(path: string, params: Record<string, string | undefined> = {}): string {
  const u = new URL(path, env.publicBaseUrl);
  for (const [k, v] of Object.entries(params)) if (v !== undefined) u.searchParams.set(k, v);
  return u.toString();
}

export function agentIdentity(agentId: string) {
  return `agent_${agentId.replace(/-/g, "")}`;
}
export function queueName(agentId: string) {
  return `agent-${agentId}`;
}

/**
 * Lee el webhook de Twilio (form-urlencoded) y valida la firma X-Twilio-Signature.
 * Lanza error si la firma no es válida.
 */
export async function readTwilioRequest(req: Request): Promise<{
  params: Record<string, string>;
  query: URLSearchParams;
}> {
  const form = await req.formData();
  const params: Record<string, string> = {};
  form.forEach((v, k) => (params[k] = String(v)));
  const reqUrl = new URL(req.url);
  // Twilio firma con la URL pública exacta que llamó
  const publicUrl = env.publicBaseUrl + reqUrl.pathname + reqUrl.search;
  if (!env.skipTwilioValidation) {
    const sig = req.headers.get("x-twilio-signature") ?? "";
    if (!twilio.validateRequest(env.twilioAuthToken, sig, publicUrl, params)) {
      throw new Error("Firma de Twilio inválida");
    }
  }
  return { params, query: reqUrl.searchParams };
}

export function twiml(vr: InstanceType<typeof VoiceResponse>): Response {
  return new Response(vr.toString(), { headers: { "Content-Type": "text/xml" } });
}

export function forbidden(): Response {
  return new Response("Forbidden", { status: 403 });
}

export function say(vr: InstanceType<typeof VoiceResponse>, text: string) {
  vr.say({ voice: env.ttsVoice as never, language: env.ttsLanguage as never }, text);
}
