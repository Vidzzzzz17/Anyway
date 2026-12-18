import { test } from "node:test";
import assert from "node:assert/strict";
import { createMsixManifest } from "../scripts/msix-manifest.mjs";

const base = { name: "Example.PartnerCenterAnyway", publisher: "CN=abc123 & Test", publisherDisplayName: "A & B",
  version: "1.0.0.0", mode: "store" };

test("writes a desktop x64 package and escapes the supplied identity", () => {
  const result = createMsixManifest(base);
  assert.match(result, /Publisher="CN=abc123 &amp; Test"/);
  assert.match(result, /<PublisherDisplayName>A &amp; B<\/PublisherDisplayName>/);
  assert.match(result, /Executable="Anyway.exe"/);
  assert.match(result, /ProcessorArchitecture="x64"/);
  assert.match(result, /Square44x44Logo="Assets\\Square44x44Logo.png"/);
});

test("rejects invalid Store versions and missing identity fields", () => {
  for (const version of ["0.1.12.0", "1.0.0.1", "1.0.65536.0", "1.0.0", "1.00.0.0"]) {
    assert.throws(() => createMsixManifest({ ...base, version }), /MSIX version/);
  }
  for (const key of ["publisher", "publisherDisplayName", "name"]) {
    assert.throws(() => createMsixManifest({ ...base, [key]: "" }), /Partner Center/);
  }
});

test("keeps the fixture identity out of Store builds", () => {
  const fixture = { ...base, mode: "fixture", name: "Substrate.Anyway.CiFixture", publisher: "CN=Anyway CI Fixture" };
  assert.match(createMsixManifest(fixture), /Substrate.Anyway.CiFixture/);
  assert.throws(() => createMsixManifest({ ...fixture, mode: "store" }), /fixture identity/);
  assert.throws(() => createMsixManifest({ ...base, mode: "fixture" }), /isolated test identity/);
});
