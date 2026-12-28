// @vitest-environment node
import net from "node:net";
import { describe, it, expect } from "vitest";
import * as fc from "fast-check";
import { isIpRestricted } from "./ssrfGuard.server";

const octetArb = fc.integer({ min: 0, max: 255 });
const hexGroupArb = fc.integer({ min: 0, max: 0xffff }).map((n) => n.toString(16));

const restrictedIpv4TupleArb: fc.Arbitrary<[number, number, number, number]> = fc.oneof(
  fc.tuple(fc.constant(127), octetArb, octetArb, octetArb),
  fc.tuple(fc.constant(10), octetArb, octetArb, octetArb),
  fc.tuple(fc.constant(172), fc.integer({ min: 16, max: 31 }), octetArb, octetArb),
  fc.tuple(fc.constant(192), fc.constant(168), octetArb, octetArb),
  fc.tuple(fc.constant(169), fc.constant(254), octetArb, octetArb),
  fc.tuple(fc.constant(0), octetArb, octetArb, octetArb),
  fc.tuple(fc.constant(100), fc.integer({ min: 64, max: 127 }), octetArb, octetArb),
  fc.tuple(fc.constant(192), fc.constant(0), fc.constant(0), octetArb),
  fc.tuple(fc.constant(198), fc.integer({ min: 18, max: 19 }), octetArb, octetArb),
  fc.tuple(fc.integer({ min: 224, max: 239 }), octetArb, octetArb, octetArb),
  fc.tuple(fc.integer({ min: 240, max: 255 }), octetArb, octetArb, octetArb)
);

const restrictedIpv4VariantArb = fc
  .record({
    octets: restrictedIpv4TupleArb,
    form: fc.constantFrom("plain", "mapped", "mapped_upper", "mapped_hex", "mapped_expanded"),
    bracket: fc.boolean(),
  })
  .map(({ octets, form, bracket }) => {
    const [a, b, c, d] = octets;
    const dotted = `${a}.${b}.${c}.${d}`;
    const hiHex = ((a << 8) | b).toString(16);
    const loHex = ((c << 8) | d).toString(16);

    let ip: string;
    if (form === "plain") {
      ip = dotted;
    } else if (form === "mapped") {
      ip = `::ffff:${dotted}`;
    } else if (form === "mapped_upper") {
      ip = `::FFFF:${dotted}`;
    } else if (form === "mapped_hex") {
      ip = `::ffff:${hiHex}:${loHex}`;
    } else {
      ip = `0:0:0:0:0:ffff:${hiHex}:${loHex}`;
    }

    return bracket ? `[${ip}]` : ip;
  });

const restrictedIpv6Arb = fc.oneof(
  fc.constant("::1"),
  fc.constant("[::1]"),
  fc.tuple(hexGroupArb, hexGroupArb).map(([g1, g2]) => `::${g1}:${g2}`),
  fc
    .tuple(fc.integer({ min: 0xfe80, max: 0xfebf }), hexGroupArb)
    .map(([prefix, rest]) => `${prefix.toString(16)}::${rest}`),
  fc
    .tuple(fc.integer({ min: 0xfc00, max: 0xfdff }), hexGroupArb)
    .map(([prefix, rest]) => `${prefix.toString(16)}::${rest}`),
  fc.tuple(hexGroupArb, hexGroupArb).map(([g1, g2]) => `64:ff9b::${g1}:${g2}`),
  fc.tuple(hexGroupArb, hexGroupArb).map(([g1, g2]) => `2002:${g1}::${g2}`),
  fc
    .tuple(fc.integer({ min: 0xff00, max: 0xffff }), hexGroupArb)
    .map(([prefix, rest]) => `${prefix.toString(16)}::${rest}`)
);

const publicIpArb = fc.oneof(
  fc.constant("8.8.8.8"),
  fc.constant("1.1.1.1"),
  fc.integer({ min: 1, max: 254 }).map((x) => `93.184.216.${x}`),
  fc.tuple(octetArb, octetArb).map(([a, b]) => `142.250.${a}.${b}`),
  fc.tuple(octetArb, octetArb).map(([a, b]) => `151.101.${a}.${b}`),
  hexGroupArb.map((g) => `2606:4700:4700::${g}`)
);

describe("ssrfGuard.server property invariants", () => {
  it("blocks all restricted IPv4, IPv6, and IPv4-mapped IPv6 representations", async () => {
    await fc.assert(
      fc.property(fc.oneof(restrictedIpv4VariantArb, restrictedIpv6Arb), (ip) => {
        expect(isIpRestricted(ip)).toBe(true);
      }),
      { numRuns: 100 }
    );
  });

  it("fails closed on malformed IP strings and permits valid public IPs", async () => {
    await fc.assert(
      fc.property(
        fc.string({ unit: "binary", maxLength: 40 }).filter((s) => {
          const clean = s.startsWith("[") && s.endsWith("]") ? s.slice(1, -1) : s;
          return net.isIP(clean) === 0;
        }),
        publicIpArb,
        (malformed, publicIp) => {
          expect(isIpRestricted(malformed)).toBe(true);
          expect(isIpRestricted(publicIp)).toBe(false);
        }
      ),
      { numRuns: 100 }
    );
  });
});
