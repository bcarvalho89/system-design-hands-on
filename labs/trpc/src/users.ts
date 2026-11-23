export interface User {
    id: number;
    name: string;
}

export const users: Map<number, User> = new Map();
users.set(1, { id: 1, name: 'Ana' });
