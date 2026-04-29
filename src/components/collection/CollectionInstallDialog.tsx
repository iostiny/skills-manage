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
import {
  AgentWithStatus,
  CollectionBatchInstallResult,
  InstallScope,
} from "@/types";

// ─── Props ────────────────────────────────────────────────────────────────────

interface CollectionInstallDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  collectionName: string;
  skillCount: number;
  agents: AgentWithStatus[];
  onInstall: (
    agentIds: string[],
    scope: InstallScope
  ) => Promise<CollectionBatchInstallResult>;
}

// Sentinel used by the project selector to mean "let me type a custom path".
// Mirrors InstallDialog so both dialogs share the same UX vocabulary.
const MANUAL_PATH_SENTINEL = "__manual__";

// ─── CollectionInstallDialog ──────────────────────────────────────────────────

export function CollectionInstallDialog({
  open,
  onOpenChange,
  collectionName,
  skillCount,
  agents,
  onInstall,
}: CollectionInstallDialogProps) {
  const { t } = useTranslation();
  const targetAgents = agents.filter((a) => a.id !== "central");

  const [selectedAgentIds, setSelectedAgentIds] = useState<Set<string>>(new Set());
  const [scopeKind, setScopeKind] = useState<"global" | "project">("global");
  // Either an absolute path from the dropdown, MANUAL_PATH_SENTINEL, or "".
  const [projectSelection, setProjectSelection] = useState<string>("");
  // Free-form input shown when projectSelection === MANUAL_PATH_SENTINEL.
  const [manualProjectPath, setManualProjectPath] = useState<string>("");
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<CollectionBatchInstallResult | null>(null);

  // Discovered projects feed the project picker dropdown. Discover store also
  // hydrates this list lazily — calling loadDiscoveredSkills is cheap when the
  // cache is warm.
  const discoveredProjects = useDiscoverStore((s) => s.discoveredProjects);
  const loadDiscoveredSkills = useDiscoverStore((s) => s.loadDiscoveredSkills);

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

  // Reset when dialog opens.
  useEffect(() => {
    if (open) {
      // Default: select all detected agents — collections are batch deploys
      // and the user normally wants to fan out to every supported platform.
      const initial = new Set<string>(
        targetAgents.filter((a) => a.is_detected).map((a) => a.id)
      );
      setSelectedAgentIds(initial);
      setScopeKind("global");
      setProjectSelection("");
      setManualProjectPath("");
      setError(null);
      setResult(null);
      void loadDiscoveredSkills();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // When the user flips to project scope, auto-pick the first known project so
  // the confirm button isn't immediately disabled.
  useEffect(() => {
    if (scopeKind !== "project") return;
    if (
      projectSelection === "" &&
      knownProjects.length > 0 &&
      manualProjectPath === ""
    ) {
      setProjectSelection(knownProjects[0].project_path);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scopeKind, knownProjects.length]);

  // Resolve the effective project path. Returns null when scope is "project"
  // but the user hasn't supplied a path yet (used to disable confirm).
  function resolveProjectPath(): string | null {
    if (scopeKind !== "project") return null;
    if (projectSelection === MANUAL_PATH_SENTINEL) {
      const trimmed = manualProjectPath.trim();
      return trimmed === "" ? null : trimmed;
    }
    return projectSelection === "" ? null : projectSelection;
  }

  function handleToggle(agentId: string, checked: boolean) {
    setSelectedAgentIds((prev) => {
      const next = new Set(prev);
      if (checked) next.add(agentId);
      else next.delete(agentId);
      return next;
    });
  }

  async function handleInstall() {
    const agentIds = Array.from(selectedAgentIds);
    if (agentIds.length === 0) {
      setError(t("batchInstall.selectPlatform"));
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
      const installResult = await onInstall(agentIds, scope);
      setResult(installResult);
      if (installResult.failed.length === 0) {
        // All succeeded — close dialog.
        onOpenChange(false);
      }
    } catch (err) {
      setError(String(err));
    } finally {
      setIsLoading(false);
    }
  }

  const projectPathMissing =
    scopeKind === "project" && resolveProjectPath() === null;
  const confirmDisabled =
    isLoading || selectedAgentIds.size === 0 || projectPathMissing;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{t("batchInstall.title", { name: collectionName })}</DialogTitle>
          <DialogClose />
        </DialogHeader>

        <DialogBody className="space-y-5">
          <DialogDescription>
            {t("batchInstall.desc", { count: skillCount })}
          </DialogDescription>

          {/* Platform checkboxes */}
          <div className="grid grid-cols-2 gap-x-4 gap-y-2" role="group" aria-label={t("batchInstall.selectPlatforms")}>
            {targetAgents.length === 0 ? (
              <p className="col-span-2 text-sm text-muted-foreground">
                {t("batchInstall.noPlatforms")}
              </p>
            ) : (
              targetAgents.map((agent) => {
                const isChecked = selectedAgentIds.has(agent.id);
                return (
                  <div key={agent.id} className="flex items-center gap-2">
                    <Checkbox
                      checked={isChecked}
                      onCheckedChange={(checked) =>
                        handleToggle(agent.id, !!checked)
                      }
                      aria-label={agent.display_name}
                    />
                    <span
                      className="text-sm text-foreground flex-1 cursor-pointer select-none truncate"
                      onClick={() => handleToggle(agent.id, !isChecked)}
                    >
                      {agent.display_name}
                    </span>
                    {!agent.is_detected && (
                      <span className="text-xs text-muted-foreground shrink-0">
                        {t("batchInstall.notDetected")}
                      </span>
                    )}
                  </div>
                );
              })
            )}
          </div>

          {/* Install location selector — same UX as InstallDialog. */}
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

          {/* Result summary if partial failure */}
          {result && result.failed.length > 0 && (
            <div className="space-y-1">
              <p className="text-xs text-amber-600 dark:text-amber-400 font-medium">
                {t("batchInstall.succeeded", {
                  succeeded: result.succeeded.length,
                  failed: result.failed.length,
                })}
              </p>
              <ul className="text-xs text-muted-foreground space-y-0.5">
                {result.failed.map((f) => (
                  <li key={f.agent_id} className="text-destructive">
                    {f.agent_id}: {f.error}
                  </li>
                ))}
              </ul>
              <Button
                variant="outline"
                size="sm"
                onClick={() => onOpenChange(false)}
                className="mt-2"
              >
                {t("batchInstall.close")}
              </Button>
            </div>
          )}

          {error && (
            <p className="text-xs text-destructive" role="alert">
              {error}
            </p>
          )}
        </DialogBody>

        {!result && (
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={isLoading}
            >
              {t("batchInstall.cancel")}
            </Button>
            <Button
              onClick={handleInstall}
              disabled={confirmDisabled}
            >
              {isLoading ? (
                <>
                  <Loader2 className="size-3.5 animate-spin" />
                  {t("batchInstall.installing")}
                </>
              ) : (
                t("batchInstall.install", { count: selectedAgentIds.size })
              )}
            </Button>
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  );
}
