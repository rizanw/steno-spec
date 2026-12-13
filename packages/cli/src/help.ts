// Skills stay under a size limit, so they point here for the full steps. This text reaches every agent the
// same way, through `steno scaffold --help`, so it names no agent, tool or skill folder.

/** The *Design skill* steps the design and tasks skills point to: the offer, the Visual Design form, the set-up task, UI task marking and the ui.md form. */
export const DESIGN_SKILL_HELP = `
Design skill
  A spec is a UI spec when its requirements, or the files its design names, describe a page, screen,
  panel or user interface component a person sees. When unsure, ask the person whether it is one.
  Only a UI spec gets the offer and the Visual Design section.

  Offer
    List the design skills you know you have (list none when you cannot tell), accept any design skill
    the person names, for example impeccable, and let them answer "none".
    On a skill, ask which mode applies, the one you recommend first:
      host   the UI sits in a plugin or extension of another app and follows that app's look
      brand  the UI has a look of its own
    Recommend host when the files sit in a plugin or extension of another app, otherwise brand.
    If the person names a skill you do not have, record it as named and tell them it must be
    available before the set-up task runs.

  Visual Design form
    Put it in design.md before "## Testing Strategy", with no _Satisfies_ footer. Write the id out:
    a bare "## Visual Design" gets another id, which "steno show D-visual" misses.

      ## Visual Design {#D-visual}
      - Design skill: <skill name>
      - Mode: brand|host

    Declined, the same two lines:

      ## Visual Design {#D-visual}
      - Design skill: none
      - Mode: n/a

    Nothing else here: no colours, fonts or sizes. Those belong in the design system file and ui.md.
    A spec that is not a UI spec has no heading at all. As in every spec file, never leave a heading
    empty: "steno lint" warns with spec/empty-section.
    Then run "steno show D-visual" to confirm the id resolves. Later, "steno show D-visual" reporting
    not-found means the spec uses no design skill; it is not an error to stop on.

  Before approval
    With a skill recorded and .steno/steering/ui.md present, compare the two. Tell the person, and do
    not ask for approval until they edit ui.md or change the choice, when ui.md:
      - names another skill or mode on its "- Design skill:" or "- Mode:" line
      - has no "- Sizes:" line or no "## Design check" heading
      - has a fileMatchPattern that misses a UI file the design names
    With "- Design skill: none", or no ui.md yet, there is nothing to compare.
    The approval request names the recorded skill and mode.

  Set-up task
    Add one when "steno show D-visual" names a design skill and .steno/steering/ui.md does not exist,
    ordered before every UI task. Its title is the only line steno ctx shows, so it names the skill
    and the UI glob, picked from the UI files the design names:

      Set up the <skill name> design skill for "<UI glob>" (steps: Design skill in steno scaffold --help)

    Footer: _Requirements:_ the criteria of every UI task ordered after it; _Design:_ D-visual first,
    then each section that names a UI file.
    Steps, when the task runs:
      1. Run the skill's set-up for the recorded mode.
      2. Run: steno steer new ui --match "<UI glob>"
      3. Ask the person for the sizes the UI ships at, offering the skill's suggestion or
         360×640 and 1280×800.
      4. Fill ui.md in the ui.md form below. If the skill writes no design system file, write the
         visual rules under its headings directly.
      5. Run: steno steer lint
    If the skill is not available, stop and ask the person; the task stays open.

  UI task marking
    A UI task is a leaf other than the set-up task whose title or _Design:_ sections name a file
    matching the glob in the set-up task title (or ui.md's fileMatchPattern when it exists). In each:
      - put D-visual after its implementing section in _Design:_
      - end its title with: + design check (steno show steering/ui)
    Other tasks get neither, and each names its files, so steno ctx does not hand them ui.md through
    its design-wide file fallback. With "- Design skill: none" or no D-visual, no task is marked.

  ui.md form
    Keep "## Design check" first in the body: steno ctx keeps only the first lines of a steering file.
    Leave out the design system file line when the skill writes none. Every other rule is one bullet
    per fact under the headings steno steer new wrote.

      # UI

      ## Design check
      - View the rendered result at each size on the Sizes line.
      - Run the <skill name> critique; before steno done, fix each problem or note in the task's commit why it stays.
      - Host mode only: confirm the result follows the host's theme and native controls.
      - <skill name> not available: stop and ask the person; the task stays open.
      - Sizes: 360×640, 1280×800

      ## Theming and tokens
      - Design skill: <skill name>
      - Mode: brand|host
      - Design system file: <path>
`;

/** The `steno update --help` details: what it refuses and why, so a refusal message can stay one line. */
export const UPDATE_HELP = `
Reinstalls steno's skills and reviewer definitions from this steno, for every agent in .steno/config.yaml,
linking or copying each agent's folder the way it is installed now. AGENTS.md and your config, specs and
steering do not change; it only ever adds the backup described below under .steno/.

Refuses, changing no file, when:
  the project is not set up         run steno init first, or fix .steno/config.yaml if it cannot be read
  this steno is older than the one that installed the skills
                                    npm install -g steno-spec, or --force to install the older skills
  a skill was edited since steno installed it, in .agents/skills or in an agent's copied folder
                                    the error lists each path; --force overwrites them

With no .steno-stamp (a project set up by steno 0.2.0 or earlier), a skill that matches no released
steno is copied to .steno/skills-backup/ first instead, and the output names each copy.
An agent in .steno/config.yaml that this steno does not know gets no skills, and is reported.

--force also reinstalls everything when it is up to date, restoring edited reviewer definitions,
and names each edited skill it overwrites.
--check only reports what is out of date: it writes nothing, not even the release cache, and never
asks the registry.
`;

/** The *EARS forms* the requirements skill points to: the sentence forms, what to cover and what stays out of a criterion. */
export const EARS_HELP = `
EARS forms
  Each acceptance criterion is one sentence in one of these forms, with exactly one SHALL and at
  most 35 words. <Term> is a glossary term, named by what the user sees.
    WHEN <trigger>, THE <Term> SHALL ...
    IF <condition>, THEN THE <Term> SHALL ...
    WHILE <state>, THE <Term> SHALL ...
    WHERE <mode or option>, THE <Term> SHALL ...
    THE <Term> SHALL ...

  Cover the happy path, empty and zero cases, the inverse action, each mode, and what must not happen.

  Never in a criterion: file paths, component, prop or state names, function signatures, CSS or
  i18n keys. Those belong in the design.
`;
