interface SummaryPanelProps {
  summary: string;
  onChange: (value: string) => void;
  onCopy: () => void;
  onClearAll: () => void;
}

const SummaryPanel = ({ summary, onChange, onCopy, onClearAll }: SummaryPanelProps) => {
  return (
    <section className="summary">
      <h2 className="summary__label">Meeting Summary</h2>
      <textarea
        className="summary__input"
        value={summary}
        onChange={(event) => onChange(event.target.value)}
        placeholder="Write the summary here, or generate it once AI is connected."
        rows={6}
      />
      <div className="summary__actions">
        <button
          type="button"
          className="button"
          disabled
          title="Available once AI integration is added"
        >
          Generate Summary
        </button>
        <button type="button" className="button button--primary" onClick={onCopy}>
          Copy Summary
        </button>
      </div>
      <button type="button" className="button button--quiet-danger" onClick={onClearAll}>
        Clear All
      </button>
    </section>
  );
};

export default SummaryPanel;
