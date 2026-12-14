# Coming from Kiro

steno reads Kiro's spec files as they are: `# Requirements Document`, Introduction, Glossary, `### Requirement 1:`, `#### Acceptance Criteria`, EARS criteria, and `_Requirements: 1.1_` footers in tasks. Steering files use Kiro's frontmatter (`inclusion`, `fileMatchPattern`).

Two ways in:

**Share the folders.** Set these in `.steno/config.yaml` and both tools work on the same specs
and steering (`steno steer scan` then suggests files into `.kiro/steering/` too):

```yaml
specsDir: .kiro/specs
steeringDir: .kiro/steering
```

The first time steno touches a Kiro spec folder it adds a `spec.yaml` beside Kiro's files to track the phase, with the stages that already exist marked as approved, the same as `steno import`. Kiro ignores the file, and steno reads Kiro's headings and footers as they are, so nothing is converted.

**Import a copy.** Brings one spec into `.steno/specs/`, marks the stages it already has as
approved, and sets the phase from what exists:

```bash
steno import .kiro/specs/login
```

Import rewrites requirement headings to the short `## R1 Title` form. Both forms parse. Use the
shared folder if you want the files byte-for-byte unchanged.

The only addition steno makes to Kiro's format is the optional `{#D-id}` anchor and `_Satisfies:_`
footer on design headings.
