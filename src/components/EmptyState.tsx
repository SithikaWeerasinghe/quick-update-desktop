const EmptyState = () => {
  return (
    <div className="empty-state">
      <p className="empty-state__title">
        Capture a quick note, screenshot or reference link above.
      </p>
      <p className="empty-state__hint">
        Ctrl+V for Evidence · Ctrl+Shift+V for Reference · Ctrl+Enter to save update
      </p>
    </div>
  );
};

export default EmptyState;
