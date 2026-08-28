interface SummaryPanelProps {
  summary: string;
  canGenerate: boolean;
  generating: boolean;
  onChange: (value: string) => void;
  onGenerate: () => void;
  onCopy: () => void;
  onClearAll: () => void;
}

const SummaryPanel = ({
  summary,
  canGenerate,
  generating,
  onChange,
  onGenerate,
  onCopy,
  onClearAll,
}: SummaryPanelProps) => {
  const generateTitle = canGenerate
    ? 'Turn the updates above into one summary'
    : 'Add an update first.';

  return (
    <section className="summary">
      <h2 className="summary__label">Meeting Summary</h2>
      <textarea
        className="summary__input"
        value={summary}
        onChange={(event) => onChange(event.target.value)}
        placeholder="Write the summary here, or generate it from the updates above."
        rows={6}
      />
      <div className="summary__actions">
        <button
          type="button"
          className="button"
          onClick={onGenerate}
          disabled={!canGenerate || generating}
          title={generateTitle}
        >
          {generating ? 'Generating…' : 'Generate Summary'}
        </button>
        <button
          type="button"
          className="button button--primary"
          onClick={onCopy}
          disabled={generating}
        >
          Copy Summary
        </button>
      </div>
      <button
        type="button"
        className="button button--quiet-danger"
        onClick={onClearAll}
        disabled={generating}
      >
        Clear All
      </button>
    </section>
  );
};

export default SummaryPanel;
