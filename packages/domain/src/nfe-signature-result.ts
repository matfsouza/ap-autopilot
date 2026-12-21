// Kept apart from the verifier so pure modules can name the result without loading xml-crypto.
export type NfeSignatureFailure =
  | "unsafe_xml"
  | "malformed_xml"
  | "not_nfe"
  | "missing_signature"
  | "signature_wrapping"
  | "unsupported_algorithm"
  | "digest_mismatch"
  | "bad_signature"
  | "untrusted_certificate";

export type NfeSignatureResult =
  | { readonly valid: true; readonly certificate: string }
  | { readonly valid: false; readonly reason: NfeSignatureFailure; readonly detail: string };
