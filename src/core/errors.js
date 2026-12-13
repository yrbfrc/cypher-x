/** An error whose message is safe and useful to show directly to the WhatsApp user. */
export class UserError extends Error {
  constructor(message) {
    super(message);
    this.name = 'UserError';
  }
}

/** Build a friendly "how to use this command" error. */
export const usage = (ctx, syntax) => new UserError(`ℹ️ Usage: *${ctx.prefix}${ctx.command}* ${syntax}`.trim());
