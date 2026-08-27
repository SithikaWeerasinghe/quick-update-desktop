const EmptyState = () => {
  return (
    <div className="empty-state">
      <p className="empty-state__title">
        Paste a screenshot or add an update to begin.
      </p>
      <p className="empty-state__hint">
        Press Ctrl+V to drop in whatever you just captured.
      </p>
    </div>
  );
};

export default EmptyState;
