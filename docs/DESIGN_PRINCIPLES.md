# Anyway — Product UI and UX Design Contract

This is a cross-cutting product requirement for every feature in Anyway. It is not a one-off redesign brief.

## Non-negotiable rule: evolve, do not replace

Preserve the existing Anyway desktop and browser workspace structure, navigation, interaction patterns, typography, spacing rhythm, icon language, light/dark themes, editor behavior, and established visual tokens. New capabilities must feel like they shipped with the current product. Do not redesign the shell or replace working UI merely to make a feature look new.

Before implementing any new surface:
1. Inspect the existing component, styles, shared primitives, and both theme definitions.
2. Reuse existing components, CSS variables, spacing, radii, borders, focus states, and motion conventions.
3. Extend the smallest possible area; avoid unrelated restyling and broad CSS overrides.
4. Check the result at the same window sizes and interaction states as existing views.
5. Verify light and dark themes, keyboard navigation, loading, empty, error, and disabled states.

## Conversational direction: ChatGPT-like, not a clone

Make the central interaction feel as direct, calm, and capable as a polished conversational workspace:
- A clear conversation hierarchy with readable user prompts and assistant responses.
- A restrained, persistent composer that supports multiline input, context attachments, model choice, and task mode without becoming a control dashboard.
- Streaming/progress feedback that communicates what the agent is doing in plain language.
- Rich response blocks for plans, code changes, previews, test evidence, and next actions, all inside the existing visual language.
- Conversation history and task continuity should be easy to understand and resume.
- Keep the existing project/editor navigation available; chat should complement the IDE, not obscure or replace it.

Use ChatGPT as an interaction-quality reference only. Do not copy its branding, exact layout, proprietary visual details, or turn Anyway into a generic chat wrapper.

## Anti-slop visual standard

Avoid:
- Unnecessary gradients, glows, glassmorphism, neon accents, oversized rounded cards, and decorative blur.
- Emoji as interface icons, random illustrations, fake dashboards, excessive badges, and gratuitous animation.
- Generic AI phrases, vague status labels, empty marketing copy, and repetitive headings.
- A new card for every piece of information or multiple competing accent colors.
- Controls that look interactive but do nothing, simulated progress, and unverified success states.

Prefer:
- Clear hierarchy, precise language, quiet surfaces, deliberate whitespace, consistent alignment, and purposeful density.
- Existing neutral palette and accent color; semantic colors only for meaningful status.
- Small, consistent icons from the existing icon library.
- Subtle transitions that clarify state changes and respect reduced-motion preferences.
- Functional UI over decoration; show real project data, actual task progress, and verifiable outcomes.

## Feature-specific presentation

- **Agent and Plan:** keep the current chat composition and mode controls. Add task steps, checkpoints, approvals, and resumability as compact, readable conversation elements rather than a separate noisy dashboard.
- **Build and Preview:** introduce preview as a contextual workspace pane or tab that follows existing panel conventions. Keep editor, file tree, and chat accessible; support resizing and returning to the prior layout.
- **Code intelligence:** integrate inline actions and diagnostics into the existing editor patterns. Do not add a second competing command surface.
- **Ship and GitHub:** present diffs, test evidence, branch/PR state, and deployment approval using the existing review cards and status conventions.
- **Settings and permissions:** use the established SettingsPage layout and language. Make permissions explicit and understandable without interrupting routine low-risk work.

## Quality gate

A feature is not design-complete until:
- It visually belongs to the current Anyway product in both themes.
- Existing navigation and familiar workflows remain intact.
- No unrelated UI has changed.
- Every control has a real, tested action.
- Empty, loading, success, error, and cancellation states are designed.
- Keyboard and accessibility behavior are preserved.
- The implementation has been checked at narrow and wide desktop sizes.

When in doubt, preserve the current UI and ship a smaller, coherent addition rather than a larger redesign.
