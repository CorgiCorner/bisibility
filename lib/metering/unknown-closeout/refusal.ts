/** A fixed, operator-safe reason. Never put a driver message, SQL or a stored value in it. */
export class UnknownCloseoutRefusal extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UnknownCloseoutRefusal";
  }
}
