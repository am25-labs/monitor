# Deploy to Cloudflare

[Español](#español) · [English](#english)

## Español

1. Abre **Deploy to Cloudflare** en el README o crea primero una copia privada como se indica abajo. Conecta GitHub a Cloudflare con acceso al repositorio de la instancia. Selecciona un nombre de Worker exclusivo y anota el nombre que muestra Cloudflare.
2. Activa Zero Trust en la cuenta de destino y elige un hostname exclusivo en una zona activa de esa cuenta. El subdominio queda asociado al Worker al desplegar.
3. En el Worker, abre **Settings → Build**. Usa `pnpm build` como comando de compilación y `pnpm run deploy` como comando de despliegue. Configura `main` como rama de producción y desactiva las compilaciones de vista previa para esta instancia. Si elegiste otra rama, configura también `MONITOR_PRODUCTION_BRANCH`.
4. Agrega los valores de la tabla en **Build variables and secrets** y reintenta la compilación. Cuando se usa el botón, el primer intento puede pedir esta configuración en el registro del despliegue.
5. Abre `https://<hostname>/app/` e inicia sesión con el correo del propietario y el código de un solo uso de Access. Configura las alertas desde el dashboard.

| Variable de compilación | Valor |
| --- | --- |
| `CLOUDFLARE_ACCOUNT_ID` | ID de la cuenta de Cloudflare. |
| `MONITOR_ZONE_ID` | ID de la zona DNS del hostname. |
| `MONITOR_HOSTNAME` | Hostname de Monitor, sin protocolo ni ruta. |
| `MONITOR_WORKER_NAME` | Nombre exacto del Worker en Cloudflare. Puedes omitirlo si Workers Builds ya lo proporciona o coincide con `name` en Wrangler. |
| `MONITOR_OWNER_EMAIL` | Correo del propietario. Márcalo como secreto de compilación. |
| `MONITOR_DEPLOY_TOKEN` | Token de API limitado a la cuenta y zona de la instancia. Márcalo como secreto de compilación. |
| `MONITOR_CONFIG_KEY` | Clave de cifrado para el primer despliegue. Genera 32 bytes en hexadecimal con `openssl rand -hex 32`, guarda una copia segura y marca el valor como secreto de compilación. |

Para el token, habilita edición de Workers Scripts, D1, Queues, Access Apps and Policies y Access Organizations, Identity Providers, and Groups en la cuenta seleccionada. En la zona, habilita edición de Workers Routes y DNS y lectura de Zone. Habilita también lectura de Account Settings. El token se usa durante el despliegue desde Workers Builds.

El despliegue comprueba el dominio, crea o verifica la política del propietario y usa los recursos aprovisionados por Cloudflare. En una copia importada, también puede crear la base D1 y la cola. Aplica las migraciones de D1 y publica el Worker con sus Durable Objects y el cron. El dashboard y la API administrativa usan Access. Las páginas de estado siguen siendo públicas. Puedes retirar `MONITOR_CONFIG_KEY` de las variables de compilación después del primer despliegue exitoso. Conserva la copia de la clave para restaurar datos cifrados.

### Copia privada desde el inicio

Con Git y GitHub CLI autenticado, crea una copia privada con el nombre de tu elección. Sustituye `X.Y.Z` por la etiqueta del Release que quieras instalar y usa una carpeta nueva para la copia local.

```sh
git clone --single-branch --branch X.Y.Z https://github.com/am25-labs/monitor.git monitor-instance
cd monitor-instance
git switch -c main
gh repo create OWNER/REPO --private --source . --remote instance
git push -u instance main
```

En Cloudflare, abre **Workers & Pages → Create application → Import a repository**, selecciona la copia privada y sigue los pasos de configuración anteriores. Cloudflare te pedirá autorización para leer el repositorio. Usa cada repositorio para una instancia.

### Adoptar una instancia existente

1. Exporta D1 y conserva la clave de cifrado original antes de cambiar el método de despliegue.
2. En el **Worker existente**, abre **Settings → Build** y conecta tu copia de GitHub. Configura los comandos y variables de la guía con el nombre, cuenta, zona, hostname y propietario que ya tiene la instancia. Agrega `MONITOR_ADOPT_EXISTING=1` a las variables de compilación.
3. Despliega una versión que incluya este flujo. El despliegue comprueba el dominio, los bindings y la política de Access existentes, y conserva D1, la cola, los Durable Objects y los secretos del Worker. Cuando finalice, abre el dashboard con el propietario, verifica la versión en **Ajustes → Acerca de** y retira `MONITOR_ADOPT_EXISTING`. A partir de ese momento, usa Workers Builds para actualizar la instancia.

### Actualizar

Los [Releases de GitHub](https://github.com/am25-labs/monitor/releases) siguen siendo las versiones oficiales. Revisa las notas y exporta un respaldo de D1 antes de una actualización con migraciones. Desde la copia privada, selecciona la rama de producción y ejecuta estos comandos con la versión elegida.

```sh
pnpm update:upstream X.Y.Z
git push instance main
```

El comando toma la etiqueta directamente del repositorio oficial y avanza la rama solo si puede conservar todo su historial. Si la rama tiene cambios propios o su historial difiere del repositorio oficial, integra la etiqueta y revisa el resultado antes de enviar los cambios. Workers Builds vuelve a desplegar sobre los bindings existentes al recibir el push. Para recuperar una versión, conserva la base, los namespaces y la clave original. Revertir el código no revierte D1.

Si una ejecución se interrumpe después de crear D1 y antes de desplegar, verifica en Cloudflare que la base con ese nombre corresponda a tu instalación y configura su ID en la variable de compilación `MONITOR_D1_DATABASE_ID` antes de reintentar.

## English

1. Open **Deploy to Cloudflare** from the README or create a private copy first as shown below. Authorize Cloudflare to access the instance repository. Choose a dedicated Worker name and note the name displayed in Cloudflare.
2. Activate Zero Trust for the account and choose a dedicated hostname in one of its active zones. The hostname is attached to the Worker during deployment.
3. Open the Worker's **Settings → Build**. Set the build command to `pnpm build` and the deploy command to `pnpm run deploy`. Set the production branch to `main` and turn off preview builds for the instance. If you choose another branch, also set `MONITOR_PRODUCTION_BRANCH`.
4. Add the values below under **Build variables and secrets** and retry the build. When using the button, the initial attempt may prompt for this configuration in the deployment log.
5. Open `https://<hostname>/app/` and sign in with the owner's email and Access one-time PIN. Configure alerts from the dashboard.

| Build variable | Value |
| --- | --- |
| `CLOUDFLARE_ACCOUNT_ID` | Cloudflare account ID. |
| `MONITOR_ZONE_ID` | DNS zone ID for the hostname. |
| `MONITOR_HOSTNAME` | Monitor's hostname without a protocol or path. |
| `MONITOR_WORKER_NAME` | Exact Worker name in Cloudflare. You can omit it when Workers Builds provides it or it matches `name` in Wrangler. |
| `MONITOR_OWNER_EMAIL` | Owner email. Mark it as a build secret. |
| `MONITOR_DEPLOY_TOKEN` | API token scoped to the instance's account and zone. Mark it as a build secret. |
| `MONITOR_CONFIG_KEY` | Encryption key for the first deploy. Generate 32 hexadecimal bytes with `openssl rand -hex 32`, keep a secure copy, and mark the value as a build secret. |

Give the token edit access to Workers Scripts, D1, Queues, Access Apps and Policies, and Access Organizations, Identity Providers, and Groups on the selected account. On the selected zone, grant Workers Routes edit, DNS edit and Zone read. Also grant Account Settings read. Workers Builds uses this token during deployment.

Deployment checks the domain, creates or verifies the owner policy, and uses resources provisioned by Cloudflare. For an imported repository, it can create the D1 database and queue. It applies D1 migrations and publishes the Worker with its Durable Objects and cron trigger. Access protects the dashboard and admin API. Status pages remain public. You can remove `MONITOR_CONFIG_KEY` from the build variables after the first successful deployment. Keep a secure copy to restore encrypted data.

### Private copy from the start

With Git and an authenticated GitHub CLI, create a private copy under a name of your choice. Replace `X.Y.Z` with the release tag you want to install and use a new directory for the local copy.

```sh
git clone --single-branch --branch X.Y.Z https://github.com/am25-labs/monitor.git monitor-instance
cd monitor-instance
git switch -c main
gh repo create OWNER/REPO --private --source . --remote instance
git push -u instance main
```

In Cloudflare, go to **Workers & Pages → Create application → Import a repository**, select the private copy, and follow the setup above. Cloudflare will ask you to authorize access to the repository. Use one repository per instance.

### Adopt an existing instance

1. Export D1 and keep the original encryption key before switching deployment methods.
2. On the **existing Worker**, open **Settings → Build** and connect your GitHub copy. Set the build and deploy commands and enter the instance's current name, account, zone, hostname and owner. Add `MONITOR_ADOPT_EXISTING=1` to the build variables.
3. Deploy a release that includes this workflow. Deployment checks the existing domain, bindings, and Access policy and keeps D1, the queue, Durable Objects, and Worker secrets. When it completes, sign in as the owner, check **Settings → About**, and remove `MONITOR_ADOPT_EXISTING`. Use Workers Builds for subsequent updates to the instance.

### Update

[GitHub Releases](https://github.com/am25-labs/monitor/releases) remain the official versions. Read the release notes and export a D1 backup before an update with migrations. In your private copy, check out the production branch and run these commands with the version you want.

```sh
pnpm update:upstream X.Y.Z
git push instance main
```

The command fetches the tag from the official repository and advances the branch only if it can preserve its entire history. If the branch has local commits or a different history from upstream, integrate the tag and review the result before pushing. The push triggers Workers Builds on the existing bindings. When recovering a release, preserve the database, Durable Object namespaces, and original key. Reverting code does not revert D1.

If a build stops after creating D1 and before deployment, verify in Cloudflare that the database with that name belongs to your installation and set its ID in the `MONITOR_D1_DATABASE_ID` build variable before retrying.
