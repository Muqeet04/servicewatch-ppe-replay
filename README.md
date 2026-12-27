# ServiceWatch | Hard-hat alert replay

[One-page results](ServiceWatch-PPE.pdf) · Muqeet Mahmood

When does a second missing-hard-hat detection deserve another alert?
I reused the person tracker from my restaurant analytics project, ServiceWatch,
to separate repeated observations from new incidents in a synthetic replay.

## Run locally

With Node.js 22, run `node replay.js`. No packages, video or network required.
Ten scenarios check the per-frame baseline and the queued alert counts.
Six additional checks cover timing, interrupted recovery and alternate thresholds.

## Experiment

Each character represents a quarter-second sample. M means a missing hard hat,
H indicates a visible hard hat, ? means uncertain and - indicates a missing person
box. The replay feeds moving boxes into the original ServiceWatch tracker
and associates synthetic labels with the resulting track IDs. Only geometry
is used here. Restaurant role and appearance features remain inactive.

The first M queues an alert immediately. Two consecutive H samples on the same
track allow a new alert. A gap or uncertain view interrupts recovery. The
threshold is an experimental parameter. Each run represents one camera.

| Scenario | Input | Per frame | Queued | Scripted incidents |
|---|---|---:|---:|---:|
| Persistent | MMMMMM | 6 | 1 | 1 |
| Brief occlusion | MM--MM | 4 | 1 | 1 |
| Uncertain | M??M | 2 | 1 | 1 |
| Noisy reading | MMHMM | 4 | 1 | 1 |
| Clear and recur | MMHHMM | 4 | 2 | 2 |
| Two people | MMMM + HMMM | 7 | 2 | 2 |
| Clear | HH?HH | 0 | 0 | 0 |
| Track expires | MM-----MM | 4 | 2 | 1 |
| Genuine brief recovery | MMHMM | 4 | 1 | 2 |
| False detection | HHMHH | 1 | 1 | 0 |

## What fails

The same MMHMM observations can mean either a noisy reading or a real second
incident. A one-sample reset splits both. A two-sample reset merges both.
After a long gap the tracker can also assign a new ID and alert twice. A
false first detection still triggers an alert.

These are constructed cases with known outcomes. No hard-hat detector, site
footage or third-party product was evaluated. This is a short offline replay,
not a safety control. A field evaluation would need independently labeled
incidents, missed incidents, duplicate alerts and time to first alert by camera.
