import {
  PackagePlus,
  Check,
  Link2,
  FolderOpen,
  Folder,
  Globe,
  ArrowUpRight,
  Plus,
  ChevronRight,
  X,
  Loader2,
  Lock,
} from "lucide-react";
import { useState, type MouseEventHandler, type Ref } from "react";
import { useTranslation } from "react-i18next";
import { Popover as PopoverPrimitive } from "@base-ui/react/popover";
import { Checkbox } from "@/components/ui/checkbox";
import { InlineConfirmAction } from "@/components/ui/inline-confirm-action";
import { PlatformIcon } from "@/components/platform/PlatformIcon";
import type {
  AgentWithStatus,
  ClaudeSourceKind,
  ProjectInstallation,
} from "@/types";
import { cn } from "@/lib/utils";

// ─── Installation Helper ──────────────────────────────────────────────────────

/**
 * A flattened view of one install row for an agent: empty string means the
 * global install, any other value is the project's absolute path.
 */
interface AgentInstallation {
  project_path: string;
}

/**
 * Combine global (`linked_agents`) and project-scoped (`project_installations`)
 * installs for a single agent into a single ordered list. Global comes first
 * so single-install fast-paths target it predictably.
 */
function collectAgentInstallations(
  agentId: string,
  linkedAgents: string[],
  projectInstallations: ProjectInstallation[]
): AgentInstallation[] {
  const installs: AgentInstallation[] = [];
  if (linkedAgents.includes(agentId)) {
    installs.push({ project_path: "" });
  }
  for (const pi of projectInstallations) {
    if (pi.agent_id === agentId) {
      installs.push({ project_path: pi.project_path });
    }
  }
  return installs;
}

// ─── Platform Toggle Icon (internal) ──────────────────────────────────────────

/**
 * A single platform's icon button on the central skill card.
 *
 * Behaviour by install count:
 * - **0** installs → click invokes the toggle (which adds a global install).
 * - **1** install → click invokes the toggle for that specific install
 *   (global or project), effectively a one-click uninstall.
 * - **≥ 2** installs → click opens a popover listing every location with a
 *   per-row uninstall button. The icon button itself becomes the popover
 *   trigger and does **not** mutate state on its own click.
 *
 * The numeric badge appears whenever there are 2+ installs so users can spot
 * skills with mixed global/project state at a glance.
 */
function PlatformToggleIcon({
  agent,
  skillName,
  installations,
  isToggling,
  onToggle,
}: {
  agent: AgentWithStatus;
  skillName: string;
  installations: AgentInstallation[];
  isToggling: boolean;
  /** `projectPath = ""` targets the global install. */
  onToggle: (projectPath: string) => void;
}) {
  const { t } = useTranslation();
  const installCount = installations.length;
  const isLinked = installCount > 0;
  const hasMultiple = installCount > 1;
  const [popoverOpen, setPopoverOpen] = useState(false);

  const handleSimpleClick = () => {
    if (installCount === 0) {
      // Existing add flow: toggle to global install.
      onToggle("");
      return;
    }
    if (installCount === 1) {
      // Direct uninstall of the single install (global or project).
      onToggle(installations[0].project_path);
      return;
    }
    // Multi-install branch is handled by the popover trigger; this
    // branch should not normally fire because the button is rendered as
    // the popover Trigger when hasMultiple is true.
    setPopoverOpen(true);
  };

  const handleUninstallLocation = (projectPath: string) => {
    onToggle(projectPath);
    // Close the popover preemptively; if the user removes the
    // second-to-last install, the parent will re-render this button as a
    // single-install icon on the next refresh.
    setPopoverOpen(false);
  };

  const buttonClassName = cn(
    "relative p-1 rounded-md transition-colors cursor-pointer",
    isLinked
      ? "text-primary hover:bg-primary/15"
      : "text-muted-foreground/40 hover:bg-muted/60 hover:text-muted-foreground",
    isToggling && "animate-pulse pointer-events-none"
  );
  const ariaLabel = t("central.toggleInstallLabel", {
    platform: agent.display_name,
    skill: skillName,
  });

  const iconBadgeContent = (
    <>
      <PlatformIcon agentId={agent.id} className="size-4 shrink-0" size={16} />
      {hasMultiple && (
        <span
          aria-hidden="true"
          className="absolute -bottom-0.5 -right-0.5 inline-flex size-3 items-center justify-center rounded-full bg-primary text-[8px] font-medium leading-none text-primary-foreground"
        >
          {installCount}
        </span>
      )}
    </>
  );

  if (!hasMultiple) {
    return (
      <button
        className={buttonClassName}
        title={agent.display_name}
        aria-label={ariaLabel}
        disabled={isToggling}
        onClick={handleSimpleClick}
      >
        {iconBadgeContent}
      </button>
    );
  }

  return (
    <PopoverPrimitive.Root open={popoverOpen} onOpenChange={setPopoverOpen}>
      <PopoverPrimitive.Trigger
        className={buttonClassName}
        title={agent.display_name}
        aria-label={ariaLabel}
        disabled={isToggling}
      >
        {iconBadgeContent}
      </PopoverPrimitive.Trigger>
      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Positioner sideOffset={6} align="start">
          <PopoverPrimitive.Popup
            className={cn(
              "z-50 min-w-[16rem] max-w-sm rounded-lg bg-popover p-2 text-popover-foreground shadow-md ring-1 ring-foreground/10 outline-none",
              "data-[starting-style]:animate-in data-[starting-style]:fade-in-0 data-[ending-style]:animate-out data-[ending-style]:fade-out-0 animation-duration-100"
            )}
          >
            <div className="px-2 pt-1 pb-1.5 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
              {t("central.installLocations")}
            </div>
            <ul className="space-y-0.5">
              {installations.map((inst) => {
                const isGlobal = inst.project_path === "";
                const label = isGlobal
                  ? t("central.installLocationGlobal")
                  : inst.project_path;
                return (
                  <li
                    key={inst.project_path || "__global__"}
                    className="flex items-center gap-2 rounded-md px-2 py-1.5 hover:bg-muted/60"
                  >
                    {isGlobal ? (
                      <Globe className="size-3.5 shrink-0 text-muted-foreground" />
                    ) : (
                      <Folder className="size-3.5 shrink-0 text-muted-foreground" />
                    )}
                    <span
                      className="flex-1 truncate text-xs text-foreground"
                      title={label}
                    >
                      {label}
                    </span>
                    <button
                      type="button"
                      className="inline-flex size-6 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive cursor-pointer disabled:opacity-50 disabled:cursor-default"
                      aria-label={t("central.uninstallFromLocation")}
                      title={t("central.uninstallFromLocation")}
                      disabled={isToggling}
                      onClick={() => handleUninstallLocation(inst.project_path)}
                    >
                      <X className="size-3" />
                    </button>
                  </li>
                );
              })}
            </ul>
          </PopoverPrimitive.Popup>
        </PopoverPrimitive.Positioner>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  );
}

// ─── Types ────────────────────────────────────────────────────────────────────

export interface UnifiedSkillCardProps {
  /** Core data — always required. */
  name: string;
  description?: string;
  className?: string;

  /** Click the card itself (platform variant navigates to detail). */
  onClick?: () => void;

  // ── discover variant ──
  checkbox?: { checked: boolean; onChange: () => void };
  isCentral?: boolean;
  platformBadge?: { id: string; name: string };
  projectBadge?: string;

  // ── central variant ──
  platformIcons?: {
    agents: AgentWithStatus[];
    /** Agents with a global install of this skill. */
    linkedAgents: string[];
    /**
     * Project-scoped install rows for this skill. Optional for backward
     * compatibility with legacy callers; defaults to an empty list.
     */
    projectInstallations?: ProjectInstallation[];
    skillId: string;
    /**
     * Toggle handler. `projectPath` is `""` for the global install and a
     * non-empty absolute path for a project-scoped install.
     */
    onToggle: (skillId: string, agentId: string, projectPath: string) => void;
    togglingAgentId: string | null;
  };

  // ── platform variant ──
  sourceType?: "symlink" | "copy" | "native";
  originKind?: ClaudeSourceKind | null;
  isReadOnly?: boolean;

  // ── marketplace variant ──
  isInstalled?: boolean;
  tags?: { key: string; label: string }[];
  publisher?: string;

  // ── actions (pass only the ones relevant to the context) ──
  onDetail?: MouseEventHandler<HTMLButtonElement>;
  onInstallTo?: () => void;
  onInstallToCentral?: () => void;
  onInstallToPlatform?: () => void;
  onUninstallFromPlatform?: () => void;
  uninstallFromLabel?: string;
  onInstall?: () => void;
  onRemove?: () => void;
  isLoading?: boolean;
  detailButtonRef?: Ref<HTMLButtonElement>;
}

// ─── UnifiedSkillCard ─────────────────────────────────────────────────────────

export function UnifiedSkillCard(props: UnifiedSkillCardProps) {
  const { t } = useTranslation();
  const {
    name,
    description,
    className,
    onClick,
    checkbox,
    isCentral,
    platformBadge,
    projectBadge,
    platformIcons,
    sourceType,
    originKind,
    isReadOnly,
    isInstalled,
    tags,
    publisher,
    onDetail,
    onInstallTo,
    onInstallToCentral,
    onInstallToPlatform,
    onUninstallFromPlatform,
    uninstallFromLabel,
    onInstall,
    onRemove,
    isLoading,
    detailButtonRef,
  } = props;

  // Determine variant features
  const hasCheckbox = !!checkbox;
  const hasPlatformIcons = !!platformIcons;
  const hasActions = !!(
    onDetail ||
    onInstallTo ||
    onInstallToCentral ||
    onInstallToPlatform ||
    onUninstallFromPlatform ||
    onInstall ||
    onRemove
  );

  // Split agents by category for platform icons
  const lobsterAgents = platformIcons?.agents.filter((a) => a.id !== "central" && a.category === "lobster") ?? [];
  const codingAgents = platformIcons?.agents.filter((a) => a.id !== "central" && a.category !== "lobster") ?? [];

  // ── Platform variant: clickable card style ──
  if (onClick && !hasActions && !hasCheckbox && !hasPlatformIcons) {
    return (
      <button
        role="button"
        onClick={onClick}
        className={cn(
          "w-full h-full text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-xl",
          className
        )}
        aria-label={t("platform.searchSkillLabel", { name })}
      >
        <div className="h-full flex flex-col rounded-xl bg-card ring-1 ring-border shadow-sm p-3 gap-3 transition-all hover:ring-primary/25 hover:bg-accent/30 cursor-pointer">
          <div className="flex flex-1 items-start justify-between gap-3">
            <div className="min-w-0 flex-1 space-y-1">
              <div className="font-medium text-sm text-foreground truncate">{name}</div>
              {description && (
                <p className="text-xs text-muted-foreground line-clamp-2 leading-relaxed">{description}</p>
              )}
              {sourceType && <SourceIndicator sourceType={sourceType} />}
            </div>
            <ChevronRight className="size-4 text-muted-foreground shrink-0 mt-0.5" />
          </div>
        </div>
      </button>
    );
  }

  // ── Default card style (central, discover, marketplace) ──
  return (
    <div
      className={cn(
        "rounded-xl bg-card ring-1 ring-border shadow-sm p-3 flex flex-col transition-colors",
        checkbox?.checked && "ring-primary/40 bg-primary/5",
        isLoading && "opacity-50",
        className
      )}
    >
      <div className="flex items-start gap-2.5">
        {/* Optional checkbox (discover) */}
        {hasCheckbox && (
          <div className="pt-0.5">
            <Checkbox
              checked={checkbox.checked}
              onCheckedChange={checkbox.onChange}
              aria-label={t("discover.selectSkill")}
            />
          </div>
        )}

        {/* Main content */}
        <div className="flex-1 min-w-0 space-y-1.5">
          {/* Row 1: Name + icon actions */}
          <div className="flex items-center justify-between gap-2">
            {/* Skill name — clickable if onDetail provided */}
            {onDetail ? (
              <button
                ref={detailButtonRef}
                className="font-medium text-sm text-foreground truncate hover:text-primary hover:underline text-left min-w-0 flex-1"
                onClick={onDetail}
                aria-label={t("central.viewDetailsLabel", { name })}
              >
                {name}
              </button>
            ) : (
              <h3 className="text-sm font-medium truncate min-w-0 flex-1">{name}</h3>
            )}

            {/* Icon action buttons */}
            {hasActions && (
              <div className="flex items-center gap-0.5 shrink-0">
                {/* Install To... (central / platform / collection / marketplace) */}
                {onInstallTo && (
                  <button
                    onClick={onInstallTo}
                    disabled={isLoading}
                    title={t("central.installTo")}
                    aria-label={t("central.installLabel", { name })}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-md transition-colors text-muted-foreground hover:bg-primary/10 hover:text-primary disabled:opacity-50 disabled:cursor-default"
                  >
                    <PackagePlus className="size-4" />
                  </button>
                )}

                {/* Install to Central (discover) */}
                {onInstallToCentral && !isCentral && (
                  <button
                    onClick={onInstallToCentral}
                    disabled={isLoading}
                    title={t("discover.installToCentral")}
                    aria-label={t("discover.installToCentral")}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-md transition-colors text-muted-foreground hover:bg-primary/10 hover:text-primary disabled:opacity-50 disabled:cursor-default"
                  >
                    {isLoading ? <Loader2 className="size-4 animate-spin" /> : <ArrowUpRight className="size-4" />}
                  </button>
                )}

                {/* Install to Platform (discover) */}
                {onInstallToPlatform && (
                  <button
                    onClick={onInstallToPlatform}
                    disabled={isLoading}
                    title={t("discover.installToPlatform")}
                    aria-label={t("discover.installToPlatform")}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-md transition-colors text-muted-foreground hover:bg-primary/10 hover:text-primary disabled:opacity-50 disabled:cursor-default"
                  >
                    {isLoading ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />}
                  </button>
                )}

                {onUninstallFromPlatform && (
                  <InlineConfirmAction
                    onConfirm={onUninstallFromPlatform}
                    isLoading={isLoading}
                    idleTitle={uninstallFromLabel ?? t("common.uninstall")}
                    idleAriaLabel={uninstallFromLabel ?? t("common.uninstall")}
                    confirmLabel={t("common.confirmDelete")}
                    icon={<X className="size-4" />}
                  />
                )}

                {/* Marketplace installed indicator (disabled Check icon) */}
                {onInstall && isInstalled && (
                  <button
                    disabled
                    title={t("marketplace.installed")}
                    aria-label={t("marketplace.installed")}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-md text-primary cursor-default"
                  >
                    <Check className="size-4" />
                  </button>
                )}

                {/* Remove (collection) */}
                {onRemove && (
                  <InlineConfirmAction
                    onConfirm={onRemove}
                    isLoading={isLoading}
                    idleTitle={t("collection.removeSkillLabel", { name })}
                    idleAriaLabel={t("collection.removeSkillLabel", { name })}
                    confirmLabel={t("common.confirmDelete")}
                    icon={<X className="size-4" />}
                  />
                )}
              </div>
            )}
          </div>

          {/* Row 2: Description — full width, not compressed by actions */}
          {description && (
            <p className="text-xs text-muted-foreground line-clamp-2 leading-relaxed">{description}</p>
          )}

          {/* Row 3: Info badges */}
          <div className="flex flex-wrap items-center gap-1.5 empty:hidden">
            {originKind && <SourceOriginBadge originKind={originKind} />}
            {isReadOnly && <ReadOnlyBadge />}

            {/* Source indicator (platform) */}
            {sourceType && <SourceIndicator sourceType={sourceType} />}

            {/* "Already in Central" badge */}
            {isCentral && (
              <span className="inline-flex items-center gap-1 text-xs text-muted-foreground bg-muted/50 px-1.5 py-0.5 rounded">
                <Globe className="size-3" />
                {t("discover.alreadyCentral")}
              </span>
            )}

            {/* Platform badge (discover) */}
            {platformBadge && (
              <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                <PlatformIcon agentId={platformBadge.id} className="size-3" />
                {platformBadge.name}
              </span>
            )}

            {/* Project badge (discover) */}
            {projectBadge && (
              <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                <Folder className="size-3" />
                {projectBadge}
              </span>
            )}

            {/* Publisher (marketplace recommended) */}
            {publisher && (
              <span className="text-[10px] text-muted-foreground truncate">{publisher}</span>
            )}

            {/* Tags (marketplace recommended) */}
            {tags && tags.length > 0 && (
              <div className="flex items-center gap-1">
                {tags.slice(0, 2).map((tag) => (
                  <span key={tag.key} className="text-[10px] bg-muted/60 text-muted-foreground px-1.5 py-0.5 rounded">
                    {tag.label}
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* Row 3: Platform toggle icons (central) */}
          {hasPlatformIcons && (lobsterAgents.length > 0 || codingAgents.length > 0) && (
            <div className="space-y-1 mt-auto pt-1">
              {lobsterAgents.length > 0 && (
                <div className="flex items-center gap-1.5">
                  <span className="text-[10px] font-medium text-muted-foreground/70 uppercase tracking-wider w-14 shrink-0">
                    {t("sidebar.categoryLobster")}
                  </span>
                  <div className="flex items-center gap-0.5 flex-wrap">
                    {lobsterAgents.map((agent) => {
                      const installations = collectAgentInstallations(
                        agent.id,
                        platformIcons.linkedAgents,
                        platformIcons.projectInstallations ?? []
                      );
                      return (
                        <PlatformToggleIcon
                          key={agent.id}
                          agent={agent}
                          skillName={name}
                          installations={installations}
                          isToggling={platformIcons.togglingAgentId === agent.id}
                          onToggle={(projectPath) =>
                            platformIcons.onToggle(
                              platformIcons.skillId,
                              agent.id,
                              projectPath
                            )
                          }
                        />
                      );
                    })}
                  </div>
                </div>
              )}
              {codingAgents.length > 0 && (
                <div className="flex items-center gap-1.5">
                  <span className="text-[10px] font-medium text-muted-foreground/70 uppercase tracking-wider w-14 shrink-0">
                    {t("sidebar.categoryCoding")}
                  </span>
                  <div className="flex items-center gap-0.5 flex-wrap">
                    {codingAgents.map((agent) => {
                      const installations = collectAgentInstallations(
                        agent.id,
                        platformIcons.linkedAgents,
                        platformIcons.projectInstallations ?? []
                      );
                      return (
                        <PlatformToggleIcon
                          key={agent.id}
                          agent={agent}
                          skillName={name}
                          installations={installations}
                          isToggling={platformIcons.togglingAgentId === agent.id}
                          onToggle={(projectPath) =>
                            platformIcons.onToggle(
                              platformIcons.skillId,
                              agent.id,
                              projectPath
                            )
                          }
                        />
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ─── Source Indicator (internal) ──────────────────────────────────────────────

function SourceIndicator({ sourceType }: { sourceType: string }) {
  const { t, i18n } = useTranslation();
  const isSymlink = sourceType === "symlink";
  const isNative = sourceType === "native";
  const primaryLabel = isSymlink ? t("platform.sourceCentral") : t("platform.sourceStandalone");
  const secondaryLabel = isSymlink
    ? t("platform.sourceSymlinkLabel")
    : isNative
      ? t("platform.sourceNativeLabel", {
          defaultValue: i18n.language.startsWith("zh") ? "原生" : "native",
        })
      : t("platform.sourceCopyLabel");

  return (
    <div
      className={cn(
        "inline-flex items-center gap-1 text-xs font-medium",
        isSymlink ? "text-primary/80" : "text-muted-foreground"
      )}
    >
      {isSymlink ? <Link2 className="size-3 shrink-0" /> : <FolderOpen className="size-3 shrink-0" />}
      <div className="inline-flex items-center gap-1">
        <span>{primaryLabel}</span>
        <span aria-hidden="true" className="h-px w-3 shrink-0 rounded-full bg-current opacity-40" />
        <span className="sr-only"> - </span>
        <span>{secondaryLabel}</span>
      </div>
    </div>
  );
}

function SourceOriginBadge({ originKind }: { originKind: ClaudeSourceKind }) {
  const { t, i18n } = useTranslation();
  const isPlugin = originKind === "plugin";

  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-medium ring-1",
        isPlugin
          ? "bg-amber-500/10 text-amber-700 ring-amber-500/20 dark:text-amber-300"
          : "bg-sky-500/10 text-sky-700 ring-sky-500/20 dark:text-sky-300"
      )}
    >
      {isPlugin
        ? t("platform.originPlugin", {
            defaultValue: i18n.language.startsWith("zh") ? "插件来源" : "Plugin source",
          })
        : t("platform.originUser", {
            defaultValue: i18n.language.startsWith("zh") ? "用户来源" : "User source",
          })}
    </span>
  );
}

function ReadOnlyBadge() {
  const { t, i18n } = useTranslation();

  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[10px] font-medium text-muted-foreground ring-1 ring-border/70">
      <Lock className="size-3 shrink-0" />
      {t("platform.readOnly", {
        defaultValue: i18n.language.startsWith("zh") ? "只读" : "Read-only",
      })}
    </span>
  );
}
