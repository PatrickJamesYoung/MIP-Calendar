/**
 * Field names and lengths shared by the contact form and the server. Kept
 * apart from message.ts so the browser does not download validation and
 * email code. The lengths match contact_messages in the database.
 */
export const CONTACT_LIMITS = { name: 120, email: 255, message: 5000 } as const;
export type ContactField = keyof typeof CONTACT_LIMITS;
export const CONTACT_FIELDS: ContactField[] = ["name", "email", "message"];
