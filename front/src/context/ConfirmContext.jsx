import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';

const ConfirmContext = createContext(null);

// Окно подтверждения в стиле сайта (замена window.confirm)
function ConfirmDialog({ title, message, confirmText, cancelText, danger, onConfirm, onCancel }) {
  const confirmRef = useRef(null);

  // Фокус на кнопке подтверждения, Esc — отмена, Enter — подтверждение
  useEffect(() => {
    confirmRef.current?.focus();
    const handleKey = (e) => {
      if (e.key === 'Escape') onCancel();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [onCancel]);

  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm" onClick={onCancel}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="confirm-title"
        className="w-full max-w-md bg-white rounded-2xl shadow-xl p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start gap-4">
          <div className={`shrink-0 w-10 h-10 rounded-full flex items-center justify-center text-lg ${danger ? 'bg-red-50 text-red-600' : 'bg-blue-50 text-blue-600'}`}>
            {danger ? '!' : '?'}
          </div>
          <div className="flex-1">
            <h2 id="confirm-title" className="text-lg font-semibold text-gray-900">{title}</h2>
            {message && <p className="mt-2 text-sm text-gray-500 whitespace-pre-line">{message}</p>}
          </div>
        </div>
        <div className="mt-6 flex justify-end gap-3">
          <button onClick={onCancel} className="px-4 py-2 text-sm font-medium text-gray-700 bg-gray-100 rounded-lg hover:bg-gray-200">
            {cancelText}
          </button>
          <button
            ref={confirmRef}
            onClick={onConfirm}
            className={`px-4 py-2 text-sm font-medium text-white rounded-lg ${danger ? 'bg-red-600 hover:bg-red-700' : 'bg-blue-600 hover:bg-blue-700'}`}
          >
            {confirmText}
          </button>
        </div>
      </div>
    </div>
  );
}

export function ConfirmProvider({ children }) {
  const [dialog, setDialog] = useState(null); // { options, resolve }

  // Возвращает Promise<boolean>: true — подтвердили, false — отменили
  const confirm = useCallback((options) => new Promise((resolve) => {
    const normalized = typeof options === 'string' ? { title: options } : options;
    setDialog({
      options: { confirmText: 'Подтвердить', cancelText: 'Отмена', danger: false, ...normalized },
      resolve
    });
  }), []);

  const close = (result) => {
    dialog?.resolve(result);
    setDialog(null);
  };

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      {dialog && <ConfirmDialog {...dialog.options} onConfirm={() => close(true)} onCancel={() => close(false)} />}
    </ConfirmContext.Provider>
  );
}

export const useConfirm = () => {
  const context = useContext(ConfirmContext);
  if (!context) throw new Error('useConfirm нужно использовать внутри ConfirmProvider');
  return context;
};
