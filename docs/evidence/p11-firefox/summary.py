"""Summarize the raw browser submissions in this directory as Markdown."""

from collections import defaultdict
import json
from math import ceil
from pathlib import Path
from statistics import median


def p95(values):
    return sorted(values)[ceil(len(values) * 0.95) - 1] if values else '–'


def summarize():
    groups = defaultdict(list)
    for path in sorted(Path(__file__).parent.glob('*.json')):
        trial = json.loads(path.read_text(encoding='utf8'))
        for code in ('MNP-001', 'HBC-001', 'KDH-001'):
            if code in trial:
                groups[trial['browser'], code, trial['stage'], trial['mode']].append(trial[code])

    for key, runs in sorted(groups.items()):
        print('###', ' · '.join(key), f'({len(runs)} runs)\n')
        hover = [value for run in runs for value in run['hover']['samples']]
        requests = sum(run['hover']['requests'] for run in runs)
        print(f'Hover p95 was {p95(hover)} ms across {len(hover)} samples with {requests} API requests.\n')
        print('| Phase | Median FPS | Lowest run FPS | Frame p95 (ms) | CPU cores | GPU % | Max MiB |')
        print('| --- | ---: | ---: | ---: | ---: | ---: | ---: |')
        for phase in ('offline', 'powered', 'override', 'peak', 'orbit', 'zoom'):
            if phase not in runs[0]:
                continue
            rows = [run[phase] for run in runs]
            fps = [row['fps'] for row in rows]
            intervals = [v for row in rows for v in row['intervals']]
            cpu = median(row['cpuCores'] for row in rows)
            gpu = median(float(row['gpuPercent']) for row in rows)
            memory = max(int(row['diagnostics']['Graphics memory'].split()[1]) for row in rows)
            print(f'| {phase} | {median(fps):.2f} | {min(fps):.2f} | {p95(intervals)} | {cpu:.2f} | {gpu:g} | {memory} |')
        print()


if __name__ == '__main__':
    summarize()
