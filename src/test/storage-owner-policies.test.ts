import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const migration = readFileSync(
  resolve(process.cwd(), "drizzle/migrations/0000_bind_selected_storage_writes_to_owner.sql"),
  "utf8",
);

const rules = [
  ["Authenticated users can upload avatars", "avatars", false, true],
  ["Users can update their avatars", "avatars", true, true],
  ["Users can delete their avatars", "avatars", true, false],
  ["Authenticated users can upload experience images", "experience-images", false, true],
  ["Users can delete experience images", "experience-images", true, false],
] as const;

describe("selected storage write protections", () => {
  it.each(rules)("%s binds every write predicate to the caller", (name, bucket, using, check) => {
    const statement = migration.split(";").find((sql) => sql.includes(`ALTER POLICY "${name}"`));
    expect(statement).toBeDefined();
    expect(statement).toContain("ON storage.objects TO authenticated");
    const predicate = `bucket_id = '${bucket}' AND owner_id = (select auth.uid()::text)`;
    if (using) expect(statement).toContain(`USING (${predicate})`);
    if (check) expect(statement).toContain(`WITH CHECK (${predicate})`);
  });

  it("changes only the five selected policies and leaves public viewing intact", () => {
    const statements = migration.split(";").filter((sql) => sql.trim());
    expect(statements).toHaveLength(5);
    for (const statement of statements) expect(statement.trim()).toMatch(/^ALTER POLICY /);
    expect(migration).not.toMatch(/FOR SELECT|publicly accessible|storage\.buckets/);
  });
});