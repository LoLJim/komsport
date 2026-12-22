import { useState } from 'react';
import { changePassword } from '../api';

// Блок смены пароля для любого личного кабинета
export default function ChangePassword() {
  const [form, setForm] = useState({ current: '', next: '', confirm: '' });
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState(null);

  const handleChange = (e) => setForm(prev => ({ ...prev, [e.target.name]: e.target.value }));

  const handleSubmit = async (e) => {
    e.preventDefault();
    setMessage(null);

    if (form.next !== form.confirm) {
      setMessage({ type: 'error', text: 'Новые пароли не совпадают' });
      return;
    }

    setSaving(true);
    try {
      await changePassword(form.current, form.next);
      setForm({ current: '', next: '', confirm: '' });
      setMessage({ type: 'success', text: 'Пароль изменен. На других устройствах потребуется войти заново.' });
    } catch (err) {
      setMessage({ type: 'error', text: err.message });
    } finally {
      setSaving(false);
    }
  };

  const inputClass = 'w-full px-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500';

  return (
    <div className="bg-white border border-gray-200 rounded-xl p-6 shadow-sm max-w-lg">
      <h2 className="text-lg font-semibold text-gray-900 mb-6">Смена пароля</h2>

      {message && (
        <div className={`mb-4 p-3 text-sm rounded-lg border ${
          message.type === 'success' ? 'bg-green-50 text-green-700 border-green-200' : 'bg-red-50 text-red-600 border-red-200'
        }`}>
          {message.text}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block mb-1.5 text-sm font-medium text-gray-700">Текущий пароль</label>
          <input name="current" type="password" value={form.current} onChange={handleChange} required autoComplete="current-password" className={inputClass} />
        </div>
        <div>
          <label className="block mb-1.5 text-sm font-medium text-gray-700">Новый пароль</label>
          <input name="next" type="password" value={form.next} onChange={handleChange} required minLength={6} autoComplete="new-password" className={inputClass} />
        </div>
        <div>
          <label className="block mb-1.5 text-sm font-medium text-gray-700">Повторите новый пароль</label>
          <input name="confirm" type="password" value={form.confirm} onChange={handleChange} required minLength={6} autoComplete="new-password" className={inputClass} />
        </div>
        <button
          type="submit"
          disabled={saving}
          className={`px-6 py-2.5 font-medium text-white rounded-lg ${saving ? 'bg-blue-400 cursor-not-allowed' : 'bg-blue-600 hover:bg-blue-700'}`}
        >
          {saving ? 'Сохранение...' : 'Изменить пароль'}
        </button>
      </form>
    </div>
  );
}
