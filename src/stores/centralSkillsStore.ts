import { create } from "zustand";
import { invoke, isTauriRuntime } from "@/lib/tauri";
import {
  AgentWithStatus,
  BatchInstallResult,
  InstallScope,
  SkillWithLinks,
} from "@/types";

export const BROWSER_FIXTURE_AGENTS: AgentWithStatus[] = [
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
    id: "central",
    display_name: "Central Skills",
    category: "central",
    global_skills_dir: "~/.agents/skills/",
    is_detected: true,
    is_builtin: true,
    is_enabled: true,
  },
];

export const BROWSER_FIXTURE_SKILLS: SkillWithLinks[] = [
  {
    id: "fixture-central-skill",
    name: "fixture-central-skill",
    description: "Browser validation fixture for Central and drawer entry flows.",
    file_path: "~/.agents/skills/fixture-central-skill/SKILL.md",
    canonical_path: "~/.agents/skills/fixture-central-skill",
    is_central: true,
    source: "browser-fixture",
    scanned_at: "2026-04-17T00:00:00.000Z",
    created_at: "2026-04-17T00:00:00.000Z",
    updated_at: "2026-04-17T00:00:00.000Z",
    linked_agents: ["claude-code"],
    project_installations: [],
  },
];

// ─── State ────────────────────────────────────────────────────────────────────

interface CentralSkillsState {
  skills: SkillWithLinks[];
  agents: AgentWithStatus[];
  isLoading: boolean;
  isInstalling: boolean;
  /** Agent ID currently being toggled (null = idle). */
  togglingAgentId: string | null;
  error: string | null;

  // Actions
  loadCentralSkills: () => Promise<void>;
  installSkill: (
    skillId: string,
    agentIds: string[],
    method: string,
    scope?: InstallScope
  ) => Promise<BatchInstallResult>;
  togglePlatformLink: (
    skillId: string,
    agentId: string,
    projectPath?: string
  ) => Promise<void>;
}

// ─── Store ────────────────────────────────────────────────────────────────────

export const useCentralSkillsStore = create<CentralSkillsState>((set, get) => ({
  skills: [],
  agents: [],
  isLoading: false,
  isInstalling: false,
  togglingAgentId: null,
  error: null,

  /**
   * Load all Central Skills with per-platform link status, along with the
   * list of all registered agents. Called when navigating to /central.
   */
  loadCentralSkills: async () => {
    set({ isLoading: true, error: null });
    if (!isTauriRuntime()) {
      set({
        skills: BROWSER_FIXTURE_SKILLS,
        agents: BROWSER_FIXTURE_AGENTS,
        isLoading: false,
      });
      return;
    }
    try {
      const [skills, agents] = await Promise.all([
        invoke<SkillWithLinks[]>("get_central_skills"),
        invoke<AgentWithStatus[]>("get_agents"),
      ]);
      set({ skills: skills ?? [], agents: agents ?? [], isLoading: false });
    } catch (err) {
      set({ error: String(err), isLoading: false });
    }
  },

  /**
   * Install a skill to one or more agents. Refreshes the skill list after
   * a successful (or partial) install so link status icons update.
   *
   * `scope` defaults to `{ type: "global" }` for backward compatibility. When
   * the scope is project-level, the project path is forwarded to the backend
   * via `project_path`; for global installs the field is omitted (Tauri
   * deserialises the absent JSON field as `Option::None`).
   */
  installSkill: async (skillId, agentIds, method, scope = { type: "global" }) => {
    set({ isInstalling: true, error: null });
    try {
      const projectPath =
        scope.type === "project" ? scope.project_path : null;
      const result = await invoke<BatchInstallResult>("batch_install_to_agents", {
        skillId,
        agentIds,
        method,
        projectPath,
      });

      // Refresh central skills to get updated link status.
      const skills = await invoke<SkillWithLinks[]>("get_central_skills");
      set({ skills, isInstalling: false });

      return result;
    } catch (err) {
      set({ error: String(err), isInstalling: false });
      throw err;
    }
  },

  /**
   * Toggle a single platform link for a skill.
   *
   * - When `projectPath` is omitted (or empty), the action targets the global
   *   install for the agent: toggles install/uninstall based on whether the
   *   skill is currently linked at the global scope.
   * - When `projectPath` is a non-empty string, the action **uninstalls** the
   *   matching project-scoped install. Project installs are created via the
   *   InstallDialog flow (which already passes a scope), so the icon-level
   *   toggle only needs the precise uninstall path.
   *
   * Refreshes the skill list afterward so `linked_agents` and
   * `project_installations` stay in sync with the backend.
   */
  togglePlatformLink: async (skillId, agentId, projectPath) => {
    set({ togglingAgentId: agentId, error: null });
    try {
      // Treat empty string as "global" so callers can pass the raw
      // `project_path` field from `ProjectInstallation` without normalising it.
      const targetPath =
        projectPath && projectPath.length > 0 ? projectPath : undefined;

      if (targetPath !== undefined) {
        // Project-scoped: precise uninstall of that specific install row.
        await invoke("uninstall_skill_from_agent", {
          skillId,
          agentId,
          projectPath: targetPath,
        });
      } else {
        // Global: toggle install/uninstall based on `linked_agents`.
        const skill = get().skills.find((s) => s.id === skillId);
        const isLinked = skill?.linked_agents.includes(agentId) ?? false;

        if (isLinked) {
          await invoke("uninstall_skill_from_agent", { skillId, agentId });
        } else {
          await invoke("install_skill_to_agent", {
            skillId,
            agentId,
            method: "auto",
          });
        }
      }

      const skills = await invoke<SkillWithLinks[]>("get_central_skills");
      set({ skills, togglingAgentId: null });
    } catch (err) {
      set({ error: String(err), togglingAgentId: null });
      throw err;
    }
  },
}));
