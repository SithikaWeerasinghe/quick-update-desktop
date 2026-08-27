interface ActionBarProps {
  onPasteScreenshot: () => void;
  onAddUpdate: () => void;
}

const ActionBar = ({ onPasteScreenshot, onAddUpdate }: ActionBarProps) => {
  return (
    <div className="action-bar">
      <button
        type="button"
        className="button button--primary"
        onClick={onPasteScreenshot}
        title="Paste a screenshot from the clipboard (Ctrl+V)"
      >
        Paste Screenshot
      </button>
      <button type="button" className="button" onClick={onAddUpdate}>
        Add Update
      </button>
    </div>
  );
};

export default ActionBar;
