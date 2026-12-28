#!/usr/bin/env python3
"""Exercise recovery, calculations and renderer cleanup in isolated Angular test builds.

Run after npm ci in frontend. Keep each unique source and assertion anchor
in sync with its test. A compilation failure cannot kill a mutant.
"""

import json
import re
import shutil
import subprocess
import tempfile
from dataclasses import dataclass
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
APP = Path("src/app")


@dataclass(frozen=True)
class Mutation:
    source: str
    anchor: str
    suite: str
    test: str
    assertion: str
    message: str
    replacement: str = ""

    @property
    def spec(self):
        return APP / self.source.replace(".ts", ".spec.ts")


MUTATIONS = (
    Mutation(
        "rendering/streaming/scene-streamer.ts",
        "group.request?.abort();",
        "SceneStreamer",
        "cancels requests that the camera no longer needs",
        "expect(request?.signal.aborted).toBe(true);",
        "expected false to be true",
    ),
    Mutation(
        "rendering/engine/viewer-engine.ts",
        "this.renderer.dispose();",
        "ViewerEngine",
        "releases everything once when destroyed",
        "expect(renderer.dispose).toHaveBeenCalledOnce();",
        "to be called once, but got 0 times",
    ),
    Mutation(
        "features/explorer/energy-balance.ts",
        "return Math.min(available, low / 1000);",
        "energy balance",
        "uses the smallest whole MW even at an exact dispatch boundary",
        "expect(reserveTarget(20, 4.8, 5, 11.503875)).toBe(1);",
        "expected 1.001 to be 1",
        "return Math.min(available, (low + 1) / 1000);",
    ),
    Mutation(
        "core/http/read-recovery.ts",
        "if (request.method !== 'GET' || request.url === API_BASE + '/auth/csrf') return response;",
        "read recovery",
        "never retries authentication writes or the token request",
        "expect(failed).toHaveBeenCalledTimes(3);",
        "to be called 3 times, but got 0 times",
    ),
)


def unique_line(path, anchor):
    lines = path.read_text().splitlines(keepends=True)
    matches = [i for i, line in enumerate(lines) if line.strip() == anchor]
    if len(matches) != 1:
        raise SystemExit(f"Missing or ambiguous mutation anchor in {path.name}")
    return lines, matches[0]


def check_report(frontend, report, exit_code, mutations, control):
    files = report["testResults"]
    if len(files) != len(mutations):
        raise SystemExit("Missing or unexpected Vitest report")
    for mutation in mutations:
        spec = frontend / mutation.spec
        matches = [test for test in files if Path(test["name"]) == spec]
        if len(matches) != 1:
            raise SystemExit(f"Missing or duplicate suite for {spec.name}")
        suite = matches[0]
        cases = suite["assertionResults"]
        selected = [
            case for case in cases
            if case["ancestorTitles"] == [mutation.suite] and case["title"] == mutation.test
        ]
        if len(selected) != 1:
            raise SystemExit(f"Missing or duplicate test for {mutation.source}")
        case = selected[0]
        if control:
            if (
                exit_code or not report["success"] or suite["status"] != "passed"
                or any(item["status"] != "passed" for item in cases)
            ):
                raise SystemExit(f"Control failed for {spec.name}. Run the original tests directly.")
            continue

        # The filter marks other tests skipped. Only the intended assertion may fail.
        if case["status"] == "passed":
            raise SystemExit(f"Survived: {mutation.source}")
        _, line = unique_line(spec, mutation.assertion)
        messages = case["failureMessages"]
        if (
            exit_code != 1 or report["success"] or suite["status"] != "failed"
            or case["status"] != "failed" or report["numFailedTests"] != 1
            or any(item["status"] != "skipped" for item in cases if item is not case)
            or len(messages) != 1 or not messages[0].startswith("AssertionError:")
            or mutation.message not in messages[0].splitlines()[0]
            or f"{spec}:{line + 1}:" not in messages[0]
        ):
            raise SystemExit(f"Unexpected failure for {mutation.source}")
        print(f"Killed {mutation.source} with {mutation.test}", flush=True)


def run_tests(mutations, control):
    # Fresh sources, Angular caches and reports per run. Reuse installed packages.
    with tempfile.TemporaryDirectory() as work:
        frontend = Path(work).resolve() / "frontend"
        original = ROOT / "frontend"
        shutil.copytree(
            original, frontend,
            ignore=shutil.ignore_patterns(
                "node_modules", ".angular", "dist", "coverage", "out-tsc", "results.json"
            ),
        )
        (frontend / "node_modules").symlink_to(original / "node_modules", target_is_directory=True)
        shutil.copytree(ROOT / "contracts/examples", frontend.parent / "contracts/examples")
        args = [
            "node_modules/.bin/ng", "test", "--no-watch", "--no-coverage", "--quiet",
            "--reporters=json", "--output-file=results.json",
            *(f"--include={m.spec.relative_to('src')}" for m in mutations),
        ]
        if not control:
            mutation, = mutations
            path = frontend / APP / mutation.source
            lines, index = unique_line(path, mutation.anchor)
            lines[index] = lines[index].replace(mutation.anchor, mutation.replacement)
            path.write_text("".join(lines))
            args.append(f"--filter={re.escape(mutation.test)}$")
        result = subprocess.run(args, cwd=frontend, stdout=subprocess.DEVNULL)
        output = frontend / "results.json"
        if not output.is_file():
            raise SystemExit("Angular produced no Vitest report")
        check_report(frontend, json.loads(output.read_text()), result.returncode, mutations, control)


if __name__ == "__main__":
    run_tests(MUTATIONS, control=True)
    print("Control passed", flush=True)
    for mutant in MUTATIONS:
        run_tests((mutant,), control=False)
