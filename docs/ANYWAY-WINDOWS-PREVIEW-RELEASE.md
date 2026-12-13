# Anyway Windows 0.1.1 preview release checklist

This branch prepares a new unsigned Windows x64 installer. Nothing in this
branch publishes public assets or changes the website download link.

- Use the **Reviewed desktop edits** Windows run for the exact candidate
  commit. Require a successful clean install and packaged regression. The
  tests use synthetic files and a loopback mock model; they do not evaluate a
  real model's code quality or speed.
- Download its **anyway-0.1.1-windows-candidate** artifact. It contains the
  installer, `SHA256SUMS.txt` and `BUILD-PROVENANCE.json`. Check that the
  provenance commit and CI run match and that the calculated installer SHA-256
  matches the checksum file. Do not rebuild after testing the installer.
- After approval, create a GitHub **prerelease** named
  `windows-preview-0.1.1` with the installer and checksum, targeting the exact
  tested source commit. Label it unsigned and mention the possible Windows
  publisher warning. Keep the existing 0.1.0 release and download intact.
- Verify the new installer and checksum are reachable without authentication
  before changing the public site. Point the download page at the new
  version only once the updated URL and bytes are independently verified.

If the release should include later desktop commits, put the version bump and
artifact step on the merged source, run the full Windows checks again, and use
that run's artifact instead.
