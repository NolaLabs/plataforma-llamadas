// Token de Twilio Voice para el softphone del navegador del comercial logueado.
import twilio from "twilio";
import { currentAgent } from "@/lib/supabase";
import { env } from "@/lib/env";
import { agentIdentity } from "@/lib/twilio";
import { isDemo } from "@/lib/demo/mode";

export async function GET() {
  const agent = await currentAgent();
  if (!agent) return Response.json({ error: "no autorizado" }, { status: 401 });
  const me = { id: agent.id, name: agent.name, role: agent.role };
  // En demostración la consola usa un teléfono simulado: no hay token de Twilio.
  if (isDemo()) return Response.json({ demo: true, token: null, identity: agentIdentity(agent.id), agent: me });
  const { AccessToken } = twilio.jwt;
  const token = new AccessToken(env.twilioAccountSid, env.twilioApiKeySid, env.twilioApiKeySecret, {
    identity: agentIdentity(agent.id),
    ttl: 3600,
  });
  token.addGrant(
    new AccessToken.VoiceGrant({
      incomingAllow: true,
      ...(env.twilioTwimlAppSid ? { outgoingApplicationSid: env.twilioTwimlAppSid } : {}),
    }),
  );
  return Response.json({ token: token.toJwt(), identity: agentIdentity(agent.id), agent: me });
}
