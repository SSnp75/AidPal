import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const workflow = readFileSync(
  path.join(process.cwd(), ".github/workflows/nightly-backup.yml"),
  "utf8",
);
const lines = workflow.split("\n");

describe("nightly database backup workflow", () => {
  it("keeps the artifact for 7 days and fails when no dump is produced", () => {
    expect(workflow).toContain("retention-days: 7");
    expect(workflow).toContain("if-no-files-found: error");
  });

  it("uses the postgres:17 image and the 03:30 UTC schedule", () => {
    expect(workflow).toContain("postgres:17");
    expect(workflow).toContain("cron: '30 3 * * *'");
  });

  it("refuses to run when BACKUP_PASSPHRASE is empty", () => {
    expect(workflow).toContain("BACKUP_PASSPHRASE: ${{ secrets.BACKUP_PASSPHRASE }}");
    expect(workflow).toContain('if [ -z "$BACKUP_PASSPHRASE" ]; then');
    expect(workflow).toContain("exit 1");
  });
  it("encrypts the dump with openssl aes-256 and pbkdf2", () => {
    expect(workflow).toContain("openssl enc -aes-256-cbc -pbkdf2 -iter 200000 -salt");
    expect(workflow).toContain("-pass env:BACKUP_PASSPHRASE");
  });
  it("deletes the plain dump before the upload step", () => {
    const rmIndex = workflow.indexOf('rm -f "$dump"');
    const uploadIndex = workflow.indexOf("uses: actions/upload-artifact");
    expect(rmIndex).toBeGreaterThan(-1);
    expect(rmIndex).toBeLessThan(uploadIndex);
  });
  it("uploads only the encrypted dump", () => {
    const uploadBlock = workflow.slice(workflow.indexOf("uses: actions/upload-artifact"));
    const paths = uploadBlock
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line.startsWith("path:"));
    expect(paths).toEqual(["path: backup/*.dump.enc"]);
  });
  it("never enables shell tracing", () => {
    expect(workflow).not.toContain("set -x");
  });

  it("never echoes the connection string", () => {
    // The fixed "secret is not set" message echoes text only. Flag echo lines that
    // interpolate the variable or the secret itself.
    const leaking = lines.filter(
      (line) =>
        /\becho\b/.test(line) &&
        /(\$SUPABASE_DB_URL|\$\{SUPABASE_DB_URL|secrets\.SUPABASE_DB_URL)/.test(line),
    );
    expect(leaking).toEqual([]);
    expect(lines.filter((line) => /printenv|\benv\s*\|/.test(line))).toEqual([]);
  });

  it("references the secret only once, inside an env block", () => {
    const refs = lines.filter((line) => line.includes("secrets.SUPABASE_DB_URL"));
    expect(refs).toHaveLength(1);
    expect(refs[0].trim()).toBe("SUPABASE_DB_URL: ${{ secrets.SUPABASE_DB_URL }}");
    const index = lines.indexOf(refs[0]);
    expect(lines[index - 1].trim()).toBe("env:");
  });
});
