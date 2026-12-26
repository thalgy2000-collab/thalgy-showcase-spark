import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const migration = readFileSync(
  resolve(process.cwd(), "drizzle/migrations/0002_secure_portfolio_chat_and_events.sql"),
  "utf8",
);
const statements = migration.split(";").map((sql) => sql.trim()).filter(Boolean);

describe("secure portfolio collection", () => {
  it.each([
    ["chat_messages", "Visitors can insert valid chat messages", "Admins can read chat messages"],
    ["portfolio_events", "Visitors can insert valid portfolio events", "Admins can read portfolio events"],
  ])("protects %s while allowing visitor submissions", (table, insertPolicy, readPolicy) => {
    expect(migration).toContain(`GRANT INSERT ON public.${table} TO anon;`);
    expect(migration).toContain(`REVOKE SELECT, UPDATE, DELETE ON public.${table} FROM anon;`);

    const insert = statements.find((sql) => sql.includes(`CREATE POLICY "${insertPolicy}"`));
    expect(insert).toContain("FOR INSERT TO anon, authenticated");
    expect(insert).toContain("WITH CHECK");

    const read = statements.find((sql) => sql.includes(`CREATE POLICY "${readPolicy}"`));
    expect(read).toContain("FOR SELECT TO authenticated");
    expect(read).toContain("role = 'admin'");
  });

  it("never exposes collected rows through a public read policy", () => {
    const selectPolicies = statements.filter((sql) => sql.includes("CREATE POLICY") && sql.includes("FOR SELECT"));
    expect(selectPolicies).toHaveLength(3);
    for (const policy of selectPolicies) {
      expect(policy).toContain("TO authenticated");
      expect(policy).not.toMatch(/TO (anon|public)\b/);
      expect(policy).not.toContain("USING (true)");
    }
  });
});
