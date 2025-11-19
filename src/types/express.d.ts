import type { Session } from '@ory/client-fetch';

declare global {
  namespace Express {
    interface Request {
      session?: Session;
    }
  }
}
