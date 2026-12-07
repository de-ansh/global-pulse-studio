import { createContext } from 'react';

// Only admins may delete shared work; the server enforces it, this just hides the buttons.
export const IsAdmin = createContext(false);
