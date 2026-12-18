# Anyway on the Microsoft Store

This path creates an unsigned **x64 MSIX** for Microsoft's Store signing and certification. It does not submit, sign, or publish Anyway. The current public EXE is unchanged.

## Publisher setup

1. Use the [Microsoft Store individual developer onboarding](https://learn.microsoft.com/en-us/windows/apps/publish/whats-new-individual-developer) if you qualify. Complete account and identity verification as the publisher.
2. In Partner Center, reserve the app name and open **Product identity**. Use these three exact non-secret strings for the build: **Package/Identity/Name**, **Package/Identity/Publisher**, and **Package/Properties/PublisherDisplayName**. Do not enter passwords, codes, or tokens. Build identity is not the public product ID, Store URL, or NSIS application ID. The manifest display name assumes the reserved name is **Anyway**; if the reservation uses a different name, update the manifest display name before submission.
3. Choose an unused increasing Store version with nonzero major and last segment zero, for example 1.0.0.0 on a new listing. This package version is separate from the editor version displayed in Anyway.

## Build and verify

Once the workflow is present in the default branch, run **Anyway Windows Store MSIX** with the Product identity fields. Alternatively, on Windows with the SDK and Node 22:

    Push-Location desktop
    npm ci
    npm run build
    npx --no-install electron-builder --win --x64 --dir --publish never
    Pop-Location
    ./desktop/scripts/package-store-msix.ps1 -Mode store -PackageName '<Partner Center name>' -Publisher '<Partner Center publisher>' -PublisherDisplayName '<Partner Center display name>' -Version '1.0.0.0' -VerifyEditor

Pull requests use an unmistakable **FIXTURE** identity that the Store build rejects. The Windows job verifies MSIX packing and unpacking, manifest identity, and that the extracted editor runs the desktop regression suite. This does not verify installation or behavior under a Store package identity.

Before submitting: run Windows App Certification Kit or a Store flight on a clean Windows x64 system; verify first launch, workspace access, review-gated project scripts and signature on the Store-signed package. Review the outstanding installer tooling advisories. Supply privacy policy, support link, screenshots and review notes. Explain the restricted runFullTrust capability: Anyway is a classic desktop editor that needs access to selected workspace files and, with approval, launches local developer tools. The Store decides certification. Test upgrade/data migration from the preview separately; do not assume settings transfer automatically between the standalone and Store app.
