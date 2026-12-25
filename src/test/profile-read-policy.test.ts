import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const migration = readFileSync(
  resolve(process.cwd(), "drizzle/migrations/0001_restrict_profile_reads_to_owner.sql"),
  "utf8",
);

describe("profile read protection", () => {
  it("allows reads only for the authenticated profile owner", () => {
    const statements = migration.split(";").filter((sql) => sql.trim());
    expect(statements).toHaveLength(1);
    expect(statements[0].trim()).toMatch(
      /^ALTER POLICY "Profiles are publicly viewable" ON public\.profiles\s+TO authenticated\s+USING \(user_id = \(select auth\.uid\(\)\)\)$/,
    );
  });
});