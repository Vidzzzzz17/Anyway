import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AnywayWorkspace } from "@/components/anyway-workspace";
import { generateCodeProposal } from "@/lib/code-proposal.functions";
import { encodeWorkspaceBackup } from "@/lib/workspace-transfer";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ to, children, ...props }: { to: string; children: ReactNode }) => <a href={to} {...props}>{children}</a>,
}));
vi.mock("@/components/github-account", () => ({ WorkspaceAccount: () => null }));
vi.mock("@/lib/code-proposal.functions", () => ({ generateCodeProposal: vi.fn() }));

afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe("online guest workflow", () => {
  it("opens and reviews the built-in demo without sending a model request; reject and accept are explicit", () => {
    render(<AnywayWorkspace />);
    fireEvent.click(screen.getByRole("button", { name: "Try guided demo" }));
    fireEvent.click(screen.getByRole("button", { name: "Follow system theme" }));
    expect(screen.getByText(/no model was called/i)).toBeTruthy();
    expect(screen.getByText(/prefers-color-scheme/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Reject" }));
    const unchanged = screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Edit styles.css" }).value;
    expect(unchanged).not.toContain("prefers-color-scheme");
    fireEvent.click(screen.getByRole("button", { name: "Reset agent" }));
    fireEvent.click(screen.getByRole("button", { name: "Try the built-in theme demo" }));
    fireEvent.click(screen.getByRole("button", { name: "Use theme button" }));
    fireEvent.click(screen.getByRole("button", { name: "Accept" }));
    expect(screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Edit styles.css" }).value).toContain("body.alt");
    expect(generateCodeProposal).not.toHaveBeenCalled();
  });

  it("does not replace the workspace until the user confirms backup restoration", async () => {
    render(<AnywayWorkspace />);
    const restored = [{ name: "notes.txt", saved: "baseline", content: "portable edits" }];
    const backup = new File([], "anyway-workspace.json");
    Object.defineProperty(backup, "text", { value: async () => encodeWorkspaceBackup(restored) });
    const input = screen.getByLabelText("Workspace backup file");
    fireEvent.change(input, { target: { files: [backup] } });
    let dialog = await screen.findByRole("dialog", { name: "Restore workspace backup?" });
    expect(screen.queryByRole("textbox", { name: "Edit notes.txt" })).toBeNull();
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("textbox", { name: "Edit notes.txt" })).toBeNull();
    fireEvent.change(input, { target: { files: [backup] } });
    dialog = await screen.findByRole("dialog", { name: "Restore workspace backup?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Restore backup" }));
    expect(screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Edit notes.txt" }).value).toBe("portable edits");
    fireEvent.click(screen.getByRole("button", { name: "Revert" }));
    expect(screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Edit notes.txt" }).value).toBe("baseline");
    expect(generateCodeProposal).not.toHaveBeenCalled();
  });
});
