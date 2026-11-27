function req(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Falta la variable de entorno ${name} (ver .env.example)`);
  return v;
}

export const env = {
  get publicBaseUrl() {
    return req("PUBLIC_BASE_URL").replace(/\/$/, "");
  },
  get supabaseUrl() {
    return req("NEXT_PUBLIC_SUPABASE_URL");
  },
  get supabaseAnonKey() {
    return req("NEXT_PUBLIC_SUPABASE_ANON_KEY");
  },
  get supabaseServiceKey() {
    return req("SUPABASE_SERVICE_ROLE_KEY");
  },
  get twilioAccountSid() {
    return req("TWILIO_ACCOUNT_SID");
  },
  get twilioAuthToken() {
    return req("TWILIO_AUTH_TOKEN");
  },
  get twilioApiKeySid() {
    return req("TWILIO_API_KEY_SID");
  },
  get twilioApiKeySecret() {
    return req("TWILIO_API_KEY_SECRET");
  },
  /** Opcional: solo si se quiere llamar directamente desde el navegador (requiere cuenta paga). */
  get twilioTwimlAppSid(): string | undefined {
    return process.env.TWILIO_TWIML_APP_SID || undefined;
  },
  /** Número que se muestra al devolver llamadas (E.164) */
  get twilioCallerId() {
    return req("TWILIO_CALLER_ID");
  },
  get ttsVoice() {
    return process.env.TTS_VOICE || "Polly.Mia-Neural";
  },
  get ttsLanguage() {
    return process.env.TTS_LANGUAGE || "es-MX";
  },
  get holdMusicUrl() {
    return process.env.HOLD_MUSIC_URL || "http://com.twilio.sounds.music.s3.amazonaws.com/MARKOVICHAMP-Borghestral.mp3";
  },
  get skipTwilioValidation() {
    return process.env.TWILIO_SKIP_VALIDATION === "true";
  },
};
