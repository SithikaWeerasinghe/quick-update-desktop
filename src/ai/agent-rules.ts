import type { SummaryItem } from './types';

export const REQUIREMENTS_HEADING = 'MEETING REQUIREMENTS';
export const AGENT_RULES_HEADING = 'IMPLEMENTATION / AGENT RULES';

/**
 * Deterministic guardrails appended to every generated summary. Quick Update owns
 * these: the model is never asked to produce them, so it cannot reword or forget them.
 */
export const AGENT_RULES = `Before modifying the project:

* Inspect the existing repository and understand the current implementation.
* Treat the meeting requirements above as requirements that must first be
  interpreted in the context of the actual project.
* Do not blindly implement an instruction simply because it appears in the
  meeting notes.
* Confirm that every meeting requirement above has been considered.
* Do not silently omit requirements.
* If an instruction is ambiguous, contradictory, technically inappropriate,
  or appears likely to move the project away from what the user/supervisor
  actually intended, stop and clarify it first.
* When there is reasonable doubt, explicitly ask whether the interpretation is
  actually what the user intended.
* Inspect relevant files before proposing changes.
* Explain a concise implementation plan before significant edits.
* Avoid unrelated modifications.
* Preserve existing working functionality.
* Do not add unnecessary dependencies.
* Validate the implementation using the project's existing checks.
* Report what was changed and any remaining uncertainty.`;

const indent = (text: string, spaces: string): string =>
  text
    .split('\n')
    .map((line) => (line.trim().length > 0 ? `${spaces}${line.trim()}` : ''))
    .join('\n');

/**
 * Builds the full Meeting Summary. Always rebuilt from scratch, so regenerating
 * replaces the previous result instead of appending a second rules section.
 */
export const composeSummary = (items: SummaryItem[]): string => {
  const requirements = items
    .map((item, index) => {
      const heading = `${index + 1}. ${item.title.trim()}`;
      const body = indent(item.requirement, '   ');
      const clarification = item.needsClarification
        ? '\n   Needs clarification with the supervisor.'
        : '';
      return `${heading}\n${body}${clarification}`;
    })
    .join('\n\n');

  return `${REQUIREMENTS_HEADING}\n\n${requirements}\n\n${AGENT_RULES_HEADING}\n\n${AGENT_RULES}\n`;
};
