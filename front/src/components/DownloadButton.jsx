import { useState } from 'react';
import { useToast } from '../context/ToastContext';

// Кнопка скачивания документа: показывает, что файл формируется, и сообщает об ошибке
export default function DownloadButton({ onDownload, children, variant = 'secondary' }) {
  const { showToast } = useToast();
  const [busy, setBusy] = useState(false);

  const handleClick = async () => {
    setBusy(true);
    try {
      await onDownload();
    } catch (err) {
      showToast('Не удалось скачать документ: ' + err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const styles = variant === 'link'
    ? 'text-sm font-medium text-blue-600 hover:underline disabled:text-gray-400'
    : 'px-3 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 disabled:opacity-50 disabled:cursor-wait';

  return (
    <button type="button" onClick={handleClick} disabled={busy} className={styles}>
      {busy ? 'Формирование...' : children}
    </button>
  );
}
