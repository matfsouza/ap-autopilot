import { readFileSync } from "node:fs";
import { SignedXml } from "xml-crypto";

const certs = new URL("../fixtures/certs/", import.meta.url);

export type TestSigner = "signer" | "attacker";

export function testCertificate(who: TestSigner = "signer"): string {
  return readFileSync(new URL(`test-only-${who}.crt`, certs), "utf8");
}

function testKey(who: TestSigner): string {
  return readFileSync(new URL(`test-only-${who}.key`, certs), "utf8");
}

export interface SignOptions {
  signer?: TestSigner;
  signatureAlgorithm?: string;
  digestAlgorithm?: string;
}

/** Signs the infNFe the way SEFAZ expects: enveloped + C14N, RSA-SHA1, cert in KeyInfo. */
export function signNfeXml(xml: string, options: SignOptions = {}): string {
  const who = options.signer ?? "signer";
  const signed = new SignedXml({
    privateKey: testKey(who),
    publicCert: testCertificate(who),
    signatureAlgorithm: options.signatureAlgorithm ?? "http://www.w3.org/2000/09/xmldsig#rsa-sha1",
    canonicalizationAlgorithm: "http://www.w3.org/TR/2001/REC-xml-c14n-20010315",
  });
  signed.addReference({
    xpath: "//*[local-name(.)='infNFe']",
    transforms: [
      "http://www.w3.org/2000/09/xmldsig#enveloped-signature",
      "http://www.w3.org/TR/2001/REC-xml-c14n-20010315",
    ],
    digestAlgorithm: options.digestAlgorithm ?? "http://www.w3.org/2000/09/xmldsig#sha1",
  });
  signed.computeSignature(xml, {
    location: { reference: "//*[local-name(.)='infNFe']", action: "after" },
  });
  return signed.getSignedXml();
}
