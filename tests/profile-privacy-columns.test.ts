import { describe, it, expect } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import {
  PRIVACY_COLUMNS,
  PROFILE_GRANTED_COLUMNS,
  PROFILE_PAGE_SELECT,
} from "@/lib/privacy-settings";

const SRC = resolve(__dirname, "..", "src");

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.(ts|tsx)$/.test(name) ? [path] : [];
  });
}

describe("profile reads never select every column", () => {
  it('has no from("profiles").select("*") in src/', () => {
    const pattern = /from\(\s*["']profiles["']\s*\)\s*\.select\(\s*["']\*["']/;
    const offenders = sourceFiles(SRC).filter((file) =>
      pattern.test(readFileSync(file, "utf8"))
    );
    expect(offenders).toEqual([]);
  });

  it("the page select list omits every private column", () => {
    const listed = PROFILE_PAGE_SELECT.split(",").map((c) => c.trim());
    for (const column of PRIVACY_COLUMNS) {
      expect(listed).not.toContain(column);
    }
  });

  it("the page select list only asks for columns the schema grants", () => {
    const listed = PROFILE_PAGE_SELECT.split(",").map((c) => c.trim());
    for (const column of listed) {
      expect(PROFILE_GRANTED_COLUMNS).toContain(column);
    }
  });
});
