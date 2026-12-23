import { useState } from 'react';
import Avatar from './Avatar';
import { uploadAvatar, deleteAvatar } from '../api';
import { useToast } from '../context/ToastContext';
import { useConfirm } from '../context/ConfirmContext';
import { uploadUrl, validateImageFile, MAX_IMAGE_MB } from '../utils/uploadUtils';

// Загрузка и удаление фото профиля. Сохраняется сразу, без кнопки «Сохранить» формы
export default function AvatarUpload({ value, name, onChange }) {
  const { showToast } = useToast();
  const confirm = useConfirm();
  const [busy, setBusy] = useState(false);

  const notifyChanged = (path) => {
    onChange(path);
    // Шапка сайта обновит аватар без перезагрузки страницы
    window.dispatchEvent(new Event('profile-updated'));
  };

  const handleFile = async (e) => {
    const file = e.target.files[0];
    e.target.value = ''; // чтобы можно было выбрать тот же файл повторно
    if (!file) return;

    const error = validateImageFile(file);
    if (error) return showToast(error, 'error');

    setBusy(true);
    try {
      const result = await uploadAvatar(file);
      notifyChanged(result.avatar);
      showToast(result.message, 'success');
    } catch (err) {
      showToast('Ошибка: ' + err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    const ok = await confirm({ title: 'Удалить фото профиля?', confirmText: 'Удалить', danger: true });
    if (!ok) return;
    setBusy(true);
    try {
      const result = await deleteAvatar();
      notifyChanged(null);
      showToast(result.message, 'success');
    } catch (err) {
      showToast('Ошибка: ' + err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <label className="block mb-2 text-sm font-medium text-gray-700">Фотография профиля</label>
      <div className="flex items-center gap-4">
        <Avatar src={uploadUrl(value)} name={name} size="lg" />
        <div className="flex flex-wrap items-center gap-2">
          <label className={`px-4 py-2 bg-white border border-gray-300 rounded-lg text-sm font-medium text-gray-700 transition-colors ${busy ? 'opacity-50 cursor-wait' : 'cursor-pointer hover:bg-gray-50'}`}>
            {busy ? 'Загрузка...' : value ? 'Заменить фото' : 'Выбрать фото'}
            <input type="file" accept="image/jpeg,image/png,image/webp" onChange={handleFile} disabled={busy} className="hidden" />
          </label>
          {value && (
            <button type="button" onClick={handleDelete} disabled={busy} className="px-3 py-2 text-sm font-medium text-red-600 hover:underline disabled:opacity-50">
              Удалить
            </button>
          )}
        </div>
      </div>
      <p className="mt-2 text-xs text-gray-400">JPG, PNG или WebP, до {MAX_IMAGE_MB} МБ. Сохраняется сразу.</p>
    </div>
  );
}
