#!/usr/bin/env python3
"""Check that focused regressions trigger their intended JUnit assertions.

Run with Python 3, Java 27 and Docker. Only scratch copies are mutated.
Update each source anchor and assertion site alongside intentional refactors.
"""

import os
import shutil
import subprocess
import tempfile
import xml.etree.ElementTree as ET
from dataclasses import dataclass
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PACKAGE = "com.laymer.koowayy"


@dataclass(frozen=True)
class Mutation:
    source: str
    original: str
    replacement: str
    test: str
    assertion: str
    failure_message: str = ""


STARTUP = "KoowayyApplicationTest#startsAndMigratesPostgres19"
MUTATIONS = (
    Mutation(
        "delivery/CompressedAnswers.java",
        "new LinkedHashMap<>(16, 0.75f, true)",
        "new LinkedHashMap<>(16, 0.75f, false)",
        "delivery.CompressedAnswersTest#forgetsTheAnswerThatWasUnusedForTheLongestTime",
        "delivery.CompressedAnswersTest.forgetsTheAnswerThatWasUnusedForTheLongestTime",
    ),
    Mutation(
        "scene/SceneQueries.java",
        'row.getObject("updated_at", OffsetDateTime.class)',
        'OffsetDateTime.MIN',
        STARTUP,
        "PublicationChecks.verify(",
        "Other",
    ),
    Mutation(
        "authorization/LoginThrottle.java",
        "attempts.failures.size() + attempts.inFlight >= LIMIT",
        "attempts.failures.size() >= LIMIT",
        "authorization.LoginThrottleTest#inFlightRequestReservesTheLastSlotUntilItFinishes",
        "authorization.LoginThrottleTest.lambda$inFlightRequestReservesTheLastSlotUntilItFinishes",
    ),
    Mutation(
        "reliability/EffectiveProbability.java",
        "return overridePercent == null",
        "return overridePercent == null || overridePercent.signum() == 0",
        "EffectiveProbabilityTest#inheritsOnlyWhenBothOverridesAreAbsent",
        "EffectiveProbabilityTest.inheritsOnlyWhenBothOverridesAreAbsent",
    ),
    Mutation(
        "scene/SceneMath.java",
        "parent[4 * k + row] * local[col + k]",
        "local[4 * k + row] * parent[col + k]",
        "scene.SceneMathTest#composesNestedTransformsFromTheSharedFixture",
        "scene.SceneMathTest.composesNestedTransformsFromTheSharedFixture",
    ),
    Mutation(
        "authorization/SecurityConfiguration.java",
        "fixation.changeSessionId()",
        "fixation.none()",
        STARTUP,
        "SessionChecks.verify(",
        "Login reused the anonymous session identifier",
    ),
    Mutation(
        "scene/SceneQueries.java",
        'row.getLong("scene_revision") != revision',
        'row.getLong("scene_revision") > revision',
        STARTUP,
        "SceneChecks.get(",
        "expected HTTP 409 but received HTTP 404",
    ),
)


def run_tests(backend, tests, mutant=None):
    # Discard both compiled classes and stale reports between changes.
    if (backend / "target").exists():
        shutil.rmtree(backend / "target")
    # Always use the test's disposable Postgres container.
    env = {k: v for k, v in os.environ.items() if not k.startswith("KOOWAYY_")}
    # Let Maven report infrastructure failures separately from JUnit failures.
    # Do not log expected assertion output (it may contain a session ID).
    subprocess.run(
        [
            "./mvnw", "-B", "-ntp", "-Djacoco.skip=true",
            "-Dmaven.test.failure.ignore=true", "-Dtest=" + ",".join(tests), "test",
        ],
        cwd=backend,
        env=env,
        check=True,
        stdout=subprocess.DEVNULL,
    )
    reports = backend / "target/surefire-reports"
    if len(list(reports.glob("TEST-*.xml"))) != len(tests):
        raise SystemExit("Missing or unexpected Surefire report")
    for test in tests:
        suite, method = test.split("#")
        name = f"{PACKAGE}.{suite}"
        report = reports / f"TEST-{name}.xml"
        cases = ET.parse(report).findall("testcase")
        if (
            len(cases) != 1
            or cases[0].get("name") != method
            or cases[0].get("classname") != name
        ):
            raise SystemExit(f"Unexpected test results for {test}")
        results = [child for child in cases[0] if child.tag not in ("system-out", "system-err")]
        if mutant is None:
            if results:
                raise SystemExit(f"Control failed for {test}. Run the original test directly.")
            continue
        if not results:
            raise SystemExit(f"Survived: {mutant.source} ({test})")
        if (
            len(results) != 1
            or results[0].tag != "failure"
            or results[0].get("type")
            not in ("java.lang.AssertionError", "org.opentest4j.AssertionFailedError")
            or f"{PACKAGE}.{mutant.assertion}" not in (results[0].text or "")
            or mutant.failure_message not in results[0].get("message", "")
        ):
            raise SystemExit(f"Unexpected failure for {mutant.source} ({test})")
        print(f"Killed {mutant.source} with {test}", flush=True)


def main():
    with tempfile.TemporaryDirectory() as directory:
        backend = Path(directory) / "backend"
        shutil.copytree(ROOT / "backend", backend, ignore=shutil.ignore_patterns("target"))
        shutil.copytree(
            ROOT / "contracts",
            backend.parent / "contracts",
            ignore=shutil.ignore_patterns("node_modules"),
        )
        run_tests(backend, sorted({m.test for m in MUTATIONS}))
        print("Control passed", flush=True)
        for mutant in MUTATIONS:
            source = backend / "src/main/java/com/laymer/koowayy" / mutant.source
            original = source.read_text()
            if original.count(mutant.original) != 1:
                raise SystemExit(f"Missing or ambiguous mutation anchor in {mutant.source}")
            source.write_text(original.replace(mutant.original, mutant.replacement))
            run_tests(backend, [mutant.test], mutant)
            source.write_text(original)


if __name__ == "__main__":
    main()
