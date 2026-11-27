// Solo en modo demostración: un "mensaje de voz" sintético (tonos suaves) para probar el reproductor.
import { isDemo } from "@/lib/demo/mode";

export async function GET() {
  if (!isDemo()) return new Response("Not found", { status: 404 });
  const rate = 8000;
  const seconds = 7;
  const n = rate * seconds;
  const buf = Buffer.alloc(44 + n * 2);
  buf.write("RIFF", 0);
  buf.writeUInt32LE(36 + n * 2, 4);
  buf.write("WAVEfmt ", 8);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(rate, 24);
  buf.writeUInt32LE(rate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write("data", 36);
  buf.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) {
    const t = i / rate;
    // Sílabas de 180 ms con tono que sube y baja, como una voz lejana.
    const syll = Math.max(0, Math.sin((t * Math.PI) / 0.18));
    const env = t < 0.4 ? 0 : syll * Math.min(1, (seconds - t) * 2);
    const f = 170 + 40 * Math.sin(t * 2.1) + 25 * Math.sin(t * 7.3);
    const v = env * 0.22 * (Math.sin(2 * Math.PI * f * t) + 0.4 * Math.sin(4 * Math.PI * f * t));
    buf.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v)) * 32767), 44 + i * 2);
  }
  return new Response(buf, { headers: { "Content-Type": "audio/wav", "Cache-Control": "public, max-age=3600" } });
}
