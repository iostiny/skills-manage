//! Install scope abstraction shared by `linker.rs`.
//!
//! An [`InstallScope`] selects whether a skill is materialised at the user's
//! global agent directory (default behaviour) or inside a specific project's
//! per-agent skills directory.
//!
//! PR-1 introduces this module without changing any externally-visible Tauri
//! command behaviour: callers in this PR always pass `&InstallScope::Global`,
//! so the install/uninstall pipeline behaves exactly as before. Subsequent
//! PRs wire project scope through to the IPC surface.

use std::path::{Path, PathBuf};

use crate::db::Agent;
use crate::path_utils::resolve_home_dir;

/// Where a skill should be materialised.
#[derive(Debug, Clone)]
pub enum InstallScope {
    /// User-level install (e.g. `~/.claude/skills/<skill>`). The path comes
    /// directly from the agent's `global_skills_dir`.
    Global,
    /// Project-level install rooted at the given absolute project path.
    /// The agent-relative subdirectory is derived from
    /// `agent.global_skills_dir` (which must live under `$HOME`).
    Project(String),
}

impl InstallScope {
    /// Stable string key written to the `skill_installations.project_path`
    /// column. Empty for [`InstallScope::Global`].
    pub fn project_path_key(&self) -> &str {
        match self {
            Self::Global => "",
            Self::Project(p) => p.as_str(),
        }
    }
}

/// Compute the on-disk skills directory for `(agent, scope)`.
///
/// * `Global`  → `agent.global_skills_dir` verbatim.
/// * `Project` → `<project_path>/<agent.global_skills_dir relative to $HOME>`.
///
/// For the project case the agent's `global_skills_dir` MUST live below the
/// current home directory; otherwise we cannot derive a meaningful per-project
/// subpath and the operation is rejected so the caller can surface a clear
/// error to the user (typical fix: edit the agent and use a `~/`-prefixed
/// path such as `~/.claude/skills`).
pub fn resolve_target_dir(agent: &Agent, scope: &InstallScope) -> Result<PathBuf, String> {
    match scope {
        InstallScope::Global => Ok(PathBuf::from(&agent.global_skills_dir)),
        InstallScope::Project(project_path) => {
            let home = resolve_home_dir();
            let global = Path::new(&agent.global_skills_dir);
            let rel = global.strip_prefix(&home).map_err(|_| {
                format!(
                    "Agent '{}' global_skills_dir '{}' is not under home directory '{}'; \
                     project-scope install requires a home-relative path. \
                     Edit the agent and use a path like '~/.claude/skills'.",
                    agent.id,
                    agent.global_skills_dir,
                    home.display()
                )
            })?;
            Ok(Path::new(project_path).join(rel))
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn make_agent(id: &str, global_skills_dir: &str) -> Agent {
        Agent {
            id: id.to_string(),
            display_name: id.to_string(),
            category: "coding".to_string(),
            global_skills_dir: global_skills_dir.to_string(),
            project_skills_dir: None,
            icon_name: None,
            is_detected: false,
            is_builtin: false,
            is_enabled: true,
        }
    }

    #[test]
    fn project_path_key_is_empty_for_global() {
        assert_eq!(InstallScope::Global.project_path_key(), "");
    }

    #[test]
    fn project_path_key_returns_path_for_project() {
        let scope = InstallScope::Project("/tmp/proj".to_string());
        assert_eq!(scope.project_path_key(), "/tmp/proj");
    }

    #[test]
    fn resolve_target_dir_global_returns_agent_dir() {
        let agent = make_agent("claude-code", "/home/alice/.claude/skills");
        let resolved = resolve_target_dir(&agent, &InstallScope::Global).unwrap();
        assert_eq!(resolved, PathBuf::from("/home/alice/.claude/skills"));
    }

    #[test]
    fn resolve_target_dir_project_joins_relative_subpath() {
        // Hold the shared HOME lock so we don't race other tests that mutate
        // $HOME (e.g. linker / collections project-scope integration tests).
        let _home = test_support::HomeOverride::new(Path::new("/home/alice"));

        let agent = make_agent("claude-code", "/home/alice/.claude/skills");
        let scope = InstallScope::Project("/repo/foo".to_string());
        let resolved = resolve_target_dir(&agent, &scope).unwrap();

        assert_eq!(resolved, PathBuf::from("/repo/foo/.claude/skills"));
    }

    #[test]
    fn resolve_target_dir_project_rejects_non_home_agent_path() {
        let _home = test_support::HomeOverride::new(Path::new("/home/alice"));

        let agent = make_agent("custom", "/opt/agent/skills");
        let scope = InstallScope::Project("/repo/foo".to_string());
        let result = resolve_target_dir(&agent, &scope);

        assert!(result.is_err(), "expected error when agent path not under HOME");
        let err = result.unwrap_err();
        assert!(
            err.contains("not under home directory"),
            "unexpected error message: {err}"
        );
    }
}
