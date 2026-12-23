import { useState } from 'react';
import { PASSWORD_RULES } from '../utils/passwordUtils';

// Поле пароля с кнопкой «показать» и (по желанию) списком требований
export default function PasswordField({ label, name, value, onChange, showRules = false, autoComplete = 'new-password', placeholder = '••••••••', className = '' }) {
  const [visible, setVisible] = useState(false);

  return (
    <div className={className}>
      {label && <label className="block mb-1.5 text-sm font-medium text-gray-700">{label}</label>}
      <div className="relative">
        <input
          name={name}
          type={visible ? 'text' : 'password'}
          value={value}
          onChange={onChange}
          required
          autoComplete={autoComplete}
          placeholder={placeholder}
          className="w-full px-3 py-2 pr-10 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
        />
        <button
          type="button"
          onClick={() => setVisible(v => !v)}
          className="absolute inset-y-0 right-0 px-3 text-gray-400 hover:text-gray-700"
          aria-label={visible ? 'Скрыть пароль' : 'Показать пароль'}
          title={visible ? 'Скрыть пароль' : 'Показать пароль'}
        >
          {visible ? '🙈' : '👁️'}
        </button>
      </div>

      {showRules && (
        <ul className="mt-2 space-y-0.5">
          {PASSWORD_RULES.map(rule => {
            const ok = rule.test(value);
            return (
              <li key={rule.id} className={`text-xs flex items-center gap-1.5 ${ok ? 'text-green-600' : 'text-gray-400'}`}>
                <span>{ok ? '✓' : '○'}</span> {rule.label}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
