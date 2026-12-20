export type BoletoErrorCode =
  | "bad_length"
  | "field_check_digit"
  | "general_check_digit"
  | "bad_currency"
  | "bad_value_reference";

export class BoletoError extends Error {
  override name = "BoletoError";

  constructor(
    readonly code: BoletoErrorCode,
    message: string,
  ) {
    super(message);
  }
}
