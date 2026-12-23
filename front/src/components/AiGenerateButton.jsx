import { useEffect, useState } from 'react';
import { getAiStatus, generateDescription } from '../api';
import { useToast } from '../context/ToastContext';
import { useConfirm } from '../context/ConfirmContext';

// Статус проверяется один раз за сессию страницы
let statusPromise = null;
const loadStatus = () => {
  if (!statusPromise) statusPromise = getAiStatus().then(s => s.enabled).catch(() => false);
  return statusPromise;
};

// Кнопка генерации описания. Скрыта, если модель недоступна (например, в production)
// getData — возвращает поля формы; currentText — текущее описание; onResult — подставить текст
export default function AiGenerateButton({ getData, currentText, onResult }) {
  const { showToast } = useToast();
  const confirm = useConfirm();
  const [enabled, setEnabled] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => { loadStatus().then(setEnabled); }, []);

  if (!enabled) return null;

  const handleClick = async () => {
    if (currentText()?.trim()) {
      const ok = await confirm({ title: 'Заменить описание?', message: 'Текущий текст будет заменен сгенерированным.', confirmText: 'Заменить' });
      if (!ok) return;
    }
    setBusy(true);
    try {
      const { text } = await generateDescription(getData());
      onResult(text);
      showToast('Описание сгенерировано — проверьте текст перед сохранением', 'success');
    } catch (err) {
      showToast('Ошибка: ' + err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <button
      type="button"
      onClick={handleClick}
      disabled={busy}
      className="text-xs font-medium text-purple-600 hover:text-purple-800 disabled:text-gray-400 disabled:cursor-wait"
      title="Сгенерировать по заполненным полям"
    >
      {busy ? 'Генерация...' : '✨ Сгенерировать'}
    </button>
  );
}
