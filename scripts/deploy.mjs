import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import ts from "typescript";
import { Cloudflare } from "../packages/cli/src/cloudflare.mjs";
import { appOverlaps, provision, validateAccess } from "../packages/cli/src/infrastructure.mjs";

const emptyDatabaseId = "00000000-0000-0000-0000-000000000000";
const setupGuide = "https://github.com/am25-labs/monitor#deploy";
const idPattern = /^[a-f\d]{32}$/i;
const shaPattern = /^[a-f\d]{40}$/i;
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const hostnamePattern = /^(?:[a-z\d](?:[a-z\d-]{0,61}[a-z\d])?\.)+[a-z]{2,63}$/;

function required(value, pattern, name) {
  if (!pattern.test(value ?? "")) throw new Error(`Missing or invalid ${name}. See ${setupGuide}`);
  return value;
}

export function deploymentSettings(env, config) {
  if (env.WORKERS_CI !== "1" || env.WORKERS_CI_BRANCH !== (env.MONITOR_PRODUCTION_BRANCH || "main")) {
    throw new Error("Deploy Monitor through Workers Builds on the configured production branch.");
  }
  if (!env.MONITOR_DEPLOY_TOKEN && !env.CLOUDFLARE_API_TOKEN) {
    throw new Error(`Set the MONITOR_DEPLOY_TOKEN build secret. See ${setupGuide}`);
  }
  const hostname = required(env.MONITOR_HOSTNAME?.trim().toLowerCase(), hostnamePattern, "MONITOR_HOSTNAME");
  const buildWorker = env.WRANGLER_CI_OVERRIDE_NAME;
  if (buildWorker && env.MONITOR_WORKER_NAME && buildWorker !== env.MONITOR_WORKER_NAME) {
    throw new Error("MONITOR_WORKER_NAME does not match the Worker connected to this build.");
  }
  const name = required(env.MONITOR_WORKER_NAME || buildWorker || config.name, /^[a-z\d][a-z\d-]{0,62}$/, "Worker name");
  const accountId = required(env.CLOUDFLARE_ACCOUNT_ID || config.account_id, idPattern, "CLOUDFLARE_ACCOUNT_ID");
  const zoneId = required(env.MONITOR_ZONE_ID, idPattern, "MONITOR_ZONE_ID");
  const sourceSha = required(env.WORKERS_CI_COMMIT_SHA, shaPattern, "WORKERS_CI_COMMIT_SHA");
  const email = required(env.MONITOR_OWNER_EMAIL?.trim(), emailPattern, "MONITOR_OWNER_EMAIL");
  const databaseId = env.MONITOR_D1_DATABASE_ID || undefined;
  if (databaseId) required(databaseId, /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i, "MONITOR_D1_DATABASE_ID");
  return { accountId, zoneId, hostname, name, sourceSha, email, databaseId, adopt: env.MONITOR_ADOPT_EXISTING === "1" };
}

export async function configureDeployment(cf, config, state, key) {
  const account = (path) => cf.account(state, path);
  const zonePath = `/zones/${state.zoneId}`;
  const settingsPath = account(`/workers/scripts/${state.name}/settings`);
  const [zone, org, settings, domains, records, apps, providers, databases, queues] = await Promise.all([
    cf.get(zonePath),
    cf.get(account("/access/organizations"), { allowMissing: true }),
    cf.get(settingsPath, { allowMissing: true }),
    cf.list(account("/workers/domains")),
    cf.list(`${zonePath}/dns_records?name=${encodeURIComponent(state.hostname)}`),
    cf.list(account("/access/apps")),
    cf.list(account("/access/identity_providers")),
    cf.list(account("/d1/database")),
    cf.list(account("/queues"))
  ]);
  if (zone?.status !== "active" || zone.account?.id !== state.accountId ||
      !(state.hostname === zone.name || state.hostname.endsWith(`.${zone.name}`))) {
    throw new Error("Select an active Cloudflare zone that contains MONITOR_HOSTNAME.");
  }
  if (!/^[a-z\d-]+\.cloudflareaccess\.com$/i.test(org?.auth_domain ?? "")) {
    throw new Error("Complete Zero Trust setup in the Cloudflare dashboard and retry deployment.");
  }
  const domain = domains.find((item) => item.hostname === state.hostname);
  if ((domain && domain.service !== state.name) || (!domain && records.length)) {
    throw new Error("MONITOR_HOSTNAME is already in use.");
  }

  const bindings = settings?.bindings ?? [];
  const binding = (name, type) => bindings.find((item) => item.name === name && item.type === type);
  const deployedOrigin = binding("APP_ORIGIN", "plain_text")?.text;
  const origin = `https://${state.hostname}`;
  if (deployedOrigin && deployedOrigin !== origin) {
    throw new Error("The target Worker is configured for a different origin.");
  }
  const managed = binding("MONITOR_DEPLOYMENT_SOURCE", "plain_text")?.text === "workers-builds";
  if (deployedOrigin && !managed && !state.adopt) {
    throw new Error("Set MONITOR_ADOPT_EXISTING=1 to adopt the existing Monitor deployment.");
  }
  const liveDatabase = binding("DB", "d1");
  const liveQueue = binding("CHECKS", "queue")?.queue_name;
  if (bindings.length && (!liveDatabase || !liveQueue || !deployedOrigin)) {
    throw new Error("The target Worker already has bindings that do not belong to this Monitor installation.");
  }
  if (deployedOrigin && config.durable_objects.bindings.some((expected) => {
    const actual = binding(expected.name, "durable_object_namespace");
    return actual?.class_name !== expected.class_name || (actual.script_name && actual.script_name !== state.name);
  })) {
    throw new Error("The target Worker's Durable Object bindings differ from Monitor's configuration.");
  }
  const [d1] = config.d1_databases;
  const templateId = d1.database_id === emptyDatabaseId ? undefined : d1.database_id;
  if (templateId && state.databaseId && templateId !== state.databaseId) {
    throw new Error("MONITOR_D1_DATABASE_ID does not match wrangler.jsonc.");
  }
  const configuredId = state.databaseId ?? templateId;
  const liveDatabaseId = liveDatabase?.database_id ?? liveDatabase?.id;
  const databaseId = liveDatabaseId ?? configuredId;
  if (liveDatabase && (!liveDatabaseId || (configuredId && configuredId !== liveDatabaseId))) {
    throw new Error("The configured D1 database differs from the deployed binding.");
  }
  const databaseName = d1.database_name === "my-monitor-db" ? `${state.name}-db` : d1.database_name;
  const configuredQueue = config.queues.producers[0].queue;
  const queueName = liveQueue ?? (configuredQueue === "my-monitor-checks" && !templateId ? `${state.name}-checks` : configuredQueue);
  if (liveQueue && configuredQueue !== "my-monitor-checks" && configuredQueue !== liveQueue) {
    throw new Error("The configured queue differs from the deployed binding.");
  }
  const database = databaseId ? databases.find((item) => item.uuid === databaseId) : undefined;
  const queue = queues.find((item) => item.queue_name === queueName);
  if ((databaseId && !database) || (liveQueue && !queue)) {
    throw new Error("A configured Monitor resource is missing from the selected account.");
  }
  if (!databaseId && databases.some((item) => item.name === databaseName)) {
    throw new Error("A D1 database with that name already exists. Confirm its ownership and set MONITOR_D1_DATABASE_ID, or select a new database name.");
  }
  if (queue && !liveQueue && (queue.producers?.length || queue.consumers?.length ||
      queue.producers_total_count || queue.consumers_total_count)) {
    throw new Error("The selected queue is already in use.");
  }

  const overlaps = apps.filter((app) => appOverlaps(app, state));
  const app = overlaps.find((item) => item.name === `${state.name} dashboard` ||
    item.aud === binding("ACCESS_AUDIENCES", "plain_text")?.text);
  if (overlaps.some((item) => item !== app)) {
    throw new Error("Another Cloudflare Access application overlaps the Monitor hostname.");
  }
  state.databaseName = databaseName;
  state.queueName = queueName;
  state.resources = {
    database: database && { id: database.uuid, name: database.name },
    queue: queue && { id: queue.queue_id, name: queue.queue_name },
    access: app && { id: app.id, aud: app.aud },
    identityProvider: app?.allowed_idps?.[0]
  };
  async function verifyAccess(application) {
    const policies = await cf.list(account(`/access/apps/${application.id}/policies`));
    if (!providers.some((provider) => provider.id === state.resources.identityProvider && provider.type === "onetimepin") && app) {
      throw new Error("The existing Monitor Access application must use One-time PIN.");
    }
    validateAccess(application, policies, state, state.email);
  }
  if (app) await verifyAccess(app);

  const configKeyExists = Boolean(binding("CONFIG_KEY", "secret_text"));
  const ownerExists = Boolean(binding("ACCESS_EMAIL", "secret_text"));
  if (deployedOrigin && (!configKeyExists || !ownerExists || !domain || !app)) {
    throw new Error("The existing deployment is missing its original secrets, custom domain or Access application.");
  }
  const secrets = {
    ...(!configKeyExists && { CONFIG_KEY: required(key, /^[a-f\d]{64}$/i, "MONITOR_CONFIG_KEY") }),
    ...(!ownerExists && { ACCESS_EMAIL: state.email })
  };
  await provision(cf, { save: async () => {} }, state, providers, { ACCESS_EMAIL: state.email });
  if (!app) await verifyAccess(await cf.get(account(`/access/apps/${state.resources.access.id}`)));

  config.account_id = state.accountId;
  config.name = state.name;
  config.routes = [{ pattern: state.hostname, custom_domain: true, zone_id: state.zoneId }];
  config.vars = {
    ...config.vars, ENVIRONMENT: "production", APP_ORIGIN: origin,
    ACCESS_TEAM_DOMAIN: `https://${org.auth_domain}`,
    ACCESS_AUDIENCES: state.resources.access.aud,
    MONITOR_SOURCE_SHA: state.sourceSha,
    MONITOR_DEPLOYMENT_SOURCE: "workers-builds"
  };
  config.secrets = { required: ["CONFIG_KEY", "ACCESS_EMAIL"] };
  d1.database_name = state.resources.database.name;
  d1.database_id = state.resources.database.id;
  config.queues.producers[0].queue = state.resources.queue.name;
  config.queues.consumers[0].queue = state.resources.queue.name;
  return secrets;
}

export function deployCommands(run, configPath, secretPath) {
  run(["d1", "migrations", "apply", "DB", "--remote", "--config", configPath]);
  run(["deploy", "--config", configPath, ...(secretPath ? ["--secrets-file", secretPath] : [])]);
}

async function main(env) {
  const { config, error } = ts.parseConfigFileTextToJson("wrangler.jsonc", readFileSync("wrangler.jsonc", "utf8"));
  if (error) throw new Error(ts.flattenDiagnosticMessageText(error.messageText, "\n"));
  const state = deploymentSettings(env, config);
  if (!existsSync(join(config.assets.directory, "index.html"))) {
    throw new Error("Set the Workers Builds build command to pnpm build before deploying Monitor.");
  }
  const token = env.MONITOR_DEPLOY_TOKEN || env.CLOUDFLARE_API_TOKEN;
  const secrets = await configureDeployment(new Cloudflare(token), config, state, env.MONITOR_CONFIG_KEY);
  config.vars.MONITOR_VERSION = JSON.parse(readFileSync("package.json", "utf8")).version;
  config.main = resolve(config.main);
  config.assets.directory = resolve(config.assets.directory);
  config.d1_databases[0].migrations_dir = resolve(config.d1_databases[0].migrations_dir);
  delete config.$schema;
  const directory = mkdtempSync(join(tmpdir(), "monitor-deploy-"));
  try {
    const configPath = join(directory, "wrangler.json");
    writeFileSync(configPath, JSON.stringify(config));
    let secretPath;
    if (Object.keys(secrets).length) {
      secretPath = join(directory, "secrets.json");
      writeFileSync(secretPath, JSON.stringify(secrets), { mode: 0o600 });
    }
    const buildEnv = { ...env };
    delete buildEnv.MONITOR_CONFIG_KEY;
    delete buildEnv.MONITOR_DEPLOY_TOKEN;
    deployCommands((args) => execFileSync("pnpm", ["exec", "wrangler", ...args], {
      stdio: "inherit",
      env: { ...buildEnv, CLOUDFLARE_API_TOKEN: token, CLOUDFLARE_ACCOUNT_ID: state.accountId }
    }), configPath, secretPath);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    await main(process.env);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
