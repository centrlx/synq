/**
 * Смена пароля пользователя SYNQ из консоли (например, если пароль забыт).
 *   npm run user:password -- --email user@example.com
 * Новый пароль запрашивается дважды со скрытым вводом (или берётся из NEW_PASSWORD).
 * Роль и остальные данные пользователя не меняются.
 */
import { parseArgs } from 'node:util';
import readline from 'node:readline';
import bcrypt from 'bcrypt';
import { prisma } from '../src/config/prisma.js';
import { BCRYPT_ROUNDS } from '../src/services/auth.service.js';
import { registerSchema } from '../src/validators/auth.schema.js';

function askHidden(question) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    rl._writeToOutput = (s) => { if (s.includes(question)) rl.output.write(s); };
    rl.question(question, (answer) => { rl.close(); process.stdout.write('\n'); resolve(answer); });
  });
}

const { values } = parseArgs({ options: { email: { type: 'string' } } });

try {
  if (!values.email) throw new Error('Укажите --email');
  const email = values.email.trim().toLowerCase();
  const user = await prisma.user.findUnique({ where: { email }, select: { id: true, email: true, role: true } });
  if (!user) throw new Error(`Пользователь ${email} не найден`);

  let password = process.env.NEW_PASSWORD;
  if (!password) {
    password = await askHidden('Новый пароль (мин. 8 символов, буквы и цифры): ');
    const repeat = await askHidden('Повторите пароль: ');
    if (password !== repeat) throw new Error('Пароли не совпадают');
  }
  registerSchema.shape.password.parse(password);

  await prisma.user.update({
    where: { id: user.id },
    data: { passwordHash: await bcrypt.hash(password, BCRYPT_ROUNDS) },
  });
  console.log(`✔ Пароль для ${user.email} (${user.role}) обновлён`);
} catch (err) {
  const msg = err.issues ? err.issues.map((i) => i.message).join('; ') : err.message;
  console.error(`✖ ${msg}`);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
