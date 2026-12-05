import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { configureDeployment, deployCommands, deploymentSettings } from "../scripts/deploy.mjs";

const config = () => JSON.parse(readFileSync(new URL("../wrangler.jsonc", import.meta.url), "utf8"));
const accountId = "a".repeat(32);
const zoneId = "b".repeat(32);
const sourceSha = "c".repeat(40);
const key = "d".repeat(64);
const email = "owner@example.com";
const hostname = "monitor.example.com";
const origin = `https://${hostname}`;
const environment = {
  WORKERS_CI: "1", WORKERS_CI_BRANCH: "main", WORKERS_CI_COMMIT_SHA: sourceSha,
  MONITOR_DEPLOY_TOKEN: "fixture", CLOUDFLARE_ACCOUNT_ID: accountId,
  MONITOR_ZONE_ID: zoneId, MONITOR_HOSTNAME: hostname, MONITOR_OWNER_EMAIL: email
};
const database = { uuid: "11111111-2222-3333-4444-555555555555", name: "my-monitor-db" };
const queue = { queue_id: "queue-id", queue_name: "my-monitor-checks" };
const provider = { id: "otp", type: "onetimepin" };
const policy = { decision: "allow", include: [{ email: { email } }] };

function cloudflare({ settings, existingApp, domains = [], records = [], databases = [], queues = [] } = {}) {
  const writes = [];
  let app = existingApp;
  return {
    writes,
    account: (_state, path) => `/account${path}`,
    async get(path) {
      if (path === `/zones/${zoneId}`) return { name: "example.com", account: { id: accountId }, status: "active" };
      if (path.endsWith("/access/organizations")) return { auth_domain: "example.cloudflareaccess.com" };
      if (path.endsWith("/settings")) return settings;
      if (path.endsWith("/access/apps/app")) return app;
      throw new Error(`Unexpected GET ${path}`);
    },
    async list(path) {
      if (path.includes("/dns_records")) return records;
      if (path.endsWith("/workers/domains")) return domains;
      if (path.endsWith("/access/apps")) return app ? [app] : [];
      if (path.endsWith("/access/identity_providers")) return [provider];
      if (path.endsWith("/d1/database")) return databases;
      if (path.endsWith("/queues")) return queues;
      if (path.endsWith("/access/apps/app/policies")) return [policy];
      throw new Error(`Unexpected list ${path}`);
    },
    async post(path, body) {
      writes.push(path);
      if (path.endsWith("/d1/database")) return database;
      if (path.endsWith("/queues")) return queue;
      if (path.endsWith("/access/apps")) return app = { ...body, id: "app", aud: "audience" };
      throw new Error(`Unexpected POST ${path}`);
    }
  };
}

test("deployment requires production Workers Builds and owner settings", () => {
  const template = config();
  assert.equal(deploymentSettings(environment, template).hostname, hostname);
  assert.throws(() => deploymentSettings({ ...environment, WORKERS_CI_BRANCH: "preview" }, template), /production branch/);
  assert.throws(() => deploymentSettings({ ...environment, WORKERS_CI: "" }, template), /Workers Builds/);
  assert.throws(() => deploymentSettings({ ...environment, MONITOR_OWNER_EMAIL: "invalid" }, template), /MONITOR_OWNER_EMAIL/);
  assert.throws(() => deploymentSettings({ ...environment, MONITOR_HOSTNAME: "https://example.com/" }, template), /MONITOR_HOSTNAME/);
  assert.throws(() => deploymentSettings({
    ...environment, WRANGLER_CI_OVERRIDE_NAME: "connected-worker", MONITOR_WORKER_NAME: "another-worker"
  }, template), /connected to this build/);
});

test("first deploy provisions D1, queue and Access and prepares worker secrets", async () => {
  const template = config();
  const cf = cloudflare();
  const state = deploymentSettings(environment, template);
  assert.deepEqual(await configureDeployment(cf, template, state, key), { CONFIG_KEY: key, ACCESS_EMAIL: email });
  assert.deepEqual(cf.writes, ["/account/d1/database", "/account/queues", "/account/access/apps"]);
  assert.equal(template.d1_databases[0].database_id, database.uuid);
  assert.equal(template.queues.consumers[0].queue, queue.queue_name);
  assert.equal(template.vars.ACCESS_AUDIENCES, "audience");
  assert.equal(template.vars.APP_ORIGIN, origin);
  assert.deepEqual(template.routes, [{ pattern: hostname, custom_domain: true, zone_id: zoneId }]);
});

test("button-provisioned resources are reused using the generated config", async () => {
  const template = config();
  template.d1_databases[0].database_id = database.uuid;
  const cf = cloudflare({ databases: [database], queues: [queue] });
  await configureDeployment(cf, template, deploymentSettings(environment, template), key);
  assert.deepEqual(cf.writes, ["/account/access/apps"]);
});

test("redeployment retains D1, the queue, Access and runtime secrets", async () => {
  const template = config();
  const existingApp = {
    type: "self_hosted", id: "app", aud: "audience", allowed_idps: [provider.id],
    self_hosted_domains: ["/app", "/app/*", "/api/v1/admin", "/api/v1/admin/*"].map((path) => hostname + path)
  };
  const cf = cloudflare({
    domains: [{ hostname, service: template.name }], databases: [database], queues: [queue], existingApp,
    settings: { bindings: [
      { name: "SCHEDULER", type: "durable_object_namespace", class_name: "MonitorScheduler" },
      { name: "CHECK_RUNNERS", type: "durable_object_namespace", class_name: "MonitorRunner" },
      { name: "DB", type: "d1", id: database.uuid },
      { name: "CHECKS", type: "queue", queue_name: queue.queue_name },
      { name: "MONITOR_DEPLOYMENT_SOURCE", type: "plain_text", text: "workers-builds" },
      { name: "APP_ORIGIN", type: "plain_text", text: origin },
      { name: "ACCESS_AUDIENCES", type: "plain_text", text: existingApp.aud },
      { name: "CONFIG_KEY", type: "secret_text" },
      { name: "ACCESS_EMAIL", type: "secret_text" }
    ] }
  });
  assert.deepEqual(await configureDeployment(cf, template, deploymentSettings(environment, template)), {});
  assert.equal(template.d1_databases[0].database_id, database.uuid);
  assert.deepEqual(cf.writes, []);
});

test("adoption is explicit and requires the live domain, Access and secrets", async () => {
  const template = config();
  const existingApp = {
    type: "self_hosted", id: "app", aud: "audience", allowed_idps: [provider.id],
    self_hosted_domains: ["/app", "/app/*", "/api/v1/admin", "/api/v1/admin/*"].map((path) => hostname + path)
  };
  const cf = cloudflare({
    domains: [{ hostname, service: template.name }], databases: [database], queues: [queue], existingApp,
    settings: { bindings: [
      { name: "SCHEDULER", type: "durable_object_namespace", class_name: "MonitorScheduler" },
      { name: "CHECK_RUNNERS", type: "durable_object_namespace", class_name: "MonitorRunner" },
      { name: "DB", type: "d1", id: database.uuid },
      { name: "CHECKS", type: "queue", queue_name: queue.queue_name },
      { name: "APP_ORIGIN", type: "plain_text", text: origin },
      { name: "ACCESS_AUDIENCES", type: "plain_text", text: existingApp.aud },
      { name: "CONFIG_KEY", type: "secret_text" },
      { name: "ACCESS_EMAIL", type: "secret_text" }
    ] }
  });
  const state = deploymentSettings(environment, template);
  await assert.rejects(configureDeployment(cf, template, state), /MONITOR_ADOPT_EXISTING/);
  const changed = config();
  changed.durable_objects.bindings[0].class_name = "DifferentClass";
  await assert.rejects(configureDeployment(cf, changed, { ...state, adopt: true }), /Durable Object bindings/);
  assert.deepEqual(await configureDeployment(cf, template, { ...state, adopt: true }), {});
  assert.deepEqual(cf.writes, []);
});

test("domain conflicts, ambiguous databases and missing keys stop before writing", async () => {
  for (const [fixture, inputKey, message] of [
    [{ records: [{ name: hostname }] }, key, /already in use/],
    [{ databases: [database] }, key, /database with that name already exists/],
    [{}, undefined, /MONITOR_CONFIG_KEY/]
  ]) {
    const template = config();
    const cf = cloudflare(fixture);
    await assert.rejects(configureDeployment(cf, template, deploymentSettings(environment, template), inputKey), message);
    assert.deepEqual(cf.writes, []);
  }
});

test("migration failure prevents publishing", () => {
  const calls = [];
  assert.throws(() => deployCommands((args) => {
    calls.push(args);
    throw new Error("migration failed");
  }, "/config.json", "/secrets.json"), /migration failed/);
  assert.deepEqual(calls, [["d1", "migrations", "apply", "DB", "--remote", "--config", "/config.json"]]);
});

test("deployment passes first-run secrets through a file after migrating", () => {
  const calls = [];
  deployCommands((args) => calls.push(args), "/config.json", "/secrets.json");
  assert.deepEqual(calls[1], ["deploy", "--config", "/config.json", "--secrets-file", "/secrets.json"]);
  deployCommands((args) => calls.push(args), "/config.json");
  assert.deepEqual(calls[3], ["deploy", "--config", "/config.json"]);
});

test("source workflow checks manual runs and releases without deploying", () => {
  const workflow = readFileSync(
    new URL("../.github/workflows/deploy.yml", import.meta.url),
    "utf8"
  );
  assert.match(workflow, /workflow_dispatch:/);
  assert.match(workflow, /release:\s+types: \[published\]/);
  assert.doesNotMatch(workflow, /pull_request|push:|branches:/);
  assert.match(workflow, /cancel-in-progress: true/);
  assert.match(workflow, /pnpm check/);
  assert.doesNotMatch(workflow, /pnpm build|pnpm run deploy|secrets\.|vars\.|CLOUDFLARE|MONITOR_CLI_MANAGED/);
});
test("local configuration never binds production resources or enables a cron", () => {
  const config = JSON.parse(
    readFileSync(new URL("../wrangler.local.jsonc", import.meta.url), "utf8")
  );
  assert.equal(config.vars.ENVIRONMENT, "local");
  assert.equal(config.d1_databases[0].remote, false);
  assert.equal(config.triggers, undefined);
  assert.equal(config.routes, undefined);
  assert.equal(config.queues.producers[0].queue, "monitor-checks-local");
});
