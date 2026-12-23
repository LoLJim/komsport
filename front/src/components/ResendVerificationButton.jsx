import { useEffect, useState } from 'react';
import { resendVerification } from '../api';

// Кнопка повторной отправки письма подтверждения с таймером ожидания
export default function ResendVerificationButton({ email }) {
  const [loading, setLoading] = useState(false);
  const [cooldown, setCooldown] = useState(0); // секунд до следующей попытки
  const [message, setMessage] = useState(null);

  // Обратный отсчет
  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setTimeout(() => setCooldown(c => c - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  const handleClick = async () => {
    setLoading(true);
    setMessage(null);
    try {
      const data = await resendVerification(email);
      setMessage(data.message);
      setCooldown(60); // сервер все равно не отправит чаще раза в минуту
    } catch (err) {
      setMessage(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="text-sm">
      <button
        type="button"
        onClick={handleClick}
        disabled={loading || cooldown > 0}
        className="font-medium text-blue-600 hover:underline disabled:text-gray-400 disabled:no-underline"
      >
        {loading ? 'Отправка...' : cooldown > 0 ? `Отправить повторно через ${cooldown} с` : 'Отправить письмо повторно'}
      </button>
      {message && <p className="mt-2 text-gray-500">{message}</p>}
    </div>
  );
}
