/** Error with an HTTP status code that routes can pass straight to the client. */
export class CallerIdError extends Error {
  statusCode: number;

  constructor(message: string, statusCode = 502) {
    super(message);
    this.name = 'CallerIdError';
    this.statusCode = statusCode;
  }
}
