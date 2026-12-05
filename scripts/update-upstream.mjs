import { execFileSync, spawnSync } from "node:child_process";

const upstream = "https://github.com/am25-labs/monitor.git";

function git(...args) {
  return execFileSync("git", args, { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] }).trim();
}

try {
  const version = process.argv[2];
  if (!/^v?\d+\.\d+\.\d+$/.test(version ?? "") || process.argv.length !== 3) {
    throw new Error("Usage: pnpm update:upstream <X.Y.Z>");
  }
  if (!git("branch", "--show-current")) throw new Error("Check out your instance branch before updating.");
  if (git("status", "--porcelain")) throw new Error("Commit or save your local changes before updating.");

  const tags = [version.replace(/^v/, ""), `v${version.replace(/^v/, "")}`];
  const available = git("ls-remote", "--refs", "--tags", upstream, ...tags.map((tag) => `refs/tags/${tag}`));
  const refs = available.split("\n").filter(Boolean).map((line) => line.split("\t")[1]);
  if (refs.length !== 1) throw new Error("Use a stable release tag from the official Monitor repository.");

  git("fetch", "--no-tags", upstream, refs[0]);
  const current = git("rev-parse", "HEAD");
  const target = git("rev-parse", "FETCH_HEAD^{commit}");
  const ancestry = spawnSync("git", ["merge-base", "--is-ancestor", current, target], { stdio: "ignore" });
  if (ancestry.status !== 0) {
    throw new Error("This release cannot fast-forward your branch. Review its history and integrate the upstream release before deploying.");
  }
  console.log(git("merge", "--ff-only", target));
  console.log("Push your production branch to your private GitHub repository to trigger Workers Builds.");
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
