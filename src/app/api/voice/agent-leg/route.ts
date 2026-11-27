// TwiML de la pierna que el servidor crea hacia el navegador del comercial (no requiere TwiML App):
//  - mode=dequeue → conectarlo con el siguiente cliente de SU cola
//  - mode=call&to=+57... → marcarle al cliente (devolver llamada)
import { readTwilioRequest, twiml, forbidden, VoiceResponse, url, queueName, say } from "@/lib/twilio";
import { env } from "@/lib/env";

export async function POST(req: Request) {
  let query: URLSearchParams;
  try {
    ({ query } = await readTwilioRequest(req));
  } catch {
    return forbidden();
  }
  const vr = new VoiceResponse();
  const agentId = query.get("agentId")!;

  if (query.get("mode") === "dequeue") {
    const dial = vr.dial();
    dial.queue({ url: url("/api/voice/dequeued", { agentId }) }, queueName(agentId));
    return twiml(vr);
  }

  const to = query.get("to");
  if (!to) {
    say(vr, "Número inválido.");
    return twiml(vr);
  }
  vr.dial({ callerId: env.twilioCallerId, answerOnBridge: true }, to);
  return twiml(vr);
}
