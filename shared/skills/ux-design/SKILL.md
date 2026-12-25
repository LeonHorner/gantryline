---
name: ux-design
description: Usability, accessibility and wording rules for everything users see or interact with - feedback, consistency, error handling, honest states, WCAG 2.2 AA and the ban on deceptive design. Use whenever creating or changing a screen, page, component or user-facing text.
---

<!-- Shared skill from https://github.com/LeonHorner/gantryline. Change it there; project details are in PROJECT.md. -->

# UX design

Read [PROJECT.md](PROJECT.md) first. It describes the users, their top tasks, the platform and the design system of this project, and wins where it differs. Every screen supports at least one of the top tasks. Design for the users' goals, not for the data model.

## Never deceive

Respect the users' time, attention, autonomy and privacy. Do not use the following, even if a requirement seems to ask for it:

- false urgency or scarcity, guilt messages, nagging or repeated prompts,
- hidden information or consequences, preselected options against the users' interest, disguised advertising,
- obstruction: cancel, export, opt-out or delete is as easy to find as its opposite,
- visual tricks that steer users to an option.

Generated interface code tends to contain such patterns without being asked. Check for them explicitly.

## Interaction

- **Status:** every action gives immediate feedback. Show a loading indicator above about one second and progress for long work. Show loading, empty and error states, never a blank screen.
- **Honesty:** report success only after it is certain. An unavailable feature looks unavailable. Zero and "not available" look different.
- **Language:** use the users' words, not table, type or API names.
- **Recognition:** show the values and choices users need instead of making them remember.
- **Consistency:** the same word, icon, color and place for the same meaning. Reuse existing components and follow the conventions of the platform.
- **Signifiers:** what can be used looks usable, and labels beat icons alone. Controls sit next to what they affect.
- **Errors:** prevent them with constraints and early validation. A message says what happened, whether data changed and what to do next. Input survives a failure.
- **Control:** every state can be left. Prefer undo to a confirmation. Confirm what deletes or replaces data and name what is lost. A suggestion stays a suggestion until the user accepts it.
- **Focus:** show what the task needs first and details on demand. Group what belongs together by proximity instead of extra lines and colors.

## Accessibility

Accessibility is a requirement. The basis is WCAG 2.2 level AA.

- Text contrast is at least 4.5:1, and 3:1 for large text, controls and focus indicators, in light and dark mode.
- Never convey information by color alone.
- Every control has a label, role and state for assistive technology. Images have a text alternative or are marked decorative.
- Everything works with the input methods of the platform, such as keyboard or screen reader, in a logical order and with visible focus.
- The layout adapts to large text without cutting off important values.
- Respect reduced motion.
- Charts label axes and units, and offer a summary and the underlying numbers.

Automated checks must pass, but they do not prove accessibility.

## Before finishing

Walk through the affected tasks as a first-time user in every supported language, and fix what requires knowledge the interface does not provide. List deliberate deviations in the pull request. For larger changes, run the [usability-review skill](../usability-review/SKILL.md).
