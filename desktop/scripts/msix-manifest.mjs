import { writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const FIXTURE_NAME = "Substrate.Anyway.CiFixture";
const FIXTURE_PUBLISHER = "CN=Anyway CI Fixture";
const DESCRIPTION = "A review-first AI coding editor for Windows";
const SAFE_TEXT = /^[^\u0000-\u001f\u007f]+$/u;
const xml = (text) => text.replace(/[&<>"']/g, (c) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;",
})[c]);

export function createMsixManifest({ name, publisher, publisherDisplayName, version, mode }) {
  if (mode !== "fixture" && mode !== "store") throw new Error("Choose fixture or store identity mode.");
  if (!/^[A-Za-z0-9.-]{3,50}$/.test(name ?? "") || /^\.+$/.test(name) ||
      /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(name)) {
    throw new Error("Use the Package/Identity/Name from Partner Center.");
  }
  if (typeof publisher !== "string" || !/^CN=.+/.test(publisher) || publisher.length > 260 || !SAFE_TEXT.test(publisher)) {
    throw new Error("Use the exact Package/Identity/Publisher from Partner Center.");
  }
  if (typeof publisherDisplayName !== "string" || !publisherDisplayName.trim() ||
      publisherDisplayName.length > 256 || !SAFE_TEXT.test(publisherDisplayName)) {
    throw new Error("Use the exact Package/Properties/PublisherDisplayName from Partner Center.");
  }
  if (typeof version !== "string" || !/^(?:0|[1-9]\d{0,4})\.(?:0|[1-9]\d{0,4})\.(?:0|[1-9]\d{0,4})\.0$/.test(version) ||
      version.split(".").some((part, i) => Number(part) > 65535 || (i === 0 && Number(part) === 0))) {
    throw new Error("MSIX version must have a nonzero major, four parts at most 65535, and end in .0.");
  }
  if (mode === "fixture" && (name !== FIXTURE_NAME || publisher !== FIXTURE_PUBLISHER)) {
    throw new Error("The CI fixture must use its isolated test identity.");
  }
  if (mode === "store" && (name.toLowerCase() === FIXTURE_NAME.toLowerCase() || publisher.toLowerCase() === FIXTURE_PUBLISHER.toLowerCase())) {
    throw new Error("The CI fixture identity cannot be used for Store submission.");
  }
  return [
    '<?xml version="1.0" encoding="utf-8"?>',
    '<Package xmlns="http://schemas.microsoft.com/appx/manifest/foundation/windows10"',
    '         xmlns:uap="http://schemas.microsoft.com/appx/manifest/uap/windows10"',
    '         xmlns:uap10="http://schemas.microsoft.com/appx/manifest/uap/windows10/10"',
    '         xmlns:rescap="http://schemas.microsoft.com/appx/manifest/foundation/windows10/restrictedcapabilities"',
    '         IgnorableNamespaces="uap uap10 rescap">',
    '  <Identity Name="' + xml(name) + '" Publisher="' + xml(publisher) + '" Version="' + xml(version) + '" ProcessorArchitecture="x64" />',
    '  <Properties>',
    '    <DisplayName>Anyway</DisplayName>',
    '    <PublisherDisplayName>' + xml(publisherDisplayName) + '</PublisherDisplayName>',
    '    <Description>' + DESCRIPTION + '</Description>',
    '    <Logo>Assets\\StoreLogo.png</Logo>',
    '  </Properties>',
    '  <Resources><Resource Language="en-us" /></Resources>',
    '  <Dependencies><TargetDeviceFamily Name="Windows.Desktop" MinVersion="10.0.19041.0" MaxVersionTested="10.0.26100.0" /></Dependencies>',
    '  <Applications>',
    '    <Application Id="Anyway" Executable="Anyway.exe" uap10:RuntimeBehavior="packagedClassicApp" uap10:TrustLevel="mediumIL">',
    '      <uap:VisualElements DisplayName="Anyway" Description="' + DESCRIPTION + '" BackgroundColor="transparent"',
    '          Square150x150Logo="Assets\\Square150x150Logo.png" Square44x44Logo="Assets\\Square44x44Logo.png" />',
    '    </Application>',
    '  </Applications>',
    '  <Capabilities><rescap:Capability Name="runFullTrust" /></Capabilities>',
    '</Package>',
    '',
  ].join("\n");
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try {
    const [output, mode, version, name, publisher, publisherDisplayName] = process.argv.slice(2);
    writeFileSync(output, createMsixManifest({ name, publisher, publisherDisplayName, version, mode }), { flag: "wx" });
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
