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
| `/api/customers` | Clientes | Directorio (admin: todos o sin comercial; comercial: los suyos) |
| `/api/admin/*` | Panel admin | Resumen (`overview`), historial con filtros (`calls`), ajustes (`settings`), mensaje de espera (`agents/:id`) y reasignación (`customers/:id`) |
| `/api/demo/*` | Solo modo demostración | Teléfono simulado, "ver como" y mensaje de voz de ejemplo. Responden 404 fuera de la demo |

Pantallas:

| Ruta | Quién | Qué hace |
|---|---|---|
| `/login` | Todos | Entrar con correo y contraseña (Supabase Auth) |
| `/agente` | Todos | Consola: estado (disponible / en pausa), llamada entrante con historial y **último precio cotizado**, llamada en curso, nota (se puede llenar mientras se habla), cola personal, llamadas por devolver con mensaje de voz |
| `/clientes` | Todos | Directorio de clientes con su historial. El admin ve todos y **reasigna el comercial**; cada comercial ve los suyos |
| `/admin` | Admin | Resumen del día: **reparto por comercial** contra la línea de reparto parejo, % de clientes que volvieron y los atendió su mismo comercial, equipo en vivo, llamadas por hora, pendientes |
| `/admin/llamadas` | Admin | Historial con filtros (período, comercial, estado, línea, búsqueda), detalle de cada cliente y descarga en CSV |
| `/admin/ajustes` | Admin | Reparto de clientes nuevos, qué pasa si el comercial de un cliente no contesta, horario, tiempos, mensajes que escucha el cliente, mensaje de espera de cada comercial y líneas |

## Modo demostración (desarrollo local sin Supabase ni Twilio)

```bash
echo "DEMO_MODE=true" > .env.local
npm run dev                  # http://localhost:3000
```

- Sin login. Se entra como el admin; en la barra lateral, **Ver la plataforma como** cambia a cualquier comercial.
- Datos de ejemplo de una tienda de autopartes: 5 comerciales y tres semanas de llamadas, generados con semilla fija y relativos a la hora actual (`src/lib/demo/store.ts`). Viven en memoria: lo que se cambie dura hasta reiniciar `npm run dev`.
- La consola usa un **teléfono simulado** (`src/lib/client/phone.ts`) con un panel **Simular una llamada**: cliente tuyo que vuelve, cliente nuevo, cliente de otro comercial y cliente esperándote en cola. El resto del flujo es el mismo de producción.
- Las rutas de la API responden con los datos de ejemplo con la misma forma que las reales, así que las pantallas no saben si hablan con Supabase o con la demo.
- **Nunca se enciende en producción de Vercel** aunque alguien deje `DEMO_MODE=true` (`src/lib/demo/mode.ts`, con test). No poner esa variable en Vercel.

## Diseño

- Fuente: Archivo (variable, con eje de ancho). Expandida para números de teléfono, precios y cifras.
- El color dice el estado, no decora: verde = contestar / disponible, azul = en llamada / cliente tuyo, ámbar = en pausa / en espera, rojo = colgar / perdida. Los botones principales van en grafito.
- **Amarillo solo para el precio cotizado** (la etiqueta de mostrador): es lo que evita darle precios distintos al mismo cliente, así que es lo único que salta en la pantalla.
- Tokens en `src/app/globals.css`; piezas básicas en `src/components/ui.tsx`; gráficos hechos a mano en `src/components/charts.tsx` (colores validados para daltonismo).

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
- **Configuración**: pantalla en `/admin/ajustes` (`GET/PATCH /api/admin/settings`). Las líneas (`business_lines`) y los comerciales (`agents`) todavía se crean en Supabase.
- **Reasignar clientes**: desde la ficha del cliente en `/clientes` (solo admin).
- Ver el plan completo por fases en el proyecto de Claude (`02-arquitectura-y-plan.md`).
