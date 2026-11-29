import { ulid } from 'ulid';

export const newId = (now?: number): string => ulid(now);
