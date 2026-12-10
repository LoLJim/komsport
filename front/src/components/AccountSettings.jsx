import { useState, useEffect } from 'react';

export default function AccountSettings({ role, onSave }) {
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [isSaved, setIsSaved] = useState(false);

  // Загружаем текущие данные при монтировании
  useEffect(() => {
    const savedData = localStorage.getItem(`${role}Profile`);
    if (savedData) {
      const parsed = JSON.parse(savedData);
      setFirstName(parsed.firstName || '');
      setLastName(parsed.lastName || '');
    } else {
      // Если нет данных, ставим дефолтные для роли
      if (role === 'admin') {
        setFirstName('Администратор');
        setLastName('');
      } else if (role === 'judge') {
        setFirstName('Алексей');
        setLastName('Иванов');
      }
    }
  }, [role]);

  const handleSave = (e) => {
    e.preventDefault();
    
    const newData = { firstName, lastName };
    
    // Сохраняем в память
    localStorage.setItem(`${role}Profile`, JSON.stringify(newData));
    
    // Показываем уведомление
    setIsSaved(true);
    setTimeout(() => setIsSaved(false), 3000);

    // Если передали функцию onSave, вызываем её
    if (onSave) onSave(newData);
  };

  return (
    <div className="bg-white border border-gray-200 rounded-xl p-6 shadow-sm max-w-lg">
      <h2 className="text-lg font-semibold text-gray-900 mb-6">Настройки профиля</h2>
      
      {isSaved && (
        <div className="mb-4 p-3 bg-green-50 text-green-700 text-sm rounded-lg border border-green-200">
          Данные успешно сохранены!
        </div>
      )}

      <form onSubmit={handleSave} className="space-y-4">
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
          className="px-6 py-2.5 font-medium text-white transition-colors bg-blue-600 rounded-lg hover:bg-blue-700"
        >
          Сохранить изменения
        </button>
      </form>
    </div>
  );
}