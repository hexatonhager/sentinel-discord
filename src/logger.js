import { config } from './config.js';

const LEVELS = { error: 0, warn: 1, info: 2, debug: 3 };
const threshold = LEVELS[config.logLevel] ?? LEVELS.info;

function emit(level, scope, message, meta) {
  if ((LEVELS[level] ?? LEVELS.info) > threshold) return;
  const stamp = new Date().toISOString();
  const line = `${stamp} [${level.toUpperCase()}]${scope ? ` [${scope}]` : ''} ${message}`;
  const write = level === 'error' || level === 'warn' ? console.error : console.log;
  if (meta === undefined) write(line);
  else write(line, meta);
}

export const log = {
  error: (message, meta) => emit('error', null, message, meta),
  warn: (message, meta) => emit('warn', null, message, meta),
  info: (message, meta) => emit('info', null, message, meta),
  debug: (message, meta) => emit('debug', null, message, meta),
  child(scope) {
    return {
      error: (message, meta) => emit('error', scope, message, meta),
      warn: (message, meta) => emit('warn', scope, message, meta),
      info: (message, meta) => emit('info', scope, message, meta),
      debug: (message, meta) => emit('debug', scope, message, meta),
    };
  },
};
