from __future__ import annotations

import re
import subprocess
from dataclasses import dataclass, field
from pathlib import Path

from app.analysis.scanner import (
    InvalidRepositoryPathError,
    validate_repository_root,
)

_HUNK_HEADER_RE = re.compile(r"^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@")
# Reject whitespace, control chars, glob/shell metacharacters, range syntax (..), and reflog (@{),
# while safely permitting standard Git revision syntax such as HEAD~1, HEAD^, tags, and branch names.
_UNSAFE_REF_RE = re.compile(r"[\s\x00-\x1f\x7f:?*\[\\]|\.\.|@\{")
_GIT_SUBPROCESS_TIMEOUT_SECONDS = 30


class GitAnalysisError(Exception):
    """Base exception for Git repository analysis errors."""


class NotAGitRepositoryError(GitAnalysisError):
    """Raised when the target directory is not inside a valid Git repository."""


class InvalidGitReferenceError(GitAnalysisError):
    """Raised when a supplied Git commit or reference is invalid or unsafe."""


@dataclass(frozen=True)
class GitMetadata:
    """Metadata describing the Git repository and compared revisions."""

    is_git_repository: bool
    current_branch: str | None
    head_commit: str | None
    has_commits: bool
    mode: str  # "working_tree" | "ref_range"
    baseline_ref: str | None
    target_ref: str | None


@dataclass(frozen=True)
class ChangedLineRange:
    """Line range reported by a unified Git diff hunk."""

    old_start: int
    old_count: int
    new_start: int
    new_count: int


@dataclass(frozen=True)
class GitChangedFile:
    """Structured Git change information for a single file."""

    relative_path: str
    previous_path: str | None
    change_type: str  # "added" | "modified" | "deleted" | "renamed"
    is_python: bool
    changed_line_ranges: list[ChangedLineRange] = field(default_factory=list)
    old_content: str | None = None
    new_content: str | None = None


@dataclass(frozen=True)
class GitDiffResult:
    """Complete structured output from Git diff extraction."""

    git_info: GitMetadata
    changed_files: list[GitChangedFile] = field(default_factory=list)
    warnings: list[str] = field(default_factory=list)


def _run_git(repo_root: Path, args: list[str]) -> subprocess.CompletedProcess[str]:
    """Execute a git command safely without invoking a shell."""
    try:
        return subprocess.run(
            ["git", *args],
            cwd=str(repo_root),
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            shell=False,
            check=False,
            timeout=_GIT_SUBPROCESS_TIMEOUT_SECONDS,
        )
    except subprocess.TimeoutExpired as exc:
        raise GitAnalysisError(
            f"Git command timed out after {_GIT_SUBPROCESS_TIMEOUT_SECONDS}s."
        ) from exc
    except FileNotFoundError as exc:
        raise GitAnalysisError("Git executable was not found on PATH.") from exc
    except OSError as exc:
        raise GitAnalysisError(f"Failed to execute Git command: {exc}") from exc


def validate_git_ref_format(ref: str) -> str:
    """Validate that a Git reference string is syntactically safe before passing to git."""
    cleaned = ref.strip()
    if not cleaned:
        raise InvalidGitReferenceError("Git reference must not be empty.")
    if cleaned.startswith("-"):
        raise InvalidGitReferenceError(f"Invalid Git reference: {cleaned!r}")
    if _UNSAFE_REF_RE.search(cleaned):
        raise InvalidGitReferenceError(f"Invalid characters in Git reference: {cleaned!r}")
    return cleaned


def _resolve_commit_sha(repo_root: Path, ref: str) -> str:
    """Verify that a Git reference resolves to an existing commit."""
    safe_ref = validate_git_ref_format(ref)
    proc = _run_git(repo_root, ["rev-parse", "--verify", "--end-of-options", f"{safe_ref}^{{commit}}"])
    if proc.returncode != 0:
        raise InvalidGitReferenceError(f"Git reference could not be resolved: {safe_ref}")
    return proc.stdout.strip()


def _parse_hunk_ranges(diff_text: str) -> list[ChangedLineRange]:
    """Parse unified diff (`-U0`) hunk headers into structured line ranges."""
    ranges: list[ChangedLineRange] = []
    for line in diff_text.splitlines():
        match = _HUNK_HEADER_RE.match(line)
        if not match:
            continue
        old_start = int(match.group(1))
        old_count = int(match.group(2)) if match.group(2) is not None else 1
        new_start = int(match.group(3))
        new_count = int(match.group(4)) if match.group(4) is not None else 1
        ranges.append(
            ChangedLineRange(
                old_start=old_start,
                old_count=old_count,
                new_start=new_start,
                new_count=new_count,
            )
        )
    return ranges


def _read_git_blob(repo_root: Path, commit_sha: str, posix_path: str) -> str | None:
    """Read a file's contents at a specific commit without touching the working tree."""
    proc = _run_git(repo_root, ["show", f"{commit_sha}:{posix_path}"])
    if proc.returncode != 0:
        return None
    return proc.stdout


def _read_working_tree_file(repo_root: Path, posix_path: str) -> str | None:
    """Safely read a file from the working tree inside repo_root."""
    candidate = repo_root / Path(posix_path)
    try:
        resolved = candidate.resolve(strict=True)
    except OSError:
        return None
    if not resolved.is_relative_to(repo_root) or not resolved.is_file():
        return None
    try:
        return resolved.read_text(encoding="utf-8", errors="replace")
    except OSError:
        return None


def _map_status_code(status_code: str) -> str:
    if status_code.startswith("R"):
        return "renamed"
    if status_code.startswith("A"):
        return "added"
    if status_code.startswith("D"):
        return "deleted"
    return "modified"


def _parse_name_status_lines(output: str) -> list[tuple[str, str, str | None]]:
    """Parse `git diff -M --name-status` output into (change_type, new_path, old_path)."""
    entries: list[tuple[str, str, str | None]] = []
    for raw_line in output.splitlines():
        line = raw_line.strip()
        if not line:
            continue
        parts = line.split("\t")
        if len(parts) < 2:
            continue
        status_code = parts[0]
        change_type = _map_status_code(status_code)
        if change_type == "renamed" and len(parts) >= 3:
            old_path = parts[1].replace("\\", "/")
            new_path = parts[2].replace("\\", "/")
            entries.append((change_type, new_path, old_path))
        else:
            file_path = parts[1].replace("\\", "/")
            entries.append((change_type, file_path, None))
    return entries


def extract_git_diff(
    raw_path: str,
    base_ref: str | None = None,
    target_ref: str | None = None,
) -> GitDiffResult:
    """Inspect a Git repository and extract structured diff details."""
    repo_root = validate_repository_root(raw_path)

    # Confirm the supplied path is inside a Git work tree.
    check_proc = _run_git(repo_root, ["rev-parse", "--is-inside-work-tree"])
    if check_proc.returncode != 0 or check_proc.stdout.strip().lower() != "true":
        raise NotAGitRepositoryError(f"Directory is not a valid Git repository: {repo_root}")

    # Resolve the Git top-level directory and ensure it matches repo_root (or is an ancestor).
    toplevel_proc = _run_git(repo_root, ["rev-parse", "--show-toplevel"])
    if toplevel_proc.returncode != 0:
        raise NotAGitRepositoryError(f"Unable to determine Git repository root for: {repo_root}")
    git_toplevel = Path(toplevel_proc.stdout.strip()).resolve(strict=False)

    # Compute relative prefix if user pointed at a subdirectory inside a larger Git repo.
    try:
        sub_prefix = repo_root.relative_to(git_toplevel).as_posix()
        if sub_prefix == ".":
            sub_prefix = ""
    except ValueError as exc:
        raise InvalidRepositoryPathError(f"Path is outside Git repository root: {repo_root}") from exc

    # Read current branch and HEAD commit (gracefully handle empty repo with no commits).
    branch_proc = _run_git(git_toplevel, ["symbolic-ref", "--short", "HEAD"])
    current_branch = branch_proc.stdout.strip() if branch_proc.returncode == 0 else None

    head_proc = _run_git(git_toplevel, ["rev-parse", "--verify", "HEAD^{commit}"])
    has_commits = head_proc.returncode == 0
    head_commit = head_proc.stdout.strip() if has_commits else None

    warnings: list[str] = []
    changed_files: list[GitChangedFile] = []

    def strip_prefix(git_rel_path: str) -> str | None:
        if not sub_prefix:
            return git_rel_path
        prefix_slash = f"{sub_prefix}/"
        if git_rel_path.startswith(prefix_slash):
            return git_rel_path[len(prefix_slash) :]
        return None

    # Mode 1: Explicit commit/reference range comparison.
    if base_ref or target_ref:
        if not has_commits:
            raise InvalidGitReferenceError(
                "Repository has no commits yet; cannot compare Git references."
            )
        effective_base_label = (base_ref or "HEAD").strip()
        effective_target_label = (target_ref or "HEAD").strip()
        base_sha = _resolve_commit_sha(git_toplevel, effective_base_label)
        target_sha = _resolve_commit_sha(git_toplevel, effective_target_label)

        diff_args = ["diff", "-M", "--name-status", base_sha, target_sha]
        if sub_prefix:
            diff_args.extend(["--", sub_prefix])

        name_status_proc = _run_git(git_toplevel, diff_args)
        if name_status_proc.returncode != 0:
            raise GitAnalysisError(
                f"Git diff failed: {name_status_proc.stderr.strip() or 'unknown error'}"
            )

        for change_type, git_new_path, git_old_path in _parse_name_status_lines(
            name_status_proc.stdout
        ):
            rel_path = strip_prefix(git_new_path)
            if rel_path is None:
                continue
            prev_rel_path = strip_prefix(git_old_path) if git_old_path else None
            is_python = rel_path.lower().endswith(".py") or (
                prev_rel_path is not None and prev_rel_path.lower().endswith(".py")
            )

            hunk_ranges: list[ChangedLineRange] = []
            old_content: str | None = None
            new_content: str | None = None

            if is_python:
                hunk_proc = _run_git(
                    git_toplevel,
                    [
                        "diff",
                        "-U0",
                        "-M",
                        base_sha,
                        target_sha,
                        "--",
                        *(
                            [git_old_path, git_new_path]
                            if git_old_path
                            else [git_new_path]
                        ),
                    ],
                )
                if hunk_proc.returncode == 0:
                    hunk_ranges = _parse_hunk_ranges(hunk_proc.stdout)

                if change_type in {"modified", "deleted", "renamed"}:
                    old_content = _read_git_blob(
                        git_toplevel, base_sha, git_old_path or git_new_path
                    )
                if change_type in {"added", "modified", "renamed"}:
                    new_content = _read_git_blob(git_toplevel, target_sha, git_new_path)

            changed_files.append(
                GitChangedFile(
                    relative_path=rel_path,
                    previous_path=prev_rel_path,
                    change_type=change_type,
                    is_python=is_python,
                    changed_line_ranges=hunk_ranges,
                    old_content=old_content,
                    new_content=new_content,
                )
            )

        changed_files.sort(key=lambda item: item.relative_path)
        return GitDiffResult(
            git_info=GitMetadata(
                is_git_repository=True,
                current_branch=current_branch,
                head_commit=head_commit,
                has_commits=True,
                mode="ref_range",
                baseline_ref=effective_base_label,
                target_ref=effective_target_label,
            ),
            changed_files=changed_files,
            warnings=warnings,
        )

    # Mode 2: Working tree against HEAD.
    seen_paths: set[str] = set()

    if has_commits and head_commit:
        diff_args = ["diff", "-M", "--name-status", head_commit]
        if sub_prefix:
            diff_args.extend(["--", sub_prefix])

        name_status_proc = _run_git(git_toplevel, diff_args)
        if name_status_proc.returncode != 0:
            raise GitAnalysisError(
                f"Git diff against HEAD failed: {name_status_proc.stderr.strip() or 'unknown error'}"
            )

        for change_type, git_new_path, git_old_path in _parse_name_status_lines(
            name_status_proc.stdout
        ):
            rel_path = strip_prefix(git_new_path)
            if rel_path is None:
                continue
            prev_rel_path = strip_prefix(git_old_path) if git_old_path else None
            seen_paths.add(rel_path)

            is_python = rel_path.lower().endswith(".py") or (
                prev_rel_path is not None and prev_rel_path.lower().endswith(".py")
            )

            hunk_ranges = []
            old_content = None
            new_content = None

            if is_python:
                hunk_proc = _run_git(
                    git_toplevel,
                    [
                        "diff",
                        "-U0",
                        "-M",
                        head_commit,
                        "--",
                        *(
                            [git_old_path, git_new_path]
                            if git_old_path
                            else [git_new_path]
                        ),
                    ],
                )
                if hunk_proc.returncode == 0:
                    hunk_ranges = _parse_hunk_ranges(hunk_proc.stdout)

                if change_type in {"modified", "deleted", "renamed"}:
                    old_content = _read_git_blob(
                        git_toplevel, head_commit, git_old_path or git_new_path
                    )
                if change_type in {"added", "modified", "renamed"}:
                    new_content = _read_working_tree_file(repo_root, rel_path)

            changed_files.append(
                GitChangedFile(
                    relative_path=rel_path,
                    previous_path=prev_rel_path,
                    change_type=change_type,
                    is_python=is_python,
                    changed_line_ranges=hunk_ranges,
                    old_content=old_content,
                    new_content=new_content,
                )
            )
    else:
        warnings.append("Git repository has no commits yet; analysing untracked/staged files as added.")
        # Also pick up staged files in an unborn-HEAD repository.
        staged_proc = _run_git(git_toplevel, ["diff", "--cached", "--name-status"])
        if staged_proc.returncode == 0:
            for change_type, git_new_path, _ in _parse_name_status_lines(staged_proc.stdout):
                rel_path = strip_prefix(git_new_path)
                if rel_path is None or rel_path in seen_paths:
                    continue
                seen_paths.add(rel_path)
                is_python = rel_path.lower().endswith(".py")
                new_content = _read_working_tree_file(repo_root, rel_path) if is_python else None
                line_count = len(new_content.splitlines()) if new_content else 0
                changed_files.append(
                    GitChangedFile(
                        relative_path=rel_path,
                        previous_path=None,
                        change_type="added",
                        is_python=is_python,
                        changed_line_ranges=(
                            [ChangedLineRange(0, 0, 1, line_count)] if line_count > 0 else []
                        ),
                        old_content=None,
                        new_content=new_content,
                    )
                )

    # Detect untracked new files in working tree.
    untracked_args = ["ls-files", "--others", "--exclude-standard"]
    if sub_prefix:
        untracked_args.extend(["--", sub_prefix])
    untracked_proc = _run_git(git_toplevel, untracked_args)
    if untracked_proc.returncode == 0:
        for raw_line in untracked_proc.stdout.splitlines():
            git_path = raw_line.strip().replace("\\", "/")
            if not git_path:
                continue
            rel_path = strip_prefix(git_path)
            if rel_path is None or rel_path in seen_paths:
                continue
            seen_paths.add(rel_path)
            is_python = rel_path.lower().endswith(".py")
            new_content = _read_working_tree_file(repo_root, rel_path) if is_python else None
            line_count = len(new_content.splitlines()) if new_content else 0
            changed_files.append(
                GitChangedFile(
                    relative_path=rel_path,
                    previous_path=None,
                    change_type="added",
                    is_python=is_python,
                    changed_line_ranges=(
                        [ChangedLineRange(0, 0, 1, line_count)] if line_count > 0 else []
                    ),
                    old_content=None,
                    new_content=new_content,
                )
            )

    changed_files.sort(key=lambda item: item.relative_path)

    return GitDiffResult(
        git_info=GitMetadata(
            is_git_repository=True,
            current_branch=current_branch,
            head_commit=head_commit,
            has_commits=has_commits,
            mode="working_tree",
            baseline_ref="HEAD" if has_commits else None,
            target_ref="WORKING_TREE",
        ),
        changed_files=changed_files,
        warnings=warnings,
    )
