"""Checks the file limits, the directory limits, and names."""

import re
from collections import Counter
from collections.abc import Mapping
from pathlib import PurePosixPath

MAXIMUM_LINES = 300
MAXIMUM_FILES = 10
LOCKFILES = ("package-lock.json", "requirements.txt")
# Scripts write these, and a check keeps each one current.
GENERATED_FILES = ("docs/README.md",)
# These count toward no limit on files, directories, or a pull request's size.
UNCOUNTED_FILES = LOCKFILES + GENERATED_FILES
# Neither limit applies to these, nor do the rules for directory names.
DOCUMENT_DIRECTORIES = (PurePosixPath("docs/adrs"), PurePosixPath("docs/designs"))
# A plan's temporary documents, which the pull request that finishes the plan removes.
PLANNING_DIRECTORY = PurePosixPath("tmp")
GRAB_BAGS = {"util", "utils", "utility", "utilities", "helper", "helpers", "common", "misc"}
# A word at the start of a name can describe the rest of it, as in "common-prefix".
WORD_BOUNDARY = re.compile(r"[-_. ]+|(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])")


def _is_exempt(path: PurePosixPath) -> bool:
    """Tell whether neither limit applies to a file."""
    return str(path) in UNCOUNTED_FILES or any(path.is_relative_to(directory) for directory in DOCUMENT_DIRECTORIES)


def is_planning_file(name: str) -> bool:
    """Tell whether a file is a plan's temporary Markdown, which no rule about size or style applies to."""
    path = PurePosixPath(name)
    # Only Markdown is exempt, so that code cannot get past the rules by being put here.
    return path.suffix == ".md" and path.is_relative_to(PLANNING_DIRECTORY)


def _is_grab_bag(name: str, is_file: bool) -> bool:
    """Tell whether a file or directory name says nothing about what it holds."""
    parts = name.lstrip(".").split(".")
    if is_file and len(parts) > 1:
        parts.pop()
        # "util.test.ts" names the tests of "util".
        while len(parts) > 1 and parts[-1] in ("test", "spec", "d"):
            parts.pop()
    stem = ".".join(parts)
    return stem.lower() in GRAB_BAGS or WORD_BOUNDARY.split(stem)[-1].lower() in GRAB_BAGS - {"common"}


def _line_count(content: str) -> int:
    """Count lines, including a last line that has no line break."""
    return content.count("\n") + (not content.endswith("\n") and bool(content))


def layout_problems(files: Mapping[str, str | None]) -> list[str]:
    """List the broken limits and names, given each path's text, or nothing for a binary file."""
    problems: list[str] = []
    directories: Counter[PurePosixPath] = Counter()
    grab_bags: dict[PurePosixPath, str] = {}
    for name, content in files.items():
        path = PurePosixPath(name)
        if _is_exempt(path):
            continue
        lines = _line_count(content or "")
        if lines > MAXIMUM_LINES:
            problems.append(f"{name}: has {lines} lines, and the limit is {MAXIMUM_LINES}")
        directories[path.parent] += 1
        for part in (path, *path.parents):
            if _is_grab_bag(part.name, part == path):
                grab_bags[part] = f"{part}: '{part.name}' is a catch-all name, so name it for what it holds"
    problems.extend(
        f"{directory}: has {count} files, and the limit is {MAXIMUM_FILES}"
        for directory, count in directories.items()
        # The top-level directory is ".", which has no name. Migrations stay in one flat directory.
        if count > MAXIMUM_FILES and directory.name not in ("", "migrations")
    )
    return problems + list(grab_bags.values())
