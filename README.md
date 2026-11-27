# Central de llamadas — enrutamiento de llamadas de Google Ads

Plataforma web que recibe las llamadas de la pauta (desviadas desde los celulares 312/313), las reparte entre los comerciales, hace que **un cliente que vuelve a llamar caiga con el mismo comercial**, y registra cada llamada con notas (pieza, vehículo, **precio cotizado**) para tener contexto la próxima vez.

> Contexto del negocio, decisiones y bitácora: proyecto de Claude **"Comunity management"** → carpeta `plataforma-llamadas/`.

## Stack

- **Next.js 15** (App Router, TypeScript, Tailwind) — frontend + webhooks, desplegado en **Vercel**
- **Supabase** — Postgres + login de comerciales
- **Twilio Programmable Voice** — número virtual colombiano, TwiML y **Voice JS SDK** (softphone en el navegador)

## Cómo funciona una llamada

```
Cliente llama al 312 (anuncio) ──desvío del operador──▶ Número virtual Twilio
   └─▶ POST /api/voice/incoming
         ├─ busca/crea el cliente por su número
         └─ decideRouting()  (src/lib/routing.ts — lógica pura con tests)
              ├─ Fuera de horario ............ mensaje + buzón + tarea "devolver" (al comercial asignado)
              ├─ Cliente con comercial asignado
              │    ├─ libre ................... suena SOLO a ese comercial
              │    ├─ ocupado ................. "Hola, soy Laura, estoy en otra llamada…" + cola personal
              │    └─ no contesta/desconectado  settings.sticky_fallback: next_agent | voicemail
              └─ Cliente nuevo ............... settings.distribution_mode:
                                                 round_robin  → al que lleva más tiempo sin recibir
                                                 simultaneous → suena a todos los libres
   El primero que contesta un cliente nuevo queda ASIGNADO a ese cliente (agent-event).
```

| Endpoint | Quién lo llama | Para qué |
|---|---|---|
| `/api/voice/incoming` | Twilio (número: *A call comes in*) | Entrada de toda llamada |
| `/api/voice/call-status` | Twilio (número: *Call status changes*) | Cierre: duración, llamadas perdidas |
| `/api/voice/dial-result` | `<Dial action>` | Nadie contestó → siguiente paso |
| `/api/voice/agent-event` | `<Client statusCallback>` | Quién contestó → asignación, ocupado/libre |
| `/api/voice/wait`, `/queue-result` | `<Enqueue>` | Música/mensaje en espera, salida de la cola |
| `/api/voice/hold` | Botón "Poner en espera" (vía REST) | Mete la llamada a la cola del comercial |
| `/api/voice/voicemail-done` | `<Record action>` | Guarda el mensaje de voz |
| `/api/agent/attend-next`, `/api/agent/call-out` | Consola | El servidor llama al navegador del comercial (se contesta solo) |
| `/api/voice/agent-leg` | Llamada creada por el servidor | Conecta esa pierna con la cola del comercial o con el número del cliente |
| `/api/voice/outgoing` | TwiML App (opcional, no se usa por defecto) | Llamadas iniciadas desde el navegador |
| `/api/voice/dequeued` | `<Queue url>` | Marca como atendida la llamada sacada de la cola |
| `/api/token`, `/api/agent/*`, `/api/customers/lookup`, `/api/calls/*`, `/api/callbacks/*` | Consola | Softphone, estado, ficha, notas |
| `/api/admin/*` | Panel admin | Métricas y reasignación |

Pantallas: `/login`, `/agente` (consola del comercial), `/admin` (solo rol admin).

## Puesta en marcha (paso a paso)

### 1. Supabase
1. Crear proyecto en supabase.com (región São Paulo o us-east).
2. SQL Editor → pegar y ejecutar `supabase/migrations/0001_init.sql`.
3. Authentication → Users → *Add user* por cada comercial (correo + contraseña, *Auto confirm*).
4. Editar y ejecutar `supabase/seed-ejemplo.sql` (enlaza usuarios con comerciales, registra los números).

### 2. Twilio
1. Crear cuenta (idealmente a nombre del cliente). Completar el *Regulatory Bundle* de Colombia y comprar un número colombiano con capacidad de voz.
2. Account → API keys → crear una *Standard API key* (SID `SK…` + secreto).
3. (No hace falta TwiML App: "Atender siguiente" y "Devolver llamada" los inicia el servidor llamando al navegador del comercial.)
4. En el número comprado → Voice configuration:
   - *A call comes in*: Webhook `https://<app>/api/voice/incoming` (POST)
   - *Call status changes*: `https://<app>/api/voice/call-status` (POST)

### 3. Vercel
1. Importar el repo de GitHub `NOLA-LABS/plataforma-llamadas`.
2. Cargar las variables de `.env.example` (Settings → Environment Variables). `PUBLIC_BASE_URL` = la URL final de Vercel.
3. Deploy.

### 4. Desvío de los celulares
En el 312 (y 313), activar **desvío incondicional** al número virtual (en la mayoría de operadores: marcar `**21*<número>#`; verificar con el operador). **Probar primero** que en la plataforma aparezca el número real de quien llama (si aparece el 312, el desvío no pasa el caller ID → hay que poner el número virtual directamente en Google Ads).

### 5. Prueba
1. Dos comerciales entran a `/agente` en Chrome (con diadema) y quedan "Disponible".
2. Llamar al 312 desde un celular → debe sonar a uno → contestar → guardar nota.
3. Volver a llamar desde el mismo celular → debe sonar al mismo comercial.
4. Con ese comercial en otra llamada, volver a llamar → debe escucharse su mensaje de espera.

## Desarrollo local

```bash
npm install
cp .env.example .env.local   # llenar valores
npm run dev                  # http://localhost:3000
npx vitest run               # tests de la lógica de ruteo
```
Para recibir webhooks de Twilio en local, exponer el puerto con un túnel (ngrok / cloudflared) y usar esa URL en `PUBLIC_BASE_URL` y en la configuración del número.

## Notas y pendientes conocidos

- **Estado del comercial**: "Disponible" requiere la consola abierta (heartbeat cada 15 s; se considera desconectado tras 60 s sin señal).
- **Grabación de llamadas**: no está activada. Si se activa, agregar aviso de grabación (Ley 1581 de 2012).
- **Mensajes de buzón**: las URLs de grabación de Twilio son públicas por defecto; si se activa "HTTP Basic Auth para grabaciones" hay que servirlas vía un proxy.
- **Configuración**: por ahora se cambia en la tabla `settings` de Supabase (no hay pantalla aún).
- **Reasignar clientes**: hay endpoint (`PATCH /api/admin/customers/:id`), falta botón en el panel.
- Ver el plan completo por fases en el proyecto de Claude (`02-arquitectura-y-plan.md`).
