const nodemailer = require('nodemailer');

const APP_URL = process.env.APP_URL || 'http://localhost:5173';
const MAIL_FROM = process.env.MAIL_FROM || 'Комспорт <no-reply@komsport.local>';

// Если SMTP не настроен — письма не отправляются, ссылка выводится в лог бэкенда
const transporter = process.env.SMTP_HOST
    ? nodemailer.createTransport({
        host: process.env.SMTP_HOST,
        port: Number(process.env.SMTP_PORT) || 587,
        secure: Number(process.env.SMTP_PORT) === 465, // 465 — SSL, остальные порты — STARTTLS или без шифрования
        auth: process.env.SMTP_USER
            ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
            : undefined
    })
    : null;

// Имя вводится пользователем при регистрации — экранируем, чтобы нельзя было вставить HTML в письмо
const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
}[c]));

const buildHtml = ({ name, text, buttonText, link, note }) => `
<div style="font-family: Arial, sans-serif; max-width: 520px; margin: 0 auto; color: #111827;">
    <h2 style="color: #2563eb;">Комспорт</h2>
    <p>Здравствуйте, ${escapeHtml(name)}!</p>
    <p>${text}</p>
    <p style="margin: 28px 0;">
        <a href="${link}" style="background: #2563eb; color: #ffffff; padding: 12px 22px; border-radius: 8px; text-decoration: none; font-weight: bold;">${buttonText}</a>
    </p>
    <p style="font-size: 13px; color: #6b7280;">Если кнопка не работает, скопируйте ссылку в браузер:<br>${link}</p>
    <p style="font-size: 13px; color: #6b7280;">${note}</p>
</div>`;

const send = async ({ to, subject, name, text, buttonText, link, note }) => {
    if (!transporter) {
        console.log(`[mailer] SMTP не настроен. Письмо "${subject}" для ${to}: ${link}`);
        return;
    }
    await transporter.sendMail({
        from: MAIL_FROM,
        to,
        subject,
        // Текстовая версия — для почтовых клиентов без HTML
        text: `Здравствуйте, ${name}!\n\n${text}\n${link}\n\n${note}`,
        html: buildHtml({ name, text, buttonText, link, note })
    });
};

const sendVerificationEmail = (user, token) => send({
    to: user.Email,
    subject: 'Подтверждение email — Комспорт',
    name: user.Имя,
    text: 'Для завершения регистрации подтвердите адрес электронной почты.',
    buttonText: 'Подтвердить email',
    link: `${APP_URL}/verify-email/${token}`,
    note: 'Ссылка действует 24 часа. Если вы не регистрировались на сайте, просто проигнорируйте это письмо.'
});

const sendPasswordResetEmail = (user, token) => send({
    to: user.Email,
    subject: 'Восстановление пароля — Комспорт',
    name: user.Имя,
    text: 'Мы получили запрос на смену пароля. Чтобы задать новый пароль, перейдите по ссылке.',
    buttonText: 'Задать новый пароль',
    link: `${APP_URL}/reset-password/${token}`,
    note: 'Ссылка действует 1 час. Если вы не запрашивали смену пароля, проигнорируйте письмо — пароль останется прежним.'
});

module.exports = { sendVerificationEmail, sendPasswordResetEmail };
