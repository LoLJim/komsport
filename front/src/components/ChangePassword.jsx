import { useState } from 'react';
import { changePassword } from '../api';
import PasswordField from './PasswordField';
import { validatePassword } from '../utils/passwordUtils';


// Блок смены пароля для любого личного кабинета
export default function ChangePassword() {
  const [form, setForm] = useState({ current: '', next: '', confirm: '' });
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState(null);

  const handleChange = (e) => setForm(prev => ({ ...prev, [e.target.name]: e.target.value }));

  const handleSubmit = async (e) => {
    e.preventDefault();
    setMessage(null);

    const passwordError = validatePassword(form.next, { confirm: form.confirm, current: form.current });
    if (passwordError) {
      setMessage({ type: 'error', text: passwordError });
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
        <PasswordField label="Текущий пароль" name="current" value={form.current} onChange={handleChange} autoComplete="current-password" />
        <PasswordField label="Новый пароль" name="next" value={form.next} onChange={handleChange} showRules />
        <PasswordField label="Повторите новый пароль" name="confirm" value={form.confirm} onChange={handleChange} />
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
