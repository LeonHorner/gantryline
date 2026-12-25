---
name: usability-review
description: Review an interface for usability and accessibility problems without a user study - walkthroughs of the top tasks, heuristic evaluation of complete journeys and an accessibility check, with findings rated by severity and confirmed by a maintainer. Use when asked for a usability or accessibility review, before a release, or after larger changes to the interface.
---

<!-- Shared skill from https://github.com/LeonHorner/gantryline. Change it there; project details are in PROJECT.md. -->

# Usability review

Read [PROJECT.md](PROJECT.md) first. It says how to run and capture the interface, which sizes and settings to check and what cannot be reviewed that way, and wins where it differs.

An inspection finds likely problems and also false ones. Look at complete journeys, not single screens, and treat every finding as **potential** until a maintainer confirms it. Report first; fix only when asked.

## Preparation

1. Pick the journeys in scope from the top tasks in the [ux-design skill](../ux-design/SKILL.md).
2. Run the interface with realistic synthetic data. Never use real user data in captures.
3. Capture every step in the sizes and languages that PROJECT.md names. Do not commit the captures.

## 1. Walkthrough

At every step, answer as a first-time user who knows the subject but not this product:

1. Is it clear what to do here?
2. Is the right action visible?
3. Does its label or icon match what the user wants?
4. Does the interface show that it worked?

Every "no" is a finding.

## 2. Heuristics

Go through each journey a second time and check: visible status, familiar language, control and a way back, consistency, error prevention, recognition instead of recall, efficiency for frequent use, no clutter, helpful errors, help where needed. Also check for deceptive design as described in the ux-design skill.

## 3. Accessibility

Run the automated checks of the project, then complete each journey with keyboard or screen reader, with large text and with reduced motion. Name the WCAG 2.2 criterion for each finding.

## Severity

Consider how often a problem occurs, how much it hinders and whether users can overcome it once or meet it every time.

| Rating | Meaning |
| --- | --- |
| 1 | Cosmetic |
| 2 | Minor; low priority |
| 3 | Major; fix before the next release |
| 4 | Blocks the release |

## Report

One row per finding, highest severity first. Merge duplicates that appear on several screens.

| # | Journey and step | Finding | Heuristic or criterion | Severity | Suggested fix |
| --- | --- | --- | --- | --- | --- |

State what was reviewed (journeys, sizes, languages) and what was not.

A maintainer confirms or rejects each finding. Confirmed findings of severity 2 or higher become issues; look for an existing issue first. Findings that share one fix share one issue.
