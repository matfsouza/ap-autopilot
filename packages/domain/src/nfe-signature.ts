import { DOMParser, type Document, type Element } from "@xmldom/xmldom";
import { SignedXml } from "xml-crypto";
import { UnsafeXmlError, assertSafeXml } from "./safe-xml.js";

const DSIG = "http://www.w3.org/2000/09/xmldsig#";
const C14N = "http://www.w3.org/TR/2001/REC-xml-c14n-20010315";
const ENVELOPED = "http://www.w3.org/2000/09/xmldsig#enveloped-signature";
const SIGNATURE_METHODS = new Set([
  "http://www.w3.org/2000/09/xmldsig#rsa-sha1",
  "http://www.w3.org/2001/04/xmldsig-more#rsa-sha256",
]);
const DIGEST_METHODS = new Set([
  "http://www.w3.org/2000/09/xmldsig#sha1",
  "http://www.w3.org/2001/04/xmlenc#sha256",
]);
const TRANSFORMS = new Set([ENVELOPED, C14N]);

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

export interface NfeSignatureOptions {
  /** PEM or base64 DER certificates. When given, any other signer is refused. */
  readonly trustedCertificates?: readonly string[];
}

class Rejection extends Error {
  constructor(
    readonly reason: NfeSignatureFailure,
    detail: string,
  ) {
    super(detail);
  }
}

function normalizeCertificate(value: string): string {
  return value.replace(/-----(BEGIN|END) CERTIFICATE-----/g, "").replace(/\s+/g, "");
}

function parseDom(xml: string): Document {
  const strict = (level: "warning" | "error" | "fatalError", message: string): void => {
    if (level !== "warning") throw new Error(message);
  };
  try {
    return new DOMParser({ onError: strict }).parseFromString(xml, "text/xml");
  } catch (error) {
    const message = error instanceof Error ? error.message : "invalid XML";
    throw new Rejection("malformed_xml", message.split("\n")[0] ?? message);
  }
}

function elements(root: Document | Element, namespace: string, name: string): Element[] {
  return Array.from(root.getElementsByTagNameNS(namespace, name));
}

function only(root: Element, name: string): Element {
  const found = elements(root, DSIG, name);
  if (found.length !== 1 || !found[0]) {
    throw new Rejection("signature_wrapping", `Expected exactly one ${name}`);
  }
  return found[0];
}

function algorithm(root: Element, name: string): string {
  return only(root, name).getAttribute("Algorithm") ?? "";
}

function locate(doc: Document): { signature: Element; id: string } {
  const all = Array.from(doc.getElementsByTagName("*"));
  const infNFe = all.filter((el) => el.localName === "infNFe");
  if (infNFe.length !== 1 || !infNFe[0]) {
    throw new Rejection("not_nfe", "Expected exactly one infNFe element");
  }
  const id = infNFe[0].getAttribute("Id") ?? "";
  if (all.filter((el) => el.getAttribute("Id") === id).length !== 1) {
    throw new Rejection("signature_wrapping", "The infNFe Id appears on more than one element");
  }
  const signatures = elements(doc, DSIG, "Signature");
  if (signatures.length === 0 || !signatures[0]) {
    throw new Rejection("missing_signature", "NF-e has no XMLDSig signature");
  }
  if (signatures.length > 1) {
    throw new Rejection("signature_wrapping", "NF-e has more than one signature");
  }
  const signature = signatures[0];
  if (signature.parentNode !== infNFe[0].parentNode) {
    throw new Rejection("signature_wrapping", "Signature is not a sibling of infNFe");
  }
  return { signature, id };
}

function assertAlgorithms(signature: Element, id: string): void {
  const signedInfo = only(signature, "SignedInfo");
  const reference = only(signedInfo, "Reference");
  if (reference.getAttribute("URI") !== `#${id}`) {
    throw new Rejection("signature_wrapping", "Signature does not reference the infNFe");
  }
  if (algorithm(signedInfo, "CanonicalizationMethod") !== C14N) {
    throw new Rejection("unsupported_algorithm", "Unexpected canonicalization method");
  }
  if (!SIGNATURE_METHODS.has(algorithm(signedInfo, "SignatureMethod"))) {
    throw new Rejection("unsupported_algorithm", "Unexpected signature method");
  }
  if (!DIGEST_METHODS.has(algorithm(reference, "DigestMethod"))) {
    throw new Rejection("unsupported_algorithm", "Unexpected digest method");
  }
  const transforms = elements(reference, DSIG, "Transform").map(
    (el) => el.getAttribute("Algorithm") ?? "",
  );
  if (!transforms.includes(ENVELOPED) || transforms.some((t) => !TRANSFORMS.has(t))) {
    throw new Rejection("unsupported_algorithm", "Unexpected reference transforms");
  }
}

function embeddedCertificate(signature: Element): string {
  const certs = elements(signature, DSIG, "X509Certificate");
  const cert = normalizeCertificate(certs[0]?.textContent ?? "");
  if (certs.length !== 1 || cert === "") {
    throw new Rejection("missing_signature", "Signature must carry exactly one X509Certificate");
  }
  return cert;
}

function check(xml: string, signature: Element, certificate: string): void {
  const signed = new SignedXml({
    publicCert: `-----BEGIN CERTIFICATE-----\n${certificate}\n-----END CERTIFICATE-----`,
    getCertFromKeyInfo: () => null,
  });
  signed.loadSignature(signature);
  let digestsMatch: boolean;
  try {
    digestsMatch = signed.checkSignature(xml);
  } catch (error) {
    throw new Rejection("bad_signature", error instanceof Error ? error.message : "invalid");
  }
  if (!digestsMatch) {
    throw new Rejection("digest_mismatch", "The signed content was changed after signing");
  }
}

/**
 * Checks that the infNFe was not changed after it was signed. Without a trust list this
 * proves integrity only; whether the certificate belongs to the issuer (ICP-Brasil chain,
 * CNPJ in the certificate) is the caller's job.
 */
export function verifyNfeSignature(
  xml: string,
  options: NfeSignatureOptions = {},
): NfeSignatureResult {
  try {
    assertSafeXml(xml);
    const { signature, id } = locate(parseDom(xml));
    assertAlgorithms(signature, id);
    const certificate = embeddedCertificate(signature);
    const trusted = options.trustedCertificates?.map(normalizeCertificate);
    if (trusted && !trusted.includes(certificate)) {
      throw new Rejection("untrusted_certificate", "Signed with a certificate that is not trusted");
    }
    check(xml, signature, certificate);
    return { valid: true, certificate };
  } catch (error) {
    if (error instanceof Rejection) {
      return { valid: false, reason: error.reason, detail: error.message };
    }
    if (error instanceof UnsafeXmlError) {
      return { valid: false, reason: "unsafe_xml", detail: error.message };
    }
    throw error;
  }
}
