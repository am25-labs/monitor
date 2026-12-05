# Monitor by AM25

[Español](#español) · [English](#english)

## Español

Monitor by AM25 te permite supervisar tus sitios, APIs y procesos en segundo plano desde Cloudflare, independientemente del servidor que estás vigilando. Incluye un dashboard privado y páginas públicas para comunicar el estado de tus servicios.

### Qué incluye

- Monitores HTTP/HTTPS, conexiones TCP y heartbeats para procesos sin dominio.
- Proyectos y grupos, incidentes, pausas y ventanas de mantenimiento.
- Hasta 100 monitores, con intervalos desde un minuto.
- Comprobaciones individuales durante seis meses calendario; agregados horarios durante 90 días; agregados diarios e incidentes sin vencimiento automático.
- Hub multicanal de alertas personales con Postmark, Telegram, Pushover y ntfy.
- Páginas públicas con selección de servicios e historial de 24 horas, 7 días o 90 días.
- Dashboard y páginas públicas en español o inglés, con tema claro y oscuro.

React, Vite, TypeScript y shadcn/ui forman la interfaz. Cloudflare Workers ejecuta la aplicación; D1 almacena los datos; Durable Objects programan los ciclos y ejecutan las comprobaciones por monitor; Queues permite procesar mensajes pendientes de versiones anteriores; Access protege el dashboard. No necesitas alojarlo en tu VPS ni configurar R2. El despliegue configura los Durable Objects automáticamente.

### Desplegar

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https%3A%2F%2Fgithub.com%2Fam25-labs%2Fmonitor)

Abre el botón para crear la copia en tu cuenta y conectarla a Workers Builds. Completa la configuración del propietario y del dominio siguiendo la [guía de despliegue](docs/deploy.md#español). La guía incluye un flujo para crear la copia privada desde el inicio y conectarla a Cloudflare.

### Versiones y actualizaciones

Consulta los [Releases](https://github.com/am25-labs/monitor/releases) y sincroniza tu copia con la versión que quieras desplegar. Workers Builds despliega los cambios de la rama de producción. En Ajustes → Acerca de puedes ver la versión y el SHA corto del código desplegado.

Consulta la [validación en Cloudflare Free](docs/free-plan.md) y la [guía de fiabilidad](docs/reliability/es.md) para revisar la capacidad y medir la frecuencia de las comprobaciones. Cada Release estable usa una etiqueta `X.Y.Z` que coincide con la versión de `package.json` e incluye las notas y migraciones. Las verificaciones del repositorio se ejecutan manualmente y al publicar un Release.

### Autoría y licencia

Creado por Alejandro Mártir. Copyright 2026 AM25

Disponible bajo [Apache License 2.0](LICENSE). Consulta [NOTICE](NOTICE) para la atribución del proyecto. Las dependencias conservan sus propias licencias.

Consulta la [documentación de API y MCP de análisis](docs/analytics.md) para retención, credenciales, filtros y conexión de agentes.

## English

Monitor by AM25 lets you monitor websites, APIs, and background processes from Cloudflare, independently of the server you are watching. It includes a private dashboard and public pages to communicate the status of your services.

### Features

- HTTP/HTTPS monitors, TCP connections, and heartbeats for processes without a domain.
- Projects and groups, incidents, pauses, and maintenance windows.
- Up to 100 monitors, with intervals starting at one minute.
- Individual checks retained for six calendar months; hourly aggregates retained for 90 days; daily aggregates and incidents without automatic expiry.
- Multichannel personal alert hub with Postmark, Telegram, Pushover, and ntfy.
- Public pages with selected services and 24-hour, 7-day, or 90-day history.
- Dashboard and public pages in Spanish or English, with light and dark themes.

React, Vite, TypeScript, and shadcn/ui power the interface. Cloudflare Workers runs the application; D1 stores data; Durable Objects schedule cycles and run checks per monitor; Queues can process pending messages from earlier versions; Access protects the dashboard. You do not need to host it on your VPS or configure R2. Deployment configures the Durable Objects automatically.

### Deploy

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https%3A%2F%2Fgithub.com%2Fam25-labs%2Fmonitor)

Open the button to create a copy in your account and connect it to Workers Builds. Follow the [deployment guide](docs/deploy.md#english) to configure the owner and domain. It also covers creating a private copy before connecting it to Cloudflare.

### Releases and updates

Review the [Releases](https://github.com/am25-labs/monitor/releases) and sync your copy with the version you want to deploy. Workers Builds deploys changes to the production branch. Settings → About shows the deployed version and short commit SHA.

See the [Cloudflare Free validation](docs/free-plan.md#english) and [reliability guide](docs/reliability/en.md) for capacity and measuring check frequency. Each stable Release is tagged `X.Y.Z` to match `package.json` and includes release notes and migration details. Source checks run manually and when a Release is published.

### Author and license

Created by Alejandro Mártir. Copyright 2026 AM25

Available under the [Apache License 2.0](LICENSE). See [NOTICE](NOTICE) for project attribution. Dependencies retain their own licenses.

See the [analytics API and MCP documentation](docs/analytics.md) for retention, credentials, filters and agent connections.
