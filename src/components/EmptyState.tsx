const EmptyState = () => {
  return (
    <div className="empty-state">
      <p className="empty-state__title">
        No updates yet
      </p>
      <p className="empty-state__hint">
        Start with a note, screenshot, or reference link.
      </p>
    </div>
  );
};

export default EmptyState;
