import { useState, useEffect, useMemo } from "react";
import { Loader2 } from "lucide-react";
import { useTranslation } from "react-i18next";

import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogBody,
  DialogFooter,
  DialogClose,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { RadioGroup, RadioItem } from "@/components/ui/radio-group";
import { useDiscoverStore } from "@/stores/discoverStore";
import { AgentWithStatus, InstallScope, SkillWithLinks } from "@/types";

// ─── Types ────────────────────────────────────────────────────────────────────

export type InstallMethod = "symlink" | "copy";

interface InstallDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  skill: SkillWithLinks | null;
  /** All agents (the 'central' agent will be filtered out). */
  agents: AgentWithStatus[];
  onInstall: (
    skillId: string,
    agentIds: string[],
    method: InstallMethod,
    scope: InstallScope
  ) => Promise<void>;
  /**
   * Whether to show the project-scope install option. Required for the central
   * library; not appropriate for views that are already inside a project (e.g.
   * Discover), where it would let users install a skill from project A into
   * project B by mistake. Defaults to `true`.
   */
  allowProjectScope?: boolean;
  /**
   * Whether to allow confirming with zero platforms selected. Used by the
   * Discover "install to central" flow, where the user may either pick
   * platforms to install to alongside centralization, or pick none and just
   * centralize. Defaults to `false` (at least one platform required).
   */
  allowEmptyAgents?: boolean;
}

// Sentinel value that means "the user wants to type a custom project path"
// in the project selector dropdown. Using a value that can never collide with
// a real absolute path lets us distinguish "manual entry" from "selected a
// known project."
const MANUAL_PATH_SENTINEL = "__manual__";

// ─── InstallDialog ────────────────────────────────────────────────────────────

export function InstallDialog({
  open,
  onOpenChange,
  skill,
  agents,
  onInstall,
  allowProjectScope = true,
  allowEmptyAgents = false,
}: InstallDialogProps) {
  const { t } = useTranslation();
  // Only show non-central agents in the install dialog.
  const targetAgents = agents.filter((a) => a.id !== "central");

  // Track which agents are selected for installation.
  const [selectedAgentIds, setSelectedAgentIds] = useState<Set<string>>(
    new Set()
  );
  const [installMethod, setInstallMethod] = useState<InstallMethod>("symlink");
  const [scopeKind, setScopeKind] = useState<"global" | "project">("global");
  // The project path the user picked from the dropdown (or
  // `MANUAL_PATH_SENTINEL` to switch to free-form input).
  const [projectSelection, setProjectSelection] = useState<string>("");
  // Free-form path input (used when `projectSelection === MANUAL_PATH_SENTINEL`).
  const [manualProjectPath, setManualProjectPath] = useState<string>("");
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Pull the discovered project list from discoverStore so we don't have to
  // re-invoke the IPC ourselves. The Discover page populates this on first
  // visit; if the user opens InstallDialog without ever visiting Discover the
  // list is simply empty and they fall back to manual entry.
  const discoveredProjects = useDiscoverStore((s) => s.discoveredProjects);
  const loadDiscoveredSkills = useDiscoverStore((s) => s.loadDiscoveredSkills);

  // De-duplicate by `project_path`, sort by display name. Memoized so the
  // dropdown doesn't re-render unnecessarily.
  const knownProjects = useMemo(() => {
    const seen = new Set<string>();
    const list: { project_path: string; project_name: string }[] = [];
    for (const proj of discoveredProjects) {
      if (seen.has(proj.project_path)) continue;
      seen.add(proj.project_path);
      list.push({
        project_path: proj.project_path,
        project_name: proj.project_name,
      });
    }
    list.sort((a, b) =>
      a.project_name.localeCompare(b.project_name, undefined, {
        sensitivity: "base",
      })
    );
    return list;
  }, [discoveredProjects]);

  // Load discovered projects once when the dialog opens (cheap if cached).
  useEffect(() => {
    if (open) {
      void loadDiscoveredSkills();
    }
  }, [open, loadDiscoveredSkills]);

  // When the dialog opens for a skill, pre-select currently linked agents
  // (only meaningful for global scope — project installs have no
  // pre-existing state to default to).
  useEffect(() => {
    if (open && skill) {
      const initialSelection = new Set<string>(
        targetAgents
          .filter((a) => skill.linked_agents.includes(a.id))
          .map((a) => a.id)
      );
      setSelectedAgentIds(initialSelection);
      setInstallMethod("symlink");
      setScopeKind("global");
      setProjectSelection("");
      setManualProjectPath("");
      setError(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, skill?.id]);

  // When switching to project scope, prefer auto-selecting the first known
  // project so the confirm button isn't immediately disabled. When switching
  // back to global scope, restore the linked-agent default selection so the
  // dialog reflects current state again.
  useEffect(() => {
    if (!skill) return;
    if (scopeKind === "project") {
      if (
        projectSelection === "" &&
        knownProjects.length > 0 &&
        manualProjectPath === ""
      ) {
        setProjectSelection(knownProjects[0].project_path);
      }
      // For project scope, start with an empty selection so the user makes
      // an explicit choice (project installs have no historical state to
      // pre-fill from).
      setSelectedAgentIds(new Set());
    } else {
      // Global scope: re-apply the linked-agents default.
      setSelectedAgentIds(
        new Set(
          targetAgents
            .filter((a) => skill.linked_agents.includes(a.id))
            .map((a) => a.id)
        )
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scopeKind, skill?.id, knownProjects.length]);

  // Resolve the effective project path for the current selection. Returns
  // `null` when scope is project-level but the user hasn't supplied a path.
  function resolveProjectPath(): string | null {
    if (scopeKind !== "project") return null;
    if (projectSelection === MANUAL_PATH_SENTINEL) {
      const trimmed = manualProjectPath.trim();
      return trimmed === "" ? null : trimmed;
    }
    return projectSelection === "" ? null : projectSelection;
  }

  function handleCheckboxChange(agentId: string, checked: boolean) {
    setSelectedAgentIds((prev) => {
      const next = new Set(prev);
      if (checked) {
        next.add(agentId);
      } else {
        next.delete(agentId);
      }
      return next;
    });
  }

  async function handleConfirm() {
    if (!skill) return;

    const agentIds = Array.from(selectedAgentIds);
    if (agentIds.length === 0 && !allowEmptyAgents) {
      setError(t("installDialog.selectPlatform"));
      return;
    }

    let scope: InstallScope;
    if (scopeKind === "global") {
      scope = { type: "global" };
    } else {
      const projectPath = resolveProjectPath();
      if (!projectPath) {
        setError(t("installDialog.projectPathRequired"));
        return;
      }
      scope = { type: "project", project_path: projectPath };
    }

    setIsLoading(true);
    setError(null);
    try {
      await onInstall(skill.id, agentIds, installMethod, scope);
      onOpenChange(false);
    } catch (err) {
      setError(String(err));
    } finally {
      setIsLoading(false);
    }
  }

  if (!skill) return null;

  const projectPathMissing =
    scopeKind === "project" && resolveProjectPath() === null;
  const confirmDisabled =
    isLoading ||
    (!allowEmptyAgents && selectedAgentIds.size === 0) ||
    projectPathMissing;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{t("installDialog.title", { name: skill.name })}</DialogTitle>
          <DialogClose />
        </DialogHeader>

        <DialogBody className="space-y-5">
          <DialogDescription>
            {allowEmptyAgents
              ? t("installDialog.choosePlatformsOptional")
              : t("installDialog.choosePlatforms")}
          </DialogDescription>

          {/* Platform checkboxes */}
          <div
            className="grid grid-cols-2 gap-x-4 gap-y-2"
            role="group"
            aria-label={t("installDialog.selectPlatforms")}
          >
            {targetAgents.length === 0 ? (
              <p className="col-span-2 text-sm text-muted-foreground">
                {t("installDialog.noPlatforms")}
              </p>
            ) : (
              targetAgents.map((agent) => {
                // Only show the "already linked" hint for global scope —
                // project scope has its own per-project state.
                const isLinked =
                  scopeKind === "global" &&
                  skill.linked_agents.includes(agent.id);
                const isChecked = selectedAgentIds.has(agent.id);

                return (
                  <div key={agent.id} className="flex items-center gap-2">
                    <Checkbox
                      checked={isChecked}
                      onCheckedChange={(checked) =>
                        handleCheckboxChange(agent.id, !!checked)
                      }
                      aria-label={agent.display_name}
                    />
                    <span
                      className="text-sm text-foreground flex-1 cursor-pointer select-none truncate"
                      onClick={() =>
                        handleCheckboxChange(agent.id, !isChecked)
                      }
                    >
                      {agent.display_name}
                    </span>
                    {isLinked && (
                      <span className="text-xs text-primary shrink-0">
                        {t("installDialog.alreadyLinked")}
                      </span>
                    )}
                    {!agent.is_detected && (
                      <span className="text-xs text-muted-foreground shrink-0">
                        {t("installDialog.notDetected")}
                      </span>
                    )}
                  </div>
                );
              })
            )}
          </div>

          {/* Install location selector — only shown when allowed */}
          {allowProjectScope && (
          <div className="space-y-2">
            <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
              {t("installDialog.installScope")}
            </p>
            <RadioGroup
              value={scopeKind}
              onValueChange={(v) => setScopeKind(v as "global" | "project")}
            >
              <label className="flex items-center gap-2.5 cursor-pointer">
                <RadioItem value="global" aria-label={t("installDialog.installScopeGlobal")} />
                <span className="text-sm">{t("installDialog.installScopeGlobal")}</span>
                <span className="text-xs text-muted-foreground">
                  {t("installDialog.installScopeGlobalDesc")}
                </span>
              </label>
              <label className="flex items-center gap-2.5 cursor-pointer">
                <RadioItem value="project" aria-label={t("installDialog.installScopeProject")} />
                <span className="text-sm">{t("installDialog.installScopeProject")}</span>
                <span className="text-xs text-muted-foreground">
                  {t("installDialog.installScopeProjectDesc")}
                </span>
              </label>
            </RadioGroup>

            {scopeKind === "project" && (
              <div className="space-y-2 pl-6 pt-1">
                <label className="block text-xs text-muted-foreground">
                  {t("installDialog.projectPath")}
                </label>
                <select
                  className="w-full rounded-md border border-input bg-background px-2.5 py-1.5 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  value={projectSelection}
                  onChange={(e) => setProjectSelection(e.target.value)}
                  aria-label={t("installDialog.projectPath")}
                >
                  {knownProjects.length === 0 && (
                    <option value="" disabled>
                      {t("installDialog.projectPathNoKnownProjects")}
                    </option>
                  )}
                  {knownProjects.map((p) => (
                    <option key={p.project_path} value={p.project_path}>
                      {p.project_name} — {p.project_path}
                    </option>
                  ))}
                  <option value={MANUAL_PATH_SENTINEL}>
                    {t("installDialog.projectPathManualOption")}
                  </option>
                </select>

                {projectSelection === MANUAL_PATH_SENTINEL && (
                  <Input
                    type="text"
                    value={manualProjectPath}
                    onChange={(e) => setManualProjectPath(e.target.value)}
                    placeholder={t("installDialog.projectPathPlaceholder")}
                    aria-label={t("installDialog.projectPath")}
                  />
                )}
              </div>
            )}
          </div>
          )}

          {/* Install method selector */}
          <div className="space-y-2">
            <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
              {t("installDialog.installMethod")}
            </p>
            <RadioGroup
              value={installMethod}
              onValueChange={(v) => setInstallMethod(v as InstallMethod)}
            >
              <label className="flex items-center gap-2.5 cursor-pointer">
                <RadioItem value="symlink" />
                <span className="text-sm">{t("installDialog.symlink")}</span>
                <span className="text-xs text-muted-foreground">
                  {t("installDialog.symlinkDesc")}
                </span>
              </label>
              <label className="flex items-center gap-2.5 cursor-pointer">
                <RadioItem value="copy" />
                <span className="text-sm">{t("installDialog.copy")}</span>
                <span className="text-xs text-muted-foreground">
                  {t("installDialog.copyDesc")}
                </span>
              </label>
            </RadioGroup>
          </div>

          {/* Error message */}
          {error && (
            <p className="text-xs text-destructive" role="alert">
              {error}
            </p>
          )}
        </DialogBody>

        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={isLoading}
          >
            {t("installDialog.cancel")}
          </Button>
          <Button onClick={handleConfirm} disabled={confirmDisabled}>
            {isLoading ? (
              <>
                <Loader2 className="size-3.5 animate-spin" />
                {t("installDialog.installing")}
              </>
            ) : (
              t("installDialog.confirmInstall", { count: selectedAgentIds.size })
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
