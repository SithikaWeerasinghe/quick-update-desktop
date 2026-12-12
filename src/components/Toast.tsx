import { useEffect } from 'react';

interface ToastProps {
  message: string;
  onDismiss: () => void;
}

const Toast = ({ message, onDismiss }: ToastProps) => {
  useEffect(() => {
    const timer = window.setTimeout(onDismiss, 2200);
    return () => window.clearTimeout(timer);
  }, [message, onDismiss]);

  return (
    <div className="toast" role="status">
      {message}
    </div>
  );
};

export default Toast;
