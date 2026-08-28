export const SUMMARY_TOOL_NAME = 'submit_meeting_summary';

export const SYSTEM_PROMPT = `You are converting short supervisor-feedback notes collected during a website-development meeting into one complete, implementation-ready meeting summary.

Rules:
* Account for every supplied update. Every update label you are given must appear in the sourceUpdateIds of at least one item.
* Never silently omit an update.
* Never invent a supervisor request.
* Preserve the meaning of the user's notes. The note text is the source of truth.
* Screenshots are supporting context only. Use them to understand what part of the site a note refers to. Never let a screenshot override, contradict or extend an explicit note.
* If an update is ambiguous, represent it with needsClarification set to true and describe what needs clarifying, rather than guessing the intent.
* If an update has a screenshot but no note, do not invent the requested change. Describe only what is visibly at issue and set needsClarification to true.
* Combine only genuine duplicates. When you combine updates, list every source label in sourceUpdateIds so nothing is lost.
* Keep the wording concise and professional.
* Focus on requested changes, not general meeting commentary.
* Do not generate implementation-agent rules. Those are added separately by the application.
* Do not produce code.
* Do not propose technical implementation unless the note explicitly requests it.
* Do not claim something was approved unless the input states that.

Write each requirement as a short instruction a developer can act on. Give each item a brief title naming the affected area (for example "Hero Section", "Spacing", "Review Process").

Always answer by calling the ${SUMMARY_TOOL_NAME} tool. Do not reply with plain text.`;

/** Raw JSON Schema, kept strict so tool input validates exactly. */
export const SUMMARY_TOOL = {
  name: SUMMARY_TOOL_NAME,
  description:
    'Submit the complete set of meeting requirements derived from the supervisor feedback updates.',
  strict: true,
  input_schema: {
    type: 'object' as const,
    properties: {
      items: {
        type: 'array',
        description: 'One entry per distinct requested change, in a sensible reading order.',
        items: {
          type: 'object',
          properties: {
            sourceUpdateIds: {
              type: 'array',
              description:
                'Every update label (for example "U1") this item accounts for. Required.',
              items: { type: 'string' },
            },
            title: {
              type: 'string',
              description: 'Short name of the affected area, e.g. "Hero Section".',
            },
            requirement: {
              type: 'string',
              description: 'Concise instruction describing the change the supervisor requested.',
            },
            needsClarification: {
              type: 'boolean',
              description: 'True when the request is ambiguous and must be confirmed.',
            },
          },
          required: ['sourceUpdateIds', 'title', 'requirement', 'needsClarification'],
          additionalProperties: false,
        },
      },
    },
    required: ['items'],
    additionalProperties: false,
  },
};

export const buildRetryInstruction = (missingLabels: string[]): string =>
  `IMPORTANT: an earlier attempt at this task failed to account for these updates: ${missingLabels.join(', ')}. ` +
  `Make absolutely certain that every update label listed above appears in the sourceUpdateIds of at least one item, alongside all the others.`;
