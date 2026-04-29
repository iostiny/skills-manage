import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { InstallDialog } from "../components/central/InstallDialog";
import { AgentWithStatus, SkillWithLinks } from "../types";

// ─── Fixtures ─────────────────────────────────────────────────────────────────

const mockAgents: AgentWithStatus[] = [
  {
    id: "claude-code",
    display_name: "Claude Code",
    category: "coding",
    global_skills_dir: "~/.claude/skills/",
    is_detected: true,
    is_builtin: true,
    is_enabled: true,
  },
  {
    id: "cursor",
    display_name: "Cursor",
    category: "coding",
    global_skills_dir: "~/.cursor/skills/",
    is_detected: true,
    is_builtin: true,
    is_enabled: true,
  },
  {
    id: "gemini-cli",
    display_name: "Gemini CLI",
    category: "coding",
    global_skills_dir: "~/.gemini/skills/",
    is_detected: false,
    is_builtin: true,
    is_enabled: true,
  },
  {
    id: "central",
    display_name: "Central Skills",
    category: "central",
    global_skills_dir: "~/.agents/skills/",
    is_detected: true,
    is_builtin: true,
    is_enabled: true,
  },
];

const mockSkill: SkillWithLinks = {
  id: "frontend-design",
  name: "frontend-design",
  description: "Build distinctive, production-grade frontend interfaces",
  file_path: "~/.agents/skills/frontend-design/SKILL.md",
  canonical_path: "~/.agents/skills/frontend-design",
  is_central: true,
  scanned_at: "2026-04-09T00:00:00Z",
  linked_agents: ["claude-code"],
  project_installations: [],
};

const mockOnInstall = vi.fn();
const mockOnOpenChange = vi.fn();

function renderDialog(props: {
  open?: boolean;
  skill?: SkillWithLinks | null;
} = {}) {
  return render(
    <InstallDialog
      open={props.open ?? true}
      onOpenChange={mockOnOpenChange}
      skill={props.skill ?? mockSkill}
      agents={mockAgents}
      onInstall={mockOnInstall}
    />
  );
}

// ─── Tests ────────────────────────────────────────────────────────────────────

describe("InstallDialog", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  // ── Rendering ─────────────────────────────────────────────────────────────

  it("renders dialog when open=true", () => {
    renderDialog();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("does not render dialog when open=false", () => {
    renderDialog({ open: false });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("shows skill name in title", () => {
    renderDialog();
    expect(screen.getByText("安装 frontend-design")).toBeInTheDocument();
  });

  it("shows non-central agent checkboxes", () => {
    renderDialog();
    expect(screen.getByLabelText("Claude Code")).toBeInTheDocument();
    expect(screen.getByLabelText("Cursor")).toBeInTheDocument();
    expect(screen.getByLabelText("Gemini CLI")).toBeInTheDocument();
  });

  it("does not show 'central' agent checkbox", () => {
    renderDialog();
    expect(screen.queryByLabelText("Central Skills")).not.toBeInTheDocument();
  });

  it("shows 'already linked' badge for linked agents", () => {
    renderDialog();
    // Claude Code is in linked_agents
    expect(screen.getByText("已链接")).toBeInTheDocument();
  });

  it("shows 'not detected' badge for undetected agents", () => {
    renderDialog();
    // gemini-cli has is_detected: false
    expect(screen.getByText("(未检测到)")).toBeInTheDocument();
  });

  it("shows symlink/copy radio options", () => {
    renderDialog();
    // The radio items are rendered
    expect(screen.getByText("符号链接")).toBeInTheDocument();
    expect(screen.getByText("复制安装")).toBeInTheDocument();
  });

  // ── Confirm ───────────────────────────────────────────────────────────────

  it("shows confirm button with count of selected platforms", () => {
    renderDialog();
    // By default, linked agents (claude-code) are pre-selected.
    // Unlinked agents (cursor, gemini-cli) are not pre-selected.
    // So 1 is pre-selected: claude-code
    expect(
      screen.getByRole("button", { name: /安装到 1 个平台/i })
    ).toBeInTheDocument();
  });

  it("calls onInstall with selected agent IDs on confirm", async () => {
    mockOnInstall.mockResolvedValueOnce(undefined);

    renderDialog();
    const confirmBtn = screen.getByRole("button", {
      name: /安装到 .* 个平台/i,
    });
    fireEvent.click(confirmBtn);

    await waitFor(() => {
      expect(mockOnInstall).toHaveBeenCalledWith(
        "frontend-design",
        expect.any(Array),
        expect.any(String),
        { type: "global" }
      );
    });
  });

  it("passes 'symlink' method to onInstall by default", async () => {
    mockOnInstall.mockResolvedValueOnce(undefined);

    renderDialog();
    const confirmBtn = screen.getByRole("button", {
      name: /安装到 .* 个平台/i,
    });
    fireEvent.click(confirmBtn);

    await waitFor(() => {
      expect(mockOnInstall).toHaveBeenCalledWith(
        "frontend-design",
        expect.any(Array),
        "symlink",
        { type: "global" }
      );
    });
  });

  it("passes 'copy' method to onInstall when copy is selected", async () => {
    mockOnInstall.mockResolvedValueOnce(undefined);

    renderDialog();

    // Select the Copy radio button
    const copyRadio = screen.getByText("复制安装").closest("label");
    expect(copyRadio).not.toBeNull();
    fireEvent.click(copyRadio!);

    const confirmBtn = screen.getByRole("button", {
      name: /安装到 .* 个平台/i,
    });
    fireEvent.click(confirmBtn);

    await waitFor(() => {
      expect(mockOnInstall).toHaveBeenCalledWith(
        "frontend-design",
        expect.any(Array),
        "copy",
        { type: "global" }
      );
    });
  });

  it("calls onOpenChange(false) after successful install", async () => {
    mockOnInstall.mockResolvedValueOnce(undefined);

    renderDialog();
    const confirmBtn = screen.getByRole("button", {
      name: /安装到 .* 个平台/i,
    });
    fireEvent.click(confirmBtn);

    await waitFor(() => {
      expect(mockOnOpenChange).toHaveBeenCalledWith(false);
    });
  });

  it("shows error message when install fails", async () => {
    mockOnInstall.mockRejectedValueOnce(new Error("Permission denied"));

    renderDialog();
    const confirmBtn = screen.getByRole("button", {
      name: /安装到 .* 个平台/i,
    });
    fireEvent.click(confirmBtn);

    await waitFor(() => {
      expect(screen.getByRole("alert")).toBeInTheDocument();
      expect(screen.getByText(/Permission denied/)).toBeInTheDocument();
    });
  });

  // ── Cancel ────────────────────────────────────────────────────────────────

  it("calls onOpenChange(false) when Cancel is clicked", () => {
    renderDialog();
    const cancelBtn = screen.getByRole("button", { name: /取消/i });
    fireEvent.click(cancelBtn);
    expect(mockOnOpenChange).toHaveBeenCalledWith(false);
  });

  // ── Checkbox Interaction ──────────────────────────────────────────────────

  it("updates confirm button count when checkbox toggled", async () => {
    renderDialog();

    // Initially 1 selected (claude-code, already linked)
    expect(
      screen.getByRole("button", { name: /安装到 1 个平台/i })
    ).toBeInTheDocument();

    // Check Cursor (add 1 more)
    const cursorCheckbox = screen.getByLabelText("Cursor");
    fireEvent.click(cursorCheckbox);

    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: /安装到 2 个平台/i })
      ).toBeInTheDocument();
    });
  });

  it("disables confirm when no platforms selected", async () => {
    // Start with NO agents linked so none are pre-selected
    const noLinkedSkill: SkillWithLinks = {
      ...mockSkill,
      linked_agents: [],
    };

    render(
      <InstallDialog
        open={true}
        onOpenChange={mockOnOpenChange}
        skill={noLinkedSkill}
        agents={mockAgents}
        onInstall={mockOnInstall}
      />
    );

    // 0 selected → confirm button disabled
    const confirmBtn = screen.getByRole("button", {
      name: /安装到 0 个平台/i,
    });
    expect(confirmBtn).toBeDisabled();
  });

  // ── Install scope (global vs project) ─────────────────────────────────────

  it("defaults to global scope and passes it to onInstall", async () => {
    mockOnInstall.mockResolvedValueOnce(undefined);

    renderDialog();
    fireEvent.click(
      screen.getByRole("button", { name: /安装到 .* 个平台/i })
    );

    await waitFor(() => {
      expect(mockOnInstall).toHaveBeenCalledWith(
        "frontend-design",
        expect.any(Array),
        expect.any(String),
        { type: "global" }
      );
    });
  });

  it("disables confirm when project scope has no path selected", () => {
    const noLinkedSkill: SkillWithLinks = {
      ...mockSkill,
      linked_agents: [],
    };
    render(
      <InstallDialog
        open={true}
        onOpenChange={mockOnOpenChange}
        skill={noLinkedSkill}
        agents={mockAgents}
        onInstall={mockOnInstall}
      />
    );

    // Switch to project scope FIRST — this clears any pre-selection because
    // project installs have no historical state to default from.
    fireEvent.click(screen.getByLabelText("项目级"));

    // Then check Cursor so the platform list is non-empty.
    fireEvent.click(screen.getByLabelText("Cursor"));

    // Switch the path source to manual entry without typing anything,
    // forcing project_path to be empty.
    const select = screen.getByLabelText("项目路径") as HTMLSelectElement;
    fireEvent.change(select, { target: { value: "__manual__" } });

    const confirmBtn = screen.getByRole("button", {
      name: /安装到 .* 个平台/i,
    });
    expect(confirmBtn).toBeDisabled();
  });

  it("passes project scope with the entered path to onInstall", async () => {
    mockOnInstall.mockResolvedValueOnce(undefined);

    const noLinkedSkill: SkillWithLinks = {
      ...mockSkill,
      linked_agents: [],
    };
    render(
      <InstallDialog
        open={true}
        onOpenChange={mockOnOpenChange}
        skill={noLinkedSkill}
        agents={mockAgents}
        onInstall={mockOnInstall}
      />
    );

    fireEvent.click(screen.getByLabelText("项目级"));
    fireEvent.click(screen.getByLabelText("Cursor"));

    const select = screen.getByLabelText("项目路径") as HTMLSelectElement;
    fireEvent.change(select, { target: { value: "__manual__" } });

    const input = screen.getByPlaceholderText(
      "选择已知项目或输入路径"
    ) as HTMLInputElement;
    fireEvent.change(input, { target: { value: "/Users/me/myproject" } });

    fireEvent.click(
      screen.getByRole("button", { name: /安装到 .* 个平台/i })
    );

    await waitFor(() => {
      expect(mockOnInstall).toHaveBeenCalledWith(
        "frontend-design",
        ["cursor"],
        "symlink",
        { type: "project", project_path: "/Users/me/myproject" }
      );
    });
  });

  // ── No Skill ──────────────────────────────────────────────────────────────

  it("renders nothing when skill is null", () => {
    render(
      <InstallDialog
        open={true}
        onOpenChange={mockOnOpenChange}
        skill={null}
        agents={mockAgents}
        onInstall={mockOnInstall}
      />
    );
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
