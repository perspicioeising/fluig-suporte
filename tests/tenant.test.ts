import { test } from "node:test";
import assert from "node:assert/strict";
import { CredentialsSchemas } from "../src/modules/environments/schemas";

test("credenciais Basic: empresa (tenant) é opcional e só aceita código simples", () => {
  const ok = CredentialsSchemas.basic.parse({ username: "admin", password: "x", tenant: " 2 " });
  assert.equal(ok.tenant, "2");
  assert.equal(CredentialsSchemas.basic.parse({ username: "admin", password: "x", tenant: "" }).tenant, undefined);
  assert.equal(CredentialsSchemas.basic.parse({ username: "admin", password: "x" }).tenant, undefined);
  assert.equal(CredentialsSchemas.basic.safeParse({ username: "admin", password: "x", tenant: "2/../x" }).success, false);
  assert.equal(CredentialsSchemas.basic.safeParse({ username: "admin", password: "x", tenant: "a b" }).success, false);
});
