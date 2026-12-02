import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { NOT_AFTER_IDENTIFIER, NOT_BEFORE_PATH, NOT_INTO_IDENTIFIER, stripQuotedRegions } from "./strip-quoted-regions.mjs";
import { pluginRootDir } from "./state.mjs";

const ULTRAWORK_PATTERN = new RegExp(String.raw`${NOT_AFTER_IDENTIFIER}\b(?:ultrawork|ulw)\b${NOT_INTO_IDENTIFIER}${NOT_BEFORE_PATH}`, "i");

const skillNamePattern = (body) => new RegExp(String.raw`${NOT_AFTER_IDENTIFIER}\b${body}\b${NOT_INTO_IDENTIFIER}${NOT_BEFORE_PATH}`, "i");

export const ULTRAWORK_REMINDER =
  "<omo-ultrawork-reminder>ultrawork mode is already armed for this session - the ultrawork directive above remains binding; re-read it and continue.</omo-ultrawork-reminder>";

const POINTERS = Object.freeze([
  {
    skill: "ulw-plan",
    pattern: skillNamePattern(String.raw`ulw[\s-]*plan`),
    instruction: "run the explore-first planning workflow and produce one decision-complete work plan",
    companions: [],
  },
  {
    skill: "ulw-research",
    pattern: skillNamePattern(String.raw`ulw[\s-]*research`),
    instruction: "orchestrate team-first maximum-saturation research",
    companions: ["browser", "ultimate-browsing"],
  },
]);

export function isUltraworkRequest(text) {
  return ULTRAWORK_PATTERN.test(stripQuotedRegions(text));
}

export function matchSkillPointers(text) {
  const visible = stripQuotedRegions(text);
  return POINTERS.filter((pointer) => pointer.pattern.test(visible));
}

export function renderSkillPointer(pointer) {
  const skillPath = join(pluginRootDir(), "skills", pointer.skill, "SKILL.md");
  const companions =
    pointer.companions.length === 0
      ? ""
      : ` Its lanes run on ${pointer.companions.map((name) => `\`${name}\``).join(" and ")}: read their SKILL.md files in the same turn and tell every lane subagent to read them too.`;
  return [
    `<omo-${pointer.skill}-pointer>`,
    `This message mentions ${pointer.skill}. If the user of this session is asking to run ${pointer.skill}, read \`${skillPath}\` with \`read_file\` before any other tool call and ${pointer.instruction}.${companions}`,
    `If ${pointer.skill} is only being discussed, quoted, or relayed from another session, ignore this pointer.`,
    `</omo-${pointer.skill}-pointer>`,
  ].join("\n");
}

function stripFrontmatter(markdown) {
  return markdown.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, "").trim();
}

export function loadUltraworkDirective(variant = "ultrawork") {
  const root = pluginRootDir();
  if (variant !== "ultrawork") {
    return stripFrontmatter(readFileSync(join(root, "prompts", variant, "SKILL.md"), "utf8"));
  }
  const mainBody = stripFrontmatter(readFileSync(join(root, "skills", "ultrawork", "SKILL.md"), "utf8"));
  const continuationPath = join(root, "skills", "ultrawork", "references", "full-continuation.md");
  if (!existsSync(continuationPath)) return mainBody;
  const trimmedMain = mainBody.replace(/\n---\n+## Mandatory Continuation Reference[\s\S]*$/, "").trimEnd();
  const continuation = readFileSync(continuationPath, "utf8").trim();
  return `${trimmedMain}\n\n${continuation}`;
}
