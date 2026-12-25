// Proposed targets provided by the product owner; no installer has been released.
export const releaseConfig = {
  version: '0.1.0',
  channel: 'Early access',
  status: 'Proposed target',
  platforms: {
    macOS: { packages: 'Universal .dmg', chips: 'Apple silicon and Intel (target)', minimumOS: 'Minimum macOS version awaiting revised specification', steps: ['Open the .dmg and drag Anyway to Applications.', 'Launch Anyway and open a project folder.'] },
    Windows: { packages: 'x64 .exe', chips: 'x64 (target) · ARM64 planned', minimumOS: 'Minimum Windows version awaiting revised specification', steps: ['Run the installer and follow the prompts.', 'Launch Anyway from the Start menu.', 'Open a project folder.'] },
    Linux: { packages: 'x64 .deb · .rpm · AppImage', chips: 'x64 (target) · ARM64 planned', minimumOS: 'Distribution and minimum version awaiting revised specification', steps: ['Install with your package manager, or mark the AppImage executable.', 'Launch Anyway and open a project folder.'] },
  },
} as const;