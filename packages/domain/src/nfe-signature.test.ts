import { describe, expect, it } from "vitest";
import { buildNfeXml } from "../test/support/nfe-builder.js";
import { signNfeXml, testCertificate } from "../test/support/nfe-signer.js";
import { parseNfeXml } from "./nfe.js";
import { verifyNfeSignature, type NfeSignatureFailure } from "./nfe-signature.js";

const signed = signNfeXml(buildNfeXml());

function expectFailure(xml: string, reason: NfeSignatureFailure, trusted?: string[]): void {
  const result = verifyNfeSignature(xml, trusted ? { trustedCertificates: trusted } : {});
  expect(result).toMatchObject({ valid: false, reason });
}

describe("verifyNfeSignature", () => {
  it("accepts an untouched signed NF-e and returns the signer certificate", () => {
    const result = verifyNfeSignature(signed);
    expect(result.valid).toBe(true);
    expect(result.valid && testCertificate().replace(/\s|-+[A-Z ]+-+/g, "")).toBe(
      result.valid && result.certificate,
    );
  });

  it("still parses the signed document", () => {
    expect(parseNfeXml(signed).totals.invoice).toBe(115_000);
  });

  it("accepts an nfeProc wrapper and RSA-SHA256", () => {
    const xml = signNfeXml(buildNfeXml({ withProtocol: true }), {
      signatureAlgorithm: "http://www.w3.org/2001/04/xmldsig-more#rsa-sha256",
      digestAlgorithm: "http://www.w3.org/2001/04/xmlenc#sha256",
    });
    expect(verifyNfeSignature(xml).valid).toBe(true);
  });

  it("accepts a signer from the trust list in PEM or bare base64", () => {
    const pem = testCertificate();
    expect(verifyNfeSignature(signed, { trustedCertificates: [pem] }).valid).toBe(true);
    const bare = pem.replace(/-----[A-Z ]+-----/g, "");
    expect(verifyNfeSignature(signed, { trustedCertificates: [bare] }).valid).toBe(true);
  });

  it("detects a changed amount", () => {
    expectFailure(signed.replace("<vNF>1150.00</vNF>", "<vNF>9150.00</vNF>"), "digest_mismatch");
  });

  it("detects a changed duplicate due date", () => {
    expectFailure(
      signed.replace("<dVenc>2027-01-15</dVenc>", "<dVenc>2026-12-02</dVenc>"),
      "digest_mismatch",
    );
  });

  it("detects a forged signature value", () => {
    const forged = signed.replace(
      /<SignatureValue>([^<]{10})/,
      (_m, head: string) => `<SignatureValue>${[...head].reverse().join("")}`,
    );
    expectFailure(forged, "bad_signature");
  });

  it("detects a tampered invoice re-signed by someone else when a trust list is given", () => {
    const tampered = buildNfeXml().replace("<vNF>1150.00</vNF>", "<vNF>9150.00</vNF>");
    const resigned = signNfeXml(tampered, { signer: "attacker" });
    expect(verifyNfeSignature(resigned).valid).toBe(true);
    expectFailure(resigned, "untrusted_certificate", [testCertificate("signer")]);
  });

  it("detects a certificate swapped into KeyInfo", () => {
    const attackerCert = testCertificate("attacker").replace(/\s|-+[A-Z ]+-+/g, "");
    const swapped = signed.replace(
      /<X509Certificate>[^<]+<\/X509Certificate>/,
      `<X509Certificate>${attackerCert}</X509Certificate>`,
    );
    expectFailure(swapped, "bad_signature");
  });

  it("refuses an unsigned NF-e", () => {
    expectFailure(buildNfeXml(), "missing_signature");
  });

  it("refuses a signature without a certificate", () => {
    expectFailure(signed.replace(/<KeyInfo>[\s\S]*<\/KeyInfo>/, ""), "missing_signature");
  });

  it("refuses XXE and malformed XML", () => {
    expectFailure(`<!DOCTYPE a [<!ENTITY x SYSTEM "file:///etc/passwd">]>${signed}`, "unsafe_xml");
    expectFailure(signed.slice(0, 200), "malformed_xml");
  });

  it("refuses a document without infNFe", () => {
    expectFailure("<NFe><other/></NFe>", "not_nfe");
  });

  describe("signature wrapping", () => {
    it("refuses a second infNFe smuggled next to the signed one", () => {
      const evil = signed.replace("</NFe>", '<infNFe Id="NFe1"><total/></infNFe></NFe>');
      expectFailure(evil, "not_nfe");
    });

    it("refuses another element reusing the signed Id", () => {
      const id = /Id="(NFe\d+)"/.exec(signed)?.[1] ?? "";
      const evil = signed.replace("<ide>", `<ide><obs Id="${id}"/>`);
      expectFailure(evil, "signature_wrapping");
    });

    it("refuses two signatures", () => {
      const block = /<Signature[\s\S]*<\/Signature>/.exec(signed)?.[0] ?? "";
      expectFailure(signed.replace("</NFe>", `${block}</NFe>`), "signature_wrapping");
    });

    it("refuses a signature moved inside infNFe", () => {
      const block = /<Signature[\s\S]*<\/Signature>/.exec(signed)?.[0] ?? "";
      const moved = signed.replace(block, "").replace("</infNFe>", `${block}</infNFe>`);
      expectFailure(moved, "signature_wrapping");
    });

    it("refuses a reference that points somewhere else", () => {
      expectFailure(signed.replace(/URI="#NFe\d+"/, 'URI="#other"'), "signature_wrapping");
    });
  });

  describe("algorithm allow list", () => {
    it.each([
      ["signature method", "xmldsig#rsa-sha1", "xmldsig#hmac-sha1"],
      [
        "digest method",
        'DigestMethod Algorithm="http://www.w3.org/2000/09/xmldsig#sha1"',
        'DigestMethod Algorithm="http://www.w3.org/2001/04/xmldsig-more#md5"',
      ],
      [
        "canonicalization",
        'CanonicalizationMethod Algorithm="http://www.w3.org/TR/2001/REC-xml-c14n-20010315"',
        'CanonicalizationMethod Algorithm="http://www.w3.org/2001/10/xml-exc-c14n#"',
      ],
      [
        "transform",
        'Transform Algorithm="http://www.w3.org/TR/2001/REC-xml-c14n-20010315"',
        'Transform Algorithm="http://www.w3.org/TR/1999/REC-xpath-19991116"',
      ],
    ])("refuses an unexpected %s", (_what, from, to) => {
      expectFailure(signed.replace(from, to), "unsupported_algorithm");
    });

    it("refuses a reference without the enveloped transform", () => {
      const without = signed.replace(
        '<Transform Algorithm="http://www.w3.org/2000/09/xmldsig#enveloped-signature"/>',
        "",
      );
      expectFailure(without, "unsupported_algorithm");
    });
  });
});
