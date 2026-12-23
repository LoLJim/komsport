import { useState, useEffect } from 'react';
import { getMe, updateProfile } from '../api'; // <-- Импорт API
import ChangePassword from './ChangePassword';
import AvatarUpload from './AvatarUpload';

export default function AccountSettings({ role, onSave }) {
  const [userId, setUserId] = useState(null);
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [isSaved, setIsSaved] = useState(false);
  const [error, setError] = useState(null);
  const [avatar, setAvatar] = useState(null);

  // Загружаем данные из БД при монтировании
  useEffect(() => {
    const loadUserData = async () => {
      try {
        const me = await getMe();
        setUserId(me.id_Пользователя);
        setFirstName(me.Имя || '');
        setLastName(me.Фамилия || '');
        setAvatar(me.Аватар || null);
      } catch (err) {
        console.error('Ошибка загрузки данных:', err);
        // Не подставляем вымышленные данные — родительская панель сама отправит на вход при 401
        setError('Не удалось загрузить данные профиля');
      } finally {
        setLoading(false);
      }
    };
    loadUserData();
  }, [role]);

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError(null);

    try {
      // 1. Отправляем данные на бэкенд (ID получен при загрузке)
      await updateProfile(userId, {
        firstName,
        lastName
      });
      
      // 2. Показываем успех
      setIsSaved(true);
      setTimeout(() => setIsSaved(false), 3000);

      // 3. Если передали onSave, вызываем его для обновления шапки/родителя
      if (onSave) onSave({ firstName, lastName });

    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <div className="text-center py-8 text-gray-500">Загрузка настроек...</div>;
  }

  return (
    <div className="space-y-6">
      <div className="bg-white border border-gray-200 rounded-xl p-6 shadow-sm max-w-lg">
        <h2 className="text-lg font-semibold text-gray-900 mb-6">Настройки профиля</h2>
        
        {isSaved && (
          <div className="mb-4 p-3 bg-green-50 text-green-700 text-sm rounded-lg border border-green-200">
            Данные успешно сохранены!
          </div>
        )}

        {error && (
          <div className="mb-4 p-3 bg-red-50 text-red-600 text-sm rounded-lg border border-red-200">
            Ошибка: {error}
          </div>
        )}

        <form onSubmit={handleSave} className="space-y-4">
          <AvatarUpload value={avatar} name={`${firstName} ${lastName}`} onChange={setAvatar} />
          <div>
            <label className="block mb-1.5 text-sm font-medium text-gray-700">Имя</label>
            <input 
              type="text" 
              value={firstName} 
              onChange={(e) => setFirstName(e.target.value)} 
              placeholder="Введите имя" 
              className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              required
            />
          </div>
          
          <div>
            <label className="block mb-1.5 text-sm font-medium text-gray-700">Фамилия</label>
            <input 
              type="text" 
              value={lastName} 
              onChange={(e) => setLastName(e.target.value)} 
              placeholder="Введите фамилию" 
              className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <button 
            type="submit" 
            disabled={saving || !userId}
            className={`px-6 py-2.5 font-medium text-white transition-colors rounded-lg ${
              saving ? 'bg-blue-400 cursor-not-allowed' : 'bg-blue-600 hover:bg-blue-700'
            }`}
          >
            {saving ? 'Сохранение...' : 'Сохранить изменения'}
          </button>
        </form>
      </div>

      <ChangePassword />
    </div>
  );
}
